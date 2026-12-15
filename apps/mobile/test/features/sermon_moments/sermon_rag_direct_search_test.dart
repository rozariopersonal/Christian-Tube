import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/features/sermon_moments/services/query_expander.dart';
import 'package:mobile/features/sermon_moments/services/sermon_rag_service.dart';

class _StorageMock extends Mock implements FlutterSecureStorage {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('queries Upstash directly with the configured read-only token',
      () async {
    final storage = _StorageMock();
    when(() =>
            storage.write(key: any(named: 'key'), value: any(named: 'value')))
        .thenAnswer((_) async {});
    when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});

    final api = Dio();
    api.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) => handler.resolve(Response(
        requestOptions: options,
        data: {
          'geminiApiKey': null,
          'model': 'gemini-test-model',
          'upstashVector': {
            'restUrl': 'https://readonly.example',
            'readOnlyToken': 'read-only-test-token',
            'namespace': 'video-chunks',
          },
        },
      )),
    ));

    RequestOptions? vectorRequest;
    final vector = Dio();
    vector.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) {
        vectorRequest = options;
        handler.resolve(Response(
          requestOptions: options,
          data: {
            'result': [
              {
                'id': 'video-1_chunk-2',
                'score': 0.91,
                'data': 'embedding text',
                'metadata': {
                  'videoId': 'video-1',
                  'videoTitle': 'Grace in the Wilderness',
                  'displayText': 'A matching transcript moment.',
                  'startSeconds': 312,
                  'endSeconds': 358,
                },
              },
            ],
          },
        ));
      },
    ));

    final service = SermonRagService(
      apiDio: api,
      vectorDio: vector,
      storage: storage,
    );
    final results = await service.searchMoments('grace in hardship');

    expect(vectorRequest?.path,
        'https://readonly.example/query-data/video-chunks');
    expect(
        vectorRequest?.headers['Authorization'], 'Bearer read-only-test-token');
    expect(vectorRequest?.data, {
      'data': 'grace in hardship',
      'topK': 50,
      'includeMetadata': true,
      'includeData': true,
      'queryMode': 'HYBRID',
    });
    expect(results.single.videoId, 'video-1');
    expect(results.single.quote, 'A matching transcript moment.');
  });

  test('runs parallel raw + Gemini-expanded vector queries and merges hits',
      () async {
    final storage = _StorageMock();
    when(() =>
            storage.write(key: any(named: 'key'), value: any(named: 'value')))
        .thenAnswer((_) async {});
    when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});

    final api = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) => handler.resolve(Response(
          requestOptions: options,
          data: {
            'geminiApiKey': 'gemini-key',
            'model': 'gemini-2.5-flash',
            'upstashVector': {
              'restUrl': 'https://readonly.example',
              'readOnlyToken': 'read-only-test-token',
              'namespace': 'video-chunks',
            },
          },
        )),
      ));

    final gemini = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) => handler.resolve(Response(
          requestOptions: options,
          data: {
            'candidates': [
              {
                'content': {
                  'parts': [
                    {'text': 'Matthew 5 Beatitudes blessed are the poor in spirit'}
                  ],
                },
              }
            ],
          },
        )),
      ));

    final vectorQueries = <String>[];
    final vector = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) {
          final q = (options.data as Map)['data'].toString();
          vectorQueries.add(q);
          if (q == 'sermon on the mount') {
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'result': [
                  {
                    'id': 'c1',
                    'score': 0.025,
                    'metadata': {
                      'videoId': 'v1',
                      'videoTitle': 'Sermon on the Mount',
                      'displayText': 'Mentioned in passing.',
                      'startSeconds': 10,
                      'endSeconds': 30,
                    },
                  },
                ],
              },
            ));
          } else {
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'result': [
                  {
                    'id': 'c1',
                    'score': 0.031,
                    'metadata': {
                      'videoId': 'v1',
                      'videoTitle': 'Sermon on the Mount',
                      'displayText': 'Mentioned in passing.',
                      'startSeconds': 10,
                      'endSeconds': 30,
                    },
                  },
                  {
                    'id': 'c2',
                    'score': 0.033,
                    'metadata': {
                      'videoId': 'v2',
                      'videoTitle': 'Kingdom for the Needy',
                      'displayText': 'Blessed are the poor in spirit.',
                      'startSeconds': 50,
                      'endSeconds': 80,
                    },
                  },
                ],
              },
            ));
          }
        },
      ));

    final service = SermonRagService(
      apiDio: api,
      vectorDio: vector,
      storage: storage,
      queryExpander: QueryExpander(dio: gemini),
    );
    final res = await service.searchMomentsWithExpansion('sermon on the mount');

    expect(vectorQueries, [
      'sermon on the mount',
      'Matthew 5 Beatitudes blessed are the poor in spirit',
    ]);
    expect(res.expandedQuery,
        'Matthew 5 Beatitudes blessed are the poor in spirit');
    expect(res.moments.length, 2);
    expect(res.moments.firstWhere((m) => m.chunkId == 'c1').score, 0.031);
    expect(res.moments.any((m) => m.chunkId == 'c2'), isTrue);
  });
}

