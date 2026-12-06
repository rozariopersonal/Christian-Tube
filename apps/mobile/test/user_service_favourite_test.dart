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
    UserService().resetFavouriteForTesting();
  });

  test('signed-out setVideoFavourite persists metadata snapshot and survives reload',
      () async {
    final userService = UserService();
    final video = _sampleVideo('vid-local-1', title: 'Walking in the Light');

    await userService.setVideoFavourite(video.id, true, video: video);

    expect(userService.isVideoFavourite(video.id), isTrue);
    expect(userService.favouriteVideoIds, contains(video.id));
    final snapshots = userService.getFavouriteVideoSnapshots();
    expect(snapshots, hasLength(1));
    expect(snapshots.first.id, video.id);
    expect(snapshots.first.title, 'Walking in the Light');

    // Simulate cold reload from SharedPreferences
    userService.resetFavouriteForTesting();
    await userService.setVideoFavourite('vid-local-2', true,
        video: _sampleVideo('vid-local-2', title: 'Second Sermon'));

    final reloaded = userService.getFavouriteVideoSnapshots();
    expect(reloaded.map((v) => v.id), containsAll(['vid-local-1', 'vid-local-2']));
  });

  test('signed-in tombstone reconciliation removes unfavourited video and sign-out clears local favourites',
      () async {
    final userService = UserService();
    final sync = UserSyncService.instance;
    final video = _sampleVideo('vid-sync-1', title: 'Synced Sermon');

    sync.setActiveUserForTesting('user-1');
    sync.setRemoteStateForTesting({
      'favouriteVideos': [
        {'video': video.toJson(), 'favouriteAt': 1000},
      ],
      'favouriteVideoTombstones': <String, dynamic>{},
    });
    await Future<void>.delayed(Duration.zero);

    expect(userService.isVideoFavourite('vid-sync-1'), isTrue);
    expect(userService.getFavouriteVideoSnapshots().map((v) => v.title),
        contains('Synced Sermon'));

    // Remote tombstone (e.g. removed on Web) reconciles local state
    sync.setRemoteStateForTesting({
      'favouriteVideos': <dynamic>[],
      'favouriteVideoTombstones': {'vid-sync-1': 2000},
    });
    await Future<void>.delayed(Duration.zero);

    expect(userService.isVideoFavourite('vid-sync-1'), isFalse);
    expect(userService.favouriteVideoIds, isNot(contains('vid-sync-1')));
    expect(userService.getFavouriteVideoSnapshots(), isEmpty);

    // Re-favourite locally, then clearAllDeviceData removes both pref keys and clears memory
    await userService.setVideoFavourite(video.id, true, video: video);
    expect(userService.isVideoFavourite(video.id), isTrue);

    await sync.clearAllDeviceData();
    await Future<void>.delayed(Duration.zero);

    expect(userService.favouriteVideoIds, isEmpty);
    expect(userService.getFavouriteVideoSnapshots(), isEmpty);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('favourite_video_ids_v1'), isNull);
    expect(prefs.getString('favourite_video_snapshots_v1'), isNull);
  });

  test('signed-in snapshot fallback uses local metadata when remote title is empty or remoteState is null',
      () async {
    final userService = UserService();
    final sync = UserSyncService.instance;
    final video = _sampleVideo('vid-fallback-1', title: 'Local Cached Title');

    // Save local favourite first while signed out
    await userService.setVideoFavourite(video.id, true, video: video);

    // Sign in with remoteState still null: getFavouriteVideoSnapshots falls back to local snapshot
    sync.setActiveUserForTesting('user-2');
    expect(
      userService.getFavouriteVideoSnapshots().map((v) => v.title),
      contains('Local Cached Title'),
    );

    // Remote state arrives with id-only entry (empty title): falls back to local snapshot
    sync.setRemoteStateForTesting({
      'favouriteVideos': [
        {
          'video': {'id': video.id},
          'favouriteAt': 1500,
        },
      ],
      'favouriteVideoTombstones': <String, dynamic>{},
    });
    expect(
      userService.getFavouriteVideoSnapshots().map((v) => v.title),
      contains('Local Cached Title'),
    );

    // Cold reload while signed in reconciles SharedPreferences with synced remote IDs
    userService.resetFavouriteForTesting();
    sync.setRemoteStateForTesting({
      'favouriteVideos': [
        {
          'video': _sampleVideo('vid-remote-only', title: 'Remote Only').toJson(),
          'favouriteAt': 2000,
        },
      ],
      'favouriteVideoTombstones': <String, dynamic>{},
    });
    userService.getFavouriteVideoSnapshots();
    await Future<void>.delayed(const Duration(milliseconds: 20));
    expect(userService.favouriteVideoIds, equals({'vid-remote-only'}));
  });
}
