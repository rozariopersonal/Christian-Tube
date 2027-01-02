import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:mobile/features/sermon_moments/services/query_expander.dart';
import 'package:mobile/features/sermon_moments/services/sermon_rag_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _StorageMock extends Mock implements FlutterSecureStorage {}

void _stubStorageWrites(_StorageMock storage) {
  when(() => storage.write(key: any(named: 'key'), value: any(named: 'value')))
      .thenAnswer((_) async {});
  when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});
}

Dio _configDio({
  String? url = 'https://vector.example',
  String? token = 'readonly-test-token',
  String? namespace = 'video-chunks',
  void Function()? onRequest,
}) {
  final dio = Dio();
  dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
    onRequest?.call();
    handler.resolve(Response(
      requestOptions: options,
      data: {
        'upstashVector': {
          'restUrl': url,
          'readOnlyToken': token,
          'namespace': namespace,
        },
      },
    ));
  }));
  return dio;
}

void main() {
  final expectedTzOffsetMinutes = DateTime.now().timeZoneOffset.inMinutes;

  TestWidgetsFlutterBinding.ensureInitialized();

  test('uses the backend proxy when the index has no client token', () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    final requests = <RequestOptions>[];
    final api = Dio()
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        requests.add(options);
        handler.resolve(Response(requestOptions: options, data:
          options.path.endsWith('/config')
            ? {
                'proxySearch': true,
                'upstashVector': {'restUrl': 'https://vector.example', 'readOnlyToken': null, 'namespace': 'video-chunks'},
              }
            : {'results': [
                {'id': 'c1', 'score': 0.8, 'metadata': {'videoId': 'v1', 'startSeconds': 10}},
              ]}));
      }));
    final service = SermonRagService(apiDio: api, vectorDio: Dio(), storage: storage);
    expect((await service.searchMoments('hope')).single.videoId, 'v1');
    expect(requests.last.path, '/api/sermon-rag/search');
    expect(requests.last.data['query'], 'hope');
    verifyNever(() => storage.write(key: 'sermon_rag_upstash_read_token', value: any(named: 'value')));
  });

  test('caches config and force refreshes when requested', () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    var requests = 0;
    final service = SermonRagService(
      apiDio: _configDio(onRequest: () => requests++),
      vectorDio: Dio(),
      storage: storage,
    );

    await service.loadConfiguration();
    await service.loadConfiguration();
    expect(requests, 1);
    await service.loadConfiguration(forceRefresh: true);
    expect(requests, 2);
  });

  test('uses secure cached vector config when refresh fails',
      () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    final cached = <String, String>{
      'sermon_rag_upstash_url': 'https://cached-vector.example',
      'sermon_rag_upstash_read_token': 'cached-read-only-token',
      'sermon_rag_upstash_namespace': 'cached-namespace',
      'sermon_rag_config_time': DateTime.now().toIso8601String(),
    };
    when(() => storage.read(key: any(named: 'key')))
        .thenAnswer((invocation) async {
      return cached[invocation.namedArguments[#key] as String];
    });
    final api = Dio();
    api.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      handler.reject(DioException(
        requestOptions: options,
        message: 'temporary config outage',
      ));
    }));
    RequestOptions? vectorRequest;
    final vector = Dio();
    vector.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      vectorRequest = options;
      handler.resolve(Response(requestOptions: options, data: {'result': []}));
    }));
    final service = SermonRagService(
      apiDio: api,
      vectorDio: vector,
      storage: storage,
    );

    expect(await service.searchMoments('hope'), isEmpty);
    expect(vectorRequest?.path,
        'https://cached-vector.example/query-data/cached-namespace');
    expect(vectorRequest?.headers['Authorization'],
        'Bearer cached-read-only-token');
  });

  test('fails cleanly when neither fresh nor cached Upstash config exists',
      () async {
    final storage = _StorageMock();
    when(() => storage.read(key: any(named: 'key')))
        .thenAnswer((_) async => null);
    final service = SermonRagService(
      apiDio: _configDio(token: ''),
      vectorDio: Dio(),
      storage: storage,
    );

    await expectLater(service.searchMoments('hope'), throwsStateError);
  });

  group('vector search telemetry', () {
    setUp(() {
      SharedPreferences.setMockInitialValues(<String, Object>{});
    });

    Future<({AnalyticsService service, List<Map<String, dynamic>> events})>
        createAnalytics() async {
      final events = <Map<String, dynamic>>[];
      final analytics = AnalyticsService.forTesting(
        deviceIdProvider: () async => 'device-rag-test',
        platformOverride: 'android',
        sender: (payload) async {
          events.addAll(
            (payload['events'] as List).cast<Map<String, dynamic>>(),
          );
        },
      );
      await analytics.initialize();
      return (service: analytics, events: events);
    }

    test('emits ok, empty, expanded, and reformulation vector_search events without raw query',
        () async {
      final storage = _StorageMock();
      _stubStorageWrites(storage);
      final telemetry = await createAnalytics();

      final api = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => handler.resolve(Response(
            requestOptions: options,
            data: {
              'geminiApiKey': 'g-key',
              'model': 'gemini-2.5-flash',
              'upstashVector': {
                'restUrl': 'https://vector.example',
                'readOnlyToken': 'ro-token',
                'namespace': 'video-chunks',
              },
            },
          )),
        ));

      final gemini = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) {
            final text = ((options.data as Map)['contents'] as List).first['parts']
                .first['text'] as String;
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'candidates': [
                  {
                    'content': {
                      'parts': [
                        {
                          'text': text == 'empty'
                              ? 'empty'
                              : 'John 3:16 eternal life',
                        }
                      ],
                    },
                  }
                ],
              },
            ));
          },
        ));

      var failExpanded = false;
      final vector = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) {
            final q = (options.data as Map)['data'] as String;
            if (q == 'empty') {
              handler.resolve(Response(
                requestOptions: options,
                data: {'result': []},
              ));
              return;
            }
            if (failExpanded && q == 'John 3:16 eternal life') {
              handler.reject(DioException(
                requestOptions: options,
                response: Response(requestOptions: options, statusCode: 500),
                type: DioExceptionType.badResponse,
              ));
              return;
            }
            handler.resolve(Response(
              requestOptions: options,
              data: {
                'result': [
                  {
                    'id': 'c1',
                    'score': 0.80,
                    'metadata': {'videoId': 'v1', 'startSeconds': 10},
                  },
                  {
                    'id': 'c2',
                    'score': 0.90,
                    'metadata': {'videoId': 'v2', 'startSeconds': 20},
                  },
                ],
              },
            ));
          },
        ));

      final rag = SermonRagService(
        apiDio: api,
        vectorDio: vector,
        storage: storage,
        queryExpander: QueryExpander(dio: gemini, onLlmTelemetry: (_) {}),
        analyticsService: telemetry.service,
      );

      await rag.searchMomentsWithExpansion(
        'How to forgive?',
        isReformulation: true,
      );
      await rag.searchMoments('empty');
      failExpanded = true;
      final degradedRes = await rag.searchMomentsWithExpansion('salvation');
      expect(degradedRes.moments, hasLength(2));
      expect(degradedRes.expandedQuery, 'salvation');
      await telemetry.service.flush();

      // Call 1: raw + expanded (2). Call 2: raw only (1). Call 3: raw ok + expanded error (2).
      expect(telemetry.events, hasLength(5));

      final rawEv = telemetry.events[0];
      expect(rawEv['eventType'], 'vector_search');
      expect(rawEv['featureKey'], 'sermon_rag');
      expect(rawEv['actionName'], 'ok');
      expect(rawEv['metadata'], {
        'source': 'sermon_moments',
        'namespace': 'video-chunks',
        'queryMode': 'HYBRID',
        'status': 'ok',
        'resultCount': 2,
        'topScore': 0.9,
        'avgScore': closeTo(0.85, 0.0001),
        'latencyMs': isA<int>(),
        'queryLength': 15,
        'wordCount': 3,
        'queryType': 'question',
        'cacheHit': false,
        'degraded': false,
        'isExpandedQuery': false,
        'isReformulation': true,
        'tzOffsetMinutes': expectedTzOffsetMinutes,
      });

      final expEv = telemetry.events[1];
      final expMeta = expEv['metadata'] as Map<String, dynamic>;
      expect(expMeta['isExpandedQuery'], isTrue);
      expect(expMeta['isReformulation'], isTrue);
      expect(expMeta['queryType'], 'phrase');

      final emptyEv = telemetry.events[2];
      expect(emptyEv['actionName'], 'empty');
      final emptyMeta = emptyEv['metadata'] as Map<String, dynamic>;
      expect(emptyMeta['resultCount'], 0);
      expect(emptyMeta['queryType'], 'short_keyword');
      expect(emptyMeta.containsKey('topScore'), isFalse);

      expect(telemetry.events[3]['metadata']['status'], 'ok');
      expect(telemetry.events[4]['metadata']['status'], 'error');
      expect(telemetry.events[4]['metadata']['isExpandedQuery'], isTrue);

      expect(telemetry.events.toString(), isNot(contains('How to forgive?')));
      expect(telemetry.events.toString(), isNot(contains('eternal life')));
    });

    test('emits timeout, rate_limited, and error statuses on vector failures',
        () async {
      final storage = _StorageMock();
      _stubStorageWrites(storage);
      final telemetry = await createAnalytics();

      final api = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) => handler.resolve(Response(
            requestOptions: options,
            data: {
              'geminiApiKey': null,
              'upstashVector': {
                'restUrl': 'https://vector.example',
                'readOnlyToken': 'ro-token',
                'namespace': 'video-chunks',
              },
            },
          )),
        ));

      var mode = 0;
      final vector = Dio()
        ..interceptors.add(InterceptorsWrapper(
          onRequest: (options, handler) {
            if (mode == 0) {
              handler.reject(DioException(
                requestOptions: options,
                type: DioExceptionType.receiveTimeout,
              ));
            } else if (mode == 1) {
              handler.reject(DioException(
                requestOptions: options,
                response: Response(requestOptions: options, statusCode: 429),
                type: DioExceptionType.badResponse,
              ));
            } else if (mode == 2) {
              handler.reject(DioException(
                requestOptions: options,
                response: Response(requestOptions: options, statusCode: 500),
                type: DioExceptionType.badResponse,
              ));
            } else {
              throw TimeoutException('vector timed out');
            }
          },
        ));

      final rag = SermonRagService(
        apiDio: api,
        vectorDio: vector,
        storage: storage,
        analyticsService: telemetry.service,
      );

      await expectLater(rag.searchMoments('John 3:16'), throwsA(isA<DioException>()));
      mode = 1;
      await expectLater(rag.searchMoments('grace'), throwsA(isA<DioException>()));
      mode = 2;
      await expectLater(rag.searchMoments('hope'), throwsA(isA<DioException>()));
      mode = 3;
      await expectLater(rag.searchMoments('joy'), throwsA(isA<DioException>()));

      await telemetry.service.flush();
      expect(telemetry.events, hasLength(4));
      expect(telemetry.events[0]['metadata']['status'], 'timeout');
      expect(telemetry.events[0]['metadata']['queryType'], 'verse_ref');
      expect(telemetry.events[1]['metadata']['status'], 'rate_limited');
      expect(telemetry.events[2]['metadata']['status'], 'error');
      expect(telemetry.events[3]['metadata']['status'], 'timeout');
    });
  });

  group('optional backend reranking', () {
    final hits = [
      {'id': 'c1', 'score': 0.032, 'metadata': {'videoId': 'v1', 'startSeconds': 10}},
      {'id': 'c2', 'score': 0.028, 'metadata': {'videoId': 'v2', 'startSeconds': 20}},
      {'id': 'c3', 'score': 0.024, 'metadata': {'videoId': 'v3', 'startSeconds': 30}},
    ];

    Dio makeApi(Object? Function(RequestOptions) onRerank) => Dio()
      ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
        if (options.path.endsWith('/config')) {
          handler.resolve(Response(requestOptions: options, data: {
            'proxySearch': true,
            'upstashVector': {'restUrl': 'https://vector.example', 'readOnlyToken': null, 'namespace': 'video-chunks'},
          }));
          return;
        }
        if (options.path.endsWith('/rerank')) {
          final res = onRerank(options);
          if (res is DioException) {
            handler.reject(res);
          } else {
            handler.resolve(Response(requestOptions: options, data: res));
          }
          return;
        }
        handler.resolve(Response(requestOptions: options, data: {'results': hits}));
      }));

    test('reorders moments when backend rerank succeeds', () async {
      final storage = _StorageMock();
      _stubStorageWrites(storage);
      final service = SermonRagService(
        apiDio: makeApi((_) => {'order': ['c3', 'c1', 'c2'], 'reranked': true, 'status': 'ok'}),
        vectorDio: Dio(),
        storage: storage,
      );
      final res = await service.searchMomentsWithExpansion('how to pray');
      expect(res.reranked, isTrue);
      expect(res.moments.map((m) => m.chunkId), ['c3', 'c1', 'c2']);
    });

    test('falls back to score order when rerank fails or is disabled', () async {
      final storage = _StorageMock();
      _stubStorageWrites(storage);
      for (final reply in <Object? Function(RequestOptions)>[
        (_) => {'order': ['c3', 'c1', 'c2'], 'reranked': false, 'status': 'rate_limited'},
        (o) => DioException(requestOptions: o, response: Response(requestOptions: o, statusCode: 503), type: DioExceptionType.badResponse),
      ]) {
        final service = SermonRagService(apiDio: makeApi(reply), vectorDio: Dio(), storage: storage);
        final res = await service.searchMomentsWithExpansion('how to pray');
        expect(res.reranked, isFalse);
        expect(res.moments.map((m) => m.chunkId), ['c1', 'c2', 'c3']);
      }
    });
  });
}
