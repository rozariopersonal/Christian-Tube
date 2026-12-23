import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _SyncAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool failNext = false;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? stream,
      Future<void>? cancelFuture) async {
    requests.add(options);
    if (failNext) {
      failNext = false;
      return ResponseBody.fromString('{}', 503, headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      });
    }
    final data = options.data as Map<String, dynamic>;
    final response = options.path.endsWith('/batch')
        ? {
            'results': [
              for (final item in data['items'] as List)
                {'opId': item['opId'], 'status': 'ok'},
            ],
          }
        : data;
    return ResponseBody.fromString(jsonEncode(response), 200, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('coalesces progress and preferences until the hourly checkpoint',
      (tester) async {
    final adapter = _SyncAdapter();
    final dio = Dio()..httpClientAdapter = adapter;
    final sync = UserSyncService.forTesting(dio: dio, canSyncCheck: () => true)
      ..setActiveUserForTesting('u1');

    await sync.enqueuePreference('themeMode', 'light');
    await sync.enqueuePreference('themeMode', 'dark');
    await sync.enqueueWatchItem(
        itemType: 'video_playhead', itemId: 'v', positionSeconds: 10);
    await sync.enqueueWatchItem(
        itemType: 'video_playhead', itemId: 'v', positionSeconds: 42);
    await sync.enqueueWatchItem(
        itemType: 'audio_playback', itemId: 'audio', positionSeconds: 21);
    await sync.flushOutbox();
    expect(adapter.requests, isEmpty);
    expect(sync.pendingOps.length, 3);

    await tester.pump(const Duration(minutes: 59));
    expect(adapter.requests, isEmpty);
    await tester.pump(const Duration(minutes: 1));
    await sync.flushOutbox();
    expect(adapter.requests.map((r) => r.path),
        ['/api/user/watch-items/batch', '/api/user/preferences']);
    final items = adapter.requests.first.data['items'] as List;
    expect(items, contains(containsPair('positionSeconds', 42)));
    expect(adapter.requests.last.data['themeMode'], 'dark');
    expect(sync.pendingOps, isEmpty);
    sync.dispose();
    dio.close();
  });

  test('background flush retries without losing newer local changes', () async {
    final adapter = _SyncAdapter()..failNext = true;
    final dio = Dio()..httpClientAdapter = adapter;
    final sync = UserSyncService.forTesting(dio: dio, canSyncCheck: () => true)
      ..setActiveUserForTesting('u1');
    await sync.enqueueWatchItem(
        itemType: 'video_playhead', itemId: 'v', positionSeconds: 10);
    await sync.flushOutbox(includeDeferred: true);
    expect(sync.pendingOps, isNotEmpty);
    await sync.enqueueWatchItem(
        itemType: 'video_playhead', itemId: 'v', positionSeconds: 55);
    await Future<void>.delayed(const Duration(milliseconds: 2200));
    await sync.flushOutbox();
    expect(adapter.requests.last.data['items'][0]['positionSeconds'], 55);
    expect(sync.pendingOps, isEmpty);
    sync.dispose();
    dio.close();
  });

  test('splits large deferred watch queues into bounded batches', () async {
    final adapter = _SyncAdapter();
    final dio = Dio()..httpClientAdapter = adapter;
    final sync = UserSyncService.forTesting(dio: dio, canSyncCheck: () => true)
      ..setActiveUserForTesting('u1');
    for (var i = 0; i < 101; i++) {
      await sync.enqueueWatchItem(
        itemType: 'video_history',
        itemId: 'v$i',
        payloadJson: i < 2 ? List.filled(14000, 'é').join() : '{}',
      );
    }
    await sync.flushOutbox(includeDeferred: true);
    expect(adapter.requests.map((r) => (r.data['items'] as List).length),
        [1, 100]);
    expect(
        adapter.requests.every((r) => (r.data['items'] as List).length <= 100),
        isTrue);
    expect(sync.pendingOps, isEmpty);
    sync.dispose();
    dio.close();
  });
}
