import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _StateAdapter implements HttpClientAdapter {
  int requests = 0;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? stream,
      Future<void>? cancelFuture) async {
    requests++;
    return ResponseBody.fromString('{"serverTime":1700000000000}', 200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType]
        });
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('resume reuses a fresh user state and forced pulls still run', () async {
    SharedPreferences.setMockInitialValues({});
    final adapter = _StateAdapter();
    final dio = Dio(BaseOptions(baseUrl: 'https://example.test'))
      ..httpClientAdapter = adapter;
    final sync = UserSyncService.forTesting(dio: dio, canSyncCheck: () => true)
      ..setActiveUserForTesting('u1');
    await sync.pullAndFlush(force: true);
    expect(sync.hasFreshRemoteState, isTrue);
    await sync.pullOnResume();
    expect(adapter.requests, 1);
    await sync.pullAndFlush(force: true);
    expect(adapter.requests, 2);
    dio.close();
  });
}
