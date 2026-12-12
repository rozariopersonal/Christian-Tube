import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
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
      'topK': 12,
      'includeMetadata': true,
      'includeData': true,
      'queryMode': 'HYBRID',
    });
    expect(results.single.videoId, 'video-1');
    expect(results.single.quote, 'A matching transcript moment.');
  });
}

