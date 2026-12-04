import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Video _sampleVideo(String id, {String title = 'Sample Sermon'}) => Video(
      id: id,
      title: title,
      thumbnailUrl: 'https://example.com/$id.jpg',
      channelId: 'ch-1',
      channelTitle: 'Grace Channel',
      publishedAt: DateTime.utc(2026, 1, 1),
      duration: '12:34',
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await UserSyncService.instance.onUserChanged(null);
    UserService().resetLikesForTesting();
  });

  test('signed-out setVideoLiked persists metadata snapshot and survives reload',
      () async {
    final userService = UserService();
    final video = _sampleVideo('vid-local-1', title: 'Walking in the Light');

    await userService.setVideoLiked(video.id, true, video: video);

    expect(userService.isVideoLiked(video.id), isTrue);
    expect(userService.likedVideoIds, contains(video.id));
    final snapshots = userService.getLikedVideoSnapshots();
    expect(snapshots, hasLength(1));
    expect(snapshots.first.id, video.id);
    expect(snapshots.first.title, 'Walking in the Light');

    // Simulate cold reload from SharedPreferences
    userService.resetLikesForTesting();
    await userService.setVideoLiked('vid-local-2', true,
        video: _sampleVideo('vid-local-2', title: 'Second Sermon'));

    final reloaded = userService.getLikedVideoSnapshots();
    expect(reloaded.map((v) => v.id), containsAll(['vid-local-1', 'vid-local-2']));
  });

  test('signed-in tombstone reconciliation removes unliked video and sign-out clears local likes',
      () async {
    final userService = UserService();
    final sync = UserSyncService.instance;
    final video = _sampleVideo('vid-sync-1', title: 'Synced Sermon');

    sync.setActiveUserForTesting('user-1');
    sync.setRemoteStateForTesting({
      'likedVideos': [
        {'video': video.toJson(), 'likedAt': 1000},
      ],
      'likedVideoTombstones': <String, dynamic>{},
    });
    await Future<void>.delayed(Duration.zero);

    expect(userService.isVideoLiked('vid-sync-1'), isTrue);
    expect(userService.getLikedVideoSnapshots().map((v) => v.title),
        contains('Synced Sermon'));

    // Remote tombstone (e.g. unliked on Web) reconciles local state
    sync.setRemoteStateForTesting({
      'likedVideos': <dynamic>[],
      'likedVideoTombstones': {'vid-sync-1': 2000},
    });
    await Future<void>.delayed(Duration.zero);

    expect(userService.isVideoLiked('vid-sync-1'), isFalse);
    expect(userService.likedVideoIds, isNot(contains('vid-sync-1')));
    expect(userService.getLikedVideoSnapshots(), isEmpty);

    // Re-like locally, then clearAllDeviceData removes both pref keys and clears memory
    await userService.setVideoLiked(video.id, true, video: video);
    expect(userService.isVideoLiked(video.id), isTrue);

    await sync.clearAllDeviceData();
    await Future<void>.delayed(Duration.zero);

    expect(userService.likedVideoIds, isEmpty);
    expect(userService.getLikedVideoSnapshots(), isEmpty);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('liked_video_ids_v1'), isNull);
    expect(prefs.getString('liked_video_snapshots_v1'), isNull);
  });
}
