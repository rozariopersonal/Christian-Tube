import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/playlists/services/playlist_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Video _video(String id, {String title = 'Sermon'}) => Video(
      id: id,
      title: title,
      thumbnailUrl: 'https://img.youtube.com/vi/$id/hqdefault.jpg',
      channelId: 'ch1',
      channelTitle: 'Grace Church',
      publishedAt: DateTime(2025, 1, 1),
      duration: '10:00',
    );

void main() {
  late UserSyncService sync;
  late PlaylistService service;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    sync = UserSyncService.forTesting(
      dio: Dio(),
      canSyncCheck: () => false,
    );
    sync.setActiveUserForTesting('u1');

    var counter = 0;
    service = PlaylistService.forTesting(
      syncService: sync,
      userId: 'u1',
      idGenerator: () => 'pl-${++counter}',
    );
    await service.init();
  });

  tearDown(() {
    service.dispose();
    sync.dispose();
  });

  test('creates playlist with videos, trims metadata, and notifies once',
      () async {
    var notifyCount = 0;
    service.addListener(() => notifyCount++);

    final v1 = _video('v1', title: 'First');
    final v2 = _video('v2', title: 'Second');
    final v3 = _video('v3', title: 'Third');

    final created = await service.createPlaylistWithVideos(
      '  Sunday Queue  ',
      videos: [v1, v2, v3],
      description: '  Morning messages  ',
    );

    expect(created.id, 'pl-1');
    expect(created.title, 'Sunday Queue');
    expect(created.description, 'Morning messages');
    expect(created.videos.map((v) => v.id).toList(), ['v1', 'v2', 'v3']);
    expect(created.videoCount, 3);
    expect(created.thumbnailUrl, v1.thumbnailUrl);
    expect(service.playlists.length, 1);
    expect(service.getById('pl-1')?.videos.length, 3);
    expect(notifyCount, 1);
  });

  test('deduplicates videos by id preserving order and skips empty ids',
      () async {
    final v1 = _video('v1', title: 'First');
    final v2 = _video('v2', title: 'Second');
    final v1Dup = _video('v1', title: 'Duplicate First');
    final v3 = _video('v3', title: 'Third');
    final vEmpty = _video('', title: 'Invalid');

    final created = await service.createPlaylistWithVideos(
      'Study',
      videos: [vEmpty, v1, v2, v1Dup, v3, v2],
      description: '   ',
    );

    expect(created.description, isNull);
    expect(created.videos.map((v) => v.id).toList(), ['v1', 'v2', 'v3']);
    expect(created.videos.first.title, 'First');
    expect(created.videoCount, 3);
    expect(created.thumbnailUrl, v1.thumbnailUrl);
  });

  test('handles empty video list with null thumbnail and only create sync op',
      () async {
    var notifyCount = 0;
    service.addListener(() => notifyCount++);

    final created = await service.createPlaylistWithVideos(
      'Empty Queue',
      videos: const [],
    );

    expect(created.videos, isEmpty);
    expect(created.videoCount, 0);
    expect(created.thumbnailUrl, isNull);
    expect(notifyCount, 1);

    final ops = sync.pendingOps.values.toList();
    expect(ops.length, 1);
    expect(ops.first.kind, 'playlist_op');
    expect(ops.first.itemType, 'create');
    expect(ops.first.itemId, 'pl-1');
  });

  test('persists playlist and videos to SharedPreferences', () async {
    await service.createPlaylistWithVideos(
      'Persisted',
      videos: [_video('v1'), _video('v2')],
      description: 'Saved locally',
    );

    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('playlists_v1_u1');
    expect(raw, isNotNull);
    final decoded = jsonDecode(raw!) as List<dynamic>;
    expect(decoded.length, 1);

    final reloaded = PlaylistService.forTesting(syncService: sync, userId: 'u1');
    await reloaded.init();
    addTearDown(reloaded.dispose);

    final restored = reloaded.getById('pl-1');
    expect(restored, isNotNull);
    expect(restored!.title, 'Persisted');
    expect(restored.description, 'Saved locally');
    expect(restored.videoCount, 2);
    expect(restored.thumbnailUrl, _video('v1').thumbnailUrl);
    expect(restored.videos.map((v) => v.id).toList(), ['v1', 'v2']);
  });

  test('enqueues create followed by add_item sync ops for unique videos',
      () async {
    await service.createPlaylistWithVideos(
      'Synced Batch',
      videos: [_video('v1'), _video('v2'), _video('v1'), _video('v3')],
      description: 'Batch sync',
    );

    final ops = sync.pendingOps.values.toList();
    expect(ops.length, 4);

    expect(ops[0].itemType, 'create');
    expect(ops[0].itemId, 'pl-1');
    final createPayload =
        jsonDecode(ops[0].payloadJson!) as Map<String, dynamic>;
    expect(createPayload['title'], 'Synced Batch');
    expect(createPayload['description'], 'Batch sync');

    expect(ops[1].itemType, 'add_item');
    expect(ops[1].itemId, 'pl-1');
    expect(
      (jsonDecode(ops[1].payloadJson!) as Map<String, dynamic>)['videoId'],
      'v1',
    );

    expect(ops[2].itemType, 'add_item');
    expect(
      (jsonDecode(ops[2].payloadJson!) as Map<String, dynamic>)['videoId'],
      'v2',
    );

    expect(ops[3].itemType, 'add_item');
    expect(
      (jsonDecode(ops[3].payloadJson!) as Map<String, dynamic>)['videoId'],
      'v3',
    );
  });
}
