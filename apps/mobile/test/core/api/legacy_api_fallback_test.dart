import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/legacy_api_fallback.dart';

class _Adapter implements HttpClientAdapter {
  _Adapter(this.status);
  final int status;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? stream,
      Future<void>? cancelFuture) async {
    requests.add(options);
    return ResponseBody.fromString('{}', options.path == '/new' ? status : 200);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  for (final status in [200, 404, 401, 500]) {
    test('legacy fallback for HTTP $status', () async {
      final adapter = _Adapter(status);
      final dio = Dio(BaseOptions(baseUrl: 'https://example.test'))
        ..httpClientAdapter = adapter;
      final result = getWithLegacyFallback(dio, '/new', '/old',
          queryParameters: {'limit': 10});
      if (status == 401 || status == 500) {
        await expectLater(result, throwsA(isA<DioException>()));
      } else {
        expect((await result).statusCode, 200);
      }
      expect(adapter.requests.map((r) => r.path),
          status == 404 ? ['/new', '/old'] : ['/new']);
      expect(adapter.requests.last.queryParameters, {'limit': 10});
      dio.close();
    });
  }
}
