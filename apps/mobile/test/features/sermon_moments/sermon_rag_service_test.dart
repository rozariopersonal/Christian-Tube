import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/features/sermon_moments/services/sermon_rag_service.dart';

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
}
