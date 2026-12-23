import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _RecordingAdapter implements HttpClientAdapter {
  final List<String> calls = [];
  final int Function(RequestOptions options)? statusOverride;
  final Object? Function(RequestOptions options)? bodyOverride;

  _RecordingAdapter({this.statusOverride, this.bodyOverride});

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls.add('${options.method} ${options.path}');
    final status = statusOverride?.call(options) ?? 200;
    return ResponseBody.fromString(
      jsonEncode(bodyOverride?.call(options) ?? {'ok': status < 400}),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _DeferredPreferencesAdapter implements HttpClientAdapter {
  final Completer<void> patchStarted = Completer<void>();
  final Completer<ResponseBody> patchResponse = Completer<ResponseBody>();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    if (options.method == 'PATCH' &&
        options.path.endsWith('/api/user/preferences')) {
      patchStarted.complete();
      return patchResponse.future;
    }
    return Future.value(
      ResponseBody.fromString(
        jsonEncode({'ok': true}),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType]
        },
      ),
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('sends analytics with preferences and retains unacknowledged events', () async {
    final analytics = AnalyticsService.forTesting(
      deviceIdProvider: () async => 'device-123',
      platformOverride: 'android',
      appVersionOverride: '2.0.0',
    );
    await analytics.initialize();
    analytics.trackFeatureAction('articles', 'open');
    final bodies = <Map>[];
    var accepted = false;
    final adapter = _RecordingAdapter(bodyOverride: (options) {
      if (options.path.endsWith('/api/user/preferences')) {
        bodies.add(options.data as Map);
        return {'themeMode': 'dark', if (accepted) 'analyticsAccepted': 1};
      }
      return {'ok': true};
    });
    final sync = UserSyncService.forTesting(
      dio: Dio()..httpClientAdapter = adapter,
      canSyncCheck: () => true,
      analytics: analytics,
    )..setActiveUserForTesting('u1');
    await sync.enqueuePreference('themeMode', 'dark');
    await sync.flushOutbox(includeDeferred: true);
    expect(bodies.single['analytics']['events'], hasLength(1));
    expect(analytics.queuedCount, 1);
    accepted = true;
    await sync.enqueuePreference('themeMode', 'dark');
    await sync.flushOutbox(includeDeferred: true);
    expect(bodies, hasLength(2));
    expect(analytics.queuedCount, 0);
    sync.dispose();
    analytics.dispose();
  });

  test('flushes playlist_op entries strictly FIFO across all 6 op types',
      () async {
    final adapter = _RecordingAdapter();
    final dio = Dio()..httpClientAdapter = adapter;
    final sync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    sync.setActiveUserForTesting('u1');

    await sync.enqueuePlaylistOp(
      opType: 'create',
      playlistId: 'p1',
      payload: {'title': 'My List', 'description': 'Desc'},
    );
    await sync.enqueuePlaylistOp(
      opType: 'add_item',
      playlistId: 'p1',
      payload: {'videoId': 'v1'},
    );
    await sync.enqueuePlaylistOp(
      opType: 'reorder',
      playlistId: 'p1',
      payload: {
        'videoIds': ['v1']
      },
    );
    await sync.enqueuePlaylistOp(
      opType: 'update',
      playlistId: 'p1',
      payload: {'title': 'Renamed'},
    );
    await sync.enqueuePlaylistOp(
      opType: 'remove_item',
      playlistId: 'p1',
      payload: {'videoId': 'v1'},
    );
    await sync.enqueuePlaylistOp(
      opType: 'delete',
      playlistId: 'p1',
    );

    expect(sync.hasPendingPlaylistOps('p1'), isTrue);

    // Enable sync via a second instance reading the same SharedPreferences
    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    await flushingSync.flushOutbox();

    expect(adapter.calls, [
      'POST /api/user/playlists',
      'POST /api/user/playlists/p1/items',
      'PUT /api/user/playlists/p1/items/reorder',
      'PATCH /api/user/playlists/p1',
      'DELETE /api/user/playlists/p1/items/v1',
      'DELETE /api/user/playlists/p1',
    ]);
    expect(flushingSync.hasPendingPlaylistOps('p1'), isFalse);
  });

  test(
      'stops FIFO loop on transient 500 error and retains failing + subsequent ops',
      () async {
    final adapter = _RecordingAdapter(
      statusOverride: (opts) => opts.path.endsWith('/items') ? 503 : 200,
    );
    final dio = Dio()..httpClientAdapter = adapter;
    final sync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    sync.setActiveUserForTesting('u1');

    await sync.enqueuePlaylistOp(
        opType: 'create', playlistId: 'p1', payload: {'title': 'A'});
    await sync.enqueuePlaylistOp(
        opType: 'add_item', playlistId: 'p1', payload: {'videoId': 'v1'});
    await sync.enqueuePlaylistOp(
        opType: 'update', playlistId: 'p1', payload: {'title': 'B'});

    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    await flushingSync.flushOutbox();

    // Create succeeded, add_item hit 503 -> stopped before update!
    expect(adapter.calls, [
      'POST /api/user/playlists',
      'POST /api/user/playlists/p1/items',
    ]);
    expect(flushingSync.pendingOps.length, 2);
    expect(flushingSync.hasPendingPlaylistOps('p1'), isTrue);
  });

  test('drops permanent 404/400 op so queue never deadlocks', () async {
    final adapter = _RecordingAdapter(
      statusOverride: (opts) =>
          opts.path.endsWith('/items/v_missing') ? 404 : 200,
    );
    final dio = Dio()..httpClientAdapter = adapter;
    final sync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    sync.setActiveUserForTesting('u1');

    await sync.enqueuePlaylistOp(
      opType: 'remove_item',
      playlistId: 'p1',
      payload: {'videoId': 'v_missing'},
    );
    await sync.enqueuePlaylistOp(
      opType: 'update',
      playlistId: 'p1',
      payload: {'title': 'Still Runs'},
    );

    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    await flushingSync.flushOutbox();

    expect(adapter.calls, [
      'DELETE /api/user/playlists/p1/items/v_missing',
      'PATCH /api/user/playlists/p1',
    ]);
    expect(flushingSync.pendingOps, isEmpty);
  });

  test('patches acknowledged watch-later state with the saved video snapshot',
      () async {
    var opId = '';
    final adapter = _RecordingAdapter(
      bodyOverride: (options) => options.path.endsWith('/watch-items/batch')
          ? {
              'results': [
                {'opId': opId, 'status': 'ok'},
              ],
            }
          : {'ok': true},
    );
    final dio = Dio()..httpClientAdapter = adapter;
    final queuedSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    queuedSync.setActiveUserForTesting('u1');
    await queuedSync.enqueueWatchItem(
      itemType: UserSyncService.watchLaterType,
      itemId: 'v1',
      payloadJson: jsonEncode({'id': 'v1', 'title': 'Saved title'}),
    );
    opId = queuedSync.pendingOps.values.single.opId;

    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    flushingSync.setRemoteStateForTesting({'watchLater': <dynamic>[]});
    await flushingSync.flushOutbox();

    final items = flushingSync.remoteState!['watchLater'] as List;
    final row = items.single as Map;
    expect((row['video'] as Map)['title'], 'Saved title');
    expect(flushingSync.pendingOps, isEmpty);
  });

  test('replays offline completion and mark-unwatched independently of playheads',
      () async {
    final posted = <Map<String, dynamic>>[];
    final adapter = _RecordingAdapter(bodyOverride: (options) {
      if (!options.path.endsWith('/watch-items/batch')) return {'ok': true};
      final data = options.data as Map;
      posted.addAll((data['items'] as List).map(
        (item) => Map<String, dynamic>.from(item as Map),
      ));
      return {
        'results': [
          for (final item in posted) {'opId': item['opId'], 'status': 'ok'},
        ],
      };
    });
    final dio = Dio()..httpClientAdapter = adapter;
    addTearDown(() => dio.close(force: true));
    final offline =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    offline.setActiveUserForTesting('completion-user');
    await offline.enqueueWatchItem(
      itemType: 'video_completion',
      itemId: 'just-finished',
    );
    await offline.enqueueWatchItem(
      itemType: 'video_completion',
      itemId: 'marked-unwatched',
      isDeleted: true,
    );
    await offline.enqueueWatchItem(
      itemType: 'video_playhead',
      itemId: 'just-finished',
      positionSeconds: 31,
      durationSeconds: 120,
    );
    expect(adapter.calls, isEmpty);

    final online =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    online.setActiveUserForTesting('completion-user');
    online.setRemoteStateForTesting({
      'videoCompletedIds': ['previously-finished', 'marked-unwatched'],
      'videoCompletionTombstones': {'just-finished': 100},
    });
    await online.flushOutbox(includeDeferred: true);

    expect(adapter.calls, ['POST /api/user/watch-items/batch']);
    expect(posted.map((item) => item['itemType']), [
      'video_completion',
      'video_completion',
      'video_playhead',
    ]);
    expect(online.pendingOps, isEmpty);
    final remote = online.remoteState!;
    expect(remote['videoCompletedIds'],
        unorderedEquals(['just-finished', 'previously-finished']));
    expect(remote['videoCompletionTombstones'],
        {'marked-unwatched': posted[1]['clientUpdatedAt']});
    expect((remote['videoPlayheads'] as Map)['just-finished'],
        containsPair('positionSeconds', 31));
  });

  test(
      'patches acknowledged history, playback, subscription, and playlist state',
      () async {
    var watchOpIds = <String>[];
    final adapter = _RecordingAdapter(
      bodyOverride: (options) => options.path.endsWith('/watch-items/batch')
          ? {
              'results': [
                for (final opId in watchOpIds) {'opId': opId, 'status': 'ok'},
              ],
            }
          : {'ok': true},
    );
    final dio = Dio()..httpClientAdapter = adapter;
    final queuedSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    queuedSync.setActiveUserForTesting('u1');
    await queuedSync.enqueueWatchItem(
      itemType: 'video_history',
      itemId: 'history-1',
      positionSeconds: 32,
      durationSeconds: 180,
      payloadJson: jsonEncode({'id': 'history-1', 'title': 'Recent video'}),
    );
    await queuedSync.enqueueWatchItem(
      itemType: 'video_history',
      itemId: 'history-deleted',
      isDeleted: true,
    );
    await queuedSync.enqueueWatchItem(
      itemType: 'video_playhead',
      itemId: 'playhead-1',
      positionSeconds: 72,
      durationSeconds: 240,
    );
    await queuedSync.enqueueWatchItem(
      itemType: 'audio_playback',
      itemId: 'track-1',
      positionSeconds: 19,
      durationSeconds: 90,
      payloadJson: jsonEncode({'title': 'Audio track'}),
    );
    await queuedSync.enqueueSubscription('channel-1', true);
    await queuedSync.enqueuePlaylistOp(
      opType: 'create',
      playlistId: 'playlist-1',
      payload: {
        'title': 'Sermons',
        'playlist': {'id': 'playlist-1', 'title': 'Sermons', 'videos': []},
      },
    );
    await queuedSync.enqueuePlaylistOp(
      opType: 'delete',
      playlistId: 'playlist-deleted',
    );
    watchOpIds = queuedSync.pendingOps.values
        .where((op) => op.kind == 'watch_item')
        .map((op) => op.opId)
        .toList();

    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    flushingSync.setRemoteStateForTesting({
      'subscriptions': <String>[],
      'videoHistory': [
        {
          'video': {'id': 'history-1', 'title': 'Old title'},
          'progressSeconds': 1,
          'durationSeconds': 100,
          'watchedAt': 1,
        },
      ],
      'videoHistoryTombstones': <String, dynamic>{},
      'videoPlayheads': <String, dynamic>{},
      'audioPlayback': null,
      'playlists': <dynamic>[],
      'playlistTombstones': <String, dynamic>{},
    });
    await flushingSync.flushOutbox(includeDeferred: true);

    final history = flushingSync.remoteState!['videoHistory'] as List;
    final historyRow = history.single as Map;
    expect((historyRow['video'] as Map)['title'], 'Recent video');
    expect(historyRow['progressSeconds'], 32);
    expect(historyRow['durationSeconds'], 180);
    expect(historyRow['watchedAt'], greaterThan(0));
    expect(
      (flushingSync.remoteState!['videoHistoryTombstones'] as Map)
          .containsKey('history-deleted'),
      isTrue,
    );
    expect(
      (flushingSync.remoteState!['videoPlayheads'] as Map)['playhead-1'],
      containsPair('positionSeconds', 72),
    );
    expect(flushingSync.remoteState!['audioPlayback'],
        containsPair('trackId', 'track-1'));
    expect(flushingSync.remoteState!['subscriptions'], contains('channel-1'));
    expect(
      (flushingSync.remoteState!['playlists'] as List).single['id'],
      'playlist-1',
    );
    expect(
      (flushingSync.remoteState!['playlistTombstones'] as Map)
          .containsKey('playlist-deleted'),
      isTrue,
    );
  });

  test('does not apply an older preference response over a newer pending edit',
      () async {
    final adapter = _DeferredPreferencesAdapter();
    final dio = Dio()..httpClientAdapter = adapter;
    final queuedSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);
    queuedSync.setActiveUserForTesting('u1');
    await queuedSync.enqueuePreference('themeMode', 'light');

    final flushingSync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => true);
    flushingSync.setActiveUserForTesting('u1');
    flushingSync.setRemoteStateForTesting({
      'preferences': {'themeMode': 'system'},
    });
    final flush = flushingSync.flushOutbox(includeDeferred: true);
    await adapter.patchStarted.future;

    await queuedSync.enqueuePreference('themeMode', 'dark');
    adapter.patchResponse.complete(
      ResponseBody.fromString(
        jsonEncode({'themeMode': 'light'}),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType]
        },
      ),
    );
    await flush;

    expect(flushingSync.remoteState!['preferences'], {'themeMode': 'system'});
    expect(flushingSync.pendingOps.values.single.prefValue, 'dark');
  });

  test('clearAllDeviceData wipes playlist and watch later caches', () async {
    final dio = Dio()..httpClientAdapter = _RecordingAdapter();
    final sync =
        UserSyncService.forTesting(dio: dio, canSyncCheck: () => false);

    await sync.onUserChanged('signed_1');
    await sync.enqueuePlaylistOp(
        opType: 'create', playlistId: 'p1', payload: {'title': 'My List'});
    await sync.enqueuePlaylistOp(
        opType: 'add_item', playlistId: 'p1', payload: {'videoId': 'v1'});
    expect(sync.pendingOps.values.map((o) => o.itemType).toList(),
        ['create', 'add_item']);

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('watch_later_v1_signed_1', '[]');
    await prefs.setString('playlists_v1_signed_1', '[]');

    await sync.clearAllDeviceData();
    expect(prefs.getString('watch_later_v1_signed_1'), isNull);
    expect(prefs.getString('playlists_v1_signed_1'), isNull);
  });
}
