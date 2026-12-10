import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/features/sermon_rag/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_rag/services/sermon_rag_service.dart';

class _StorageMock extends Mock implements FlutterSecureStorage {}

void _stubStorageWrites(_StorageMock storage) {
  when(() => storage.write(key: any(named: 'key'), value: any(named: 'value')))
      .thenAnswer((_) async {});
  when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});
}

Dio _configDio({
  String? key = 'gemini-test-key',
  String? model = 'gemini-test-model',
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
        'geminiApiKey': key,
        'model': model,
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
  TestWidgetsFlutterBinding.ensureInitialized();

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

  test('streams grounded Gemini text with source and prior-turn context',
      () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    RequestOptions? geminiRequest;
    final gemini = Dio();
    gemini.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      geminiRequest = options;
      handler.resolve(Response<ResponseBody>(
        requestOptions: options,
        data: ResponseBody.fromString(
          'data: {"event_type":"step.delta","delta":{"type":"text","text":"Grounded [S1]."}}\n'
          'data: {"event_type":"interaction.completed"}\n',
          200,
          headers: {
            Headers.contentTypeHeader: ['text/event-stream']
          },
        ),
      ));
    }));
    final service = SermonRagService(
      apiDio: _configDio(),
      geminiDio: gemini,
      vectorDio: Dio(),
      storage: storage,
    );
    const source = SermonMoment(
      chunkId: 'chunk-1',
      videoId: 'video-1',
      title: 'Prayer and Hope',
      channelName: 'CFC India',
      quote: 'Prayer anchors us in hope.',
      startSeconds: 125,
      endSeconds: 160,
      score: 0.9,
    );
    final history = [
      SermonChatMessage(
        id: 'user-1',
        role: 'user',
        text: 'What is hope?',
        createdAt: DateTime.utc(2026),
      ),
      SermonChatMessage(
        id: 'assistant-1',
        role: 'assistant',
        text: 'Hope trusts God.',
        createdAt: DateTime.utc(2026),
      ),
      SermonChatMessage(
        id: 'user-2',
        role: 'user',
        text: 'How does prayer help?',
        createdAt: DateTime.utc(2026),
      ),
    ];

    final answer = await service
        .answer('How does prayer help?', [source], history)
        .toList();

    expect(answer, ['Grounded [S1].']);
    expect(geminiRequest?.path, '/v1beta/interactions');
    expect(geminiRequest?.headers['x-goog-api-key'], 'gemini-test-key');
    final body = geminiRequest?.data as Map<String, dynamic>;
    expect(body['model'], 'gemini-test-model');
    expect(body['stream'], isTrue);
    expect(body['store'], isFalse);
    expect(body['input'], contains('Prayer anchors us in hope.'));
    expect(body['input'], contains('Assistant: Hope trusts God.'));
    expect(body['input'], contains('Question: How does prayer help?'));
    service.cancelResponse();
  });

  test('uses secure cached vector and Gemini config when refresh fails',
      () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    final cached = <String, String>{
      'sermon_rag_gemini_key': 'cached-gemini-key',
      'sermon_rag_gemini_model': 'cached-model',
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

  test('reports a missing Gemini key without making an inference request',
      () async {
    final storage = _StorageMock();
    _stubStorageWrites(storage);
    when(() => storage.read(key: any(named: 'key')))
        .thenAnswer((_) async => null);
    var called = false;
    final gemini = Dio();
    gemini.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      called = true;
      handler.next(options);
    }));
    final service = SermonRagService(
      apiDio: _configDio(key: null),
      geminiDio: gemini,
      vectorDio: Dio(),
      storage: storage,
    );

    await expectLater(service.answer('question', const [], const []).toList(),
        throwsStateError);
    expect(called, isFalse);
  });
}

