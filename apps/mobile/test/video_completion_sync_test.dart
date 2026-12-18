import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/profile/user_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final sync = UserSyncService.instance;
  late UserService user;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await sync.onUserChanged(null);
    user = UserService();
    await user.clearPlaybackDataForSignOut();
  });

  tearDown(() async {
    await sync.onUserChanged(null);
    await user.clearPlaybackDataForSignOut();
  });

  test('remote completion and replay reconcile independently with a later reset',
      () async {
    const id = 'remote-sermon';
    sync.setActiveUserForTesting('watch-completion-user');
    sync.setRemoteStateForTesting({
      'videoCompletedIds': [id],
      'videoCompletionTimes': {id: 100},
      'videoPlayheads': {
        id: {'positionSeconds': 32, 'durationSeconds': 120, 'updatedAt': 150},
      },
    });
    await Future<void>.delayed(Duration.zero);
    expect(user.isWatched(id), isTrue);
    expect(user.isVideoInProgress(id), isTrue);
    expect(await user.getVideoPosition(id), 32);

    sync.setRemoteStateForTesting({
      'videoCompletedIds': <String>[],
      'videoCompletionTombstones': {id: 200},
      'videoPlayheads': {
        id: {'positionSeconds': 117, 'durationSeconds': 120, 'updatedAt': 180},
      },
    });
    await Future<void>.delayed(Duration.zero);
    expect(user.isWatched(id), isFalse);
    expect(user.isVideoInProgress(id), isFalse);
    expect(user.progressFraction(id), 0);
    expect(await user.getVideoPosition(id), 0);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('video_completed_ids_v1'), isEmpty);
    expect(jsonDecode(prefs.getString('video_completion_resets_v1')!),
        {id: 200});

    sync.setRemoteStateForTesting({
      'videoCompletedIds': [id],
      'videoCompletionTimes': {id: 100},
    });
    await Future<void>.delayed(Duration.zero);
    expect(user.isWatched(id), isFalse);

    sync.setRemoteStateForTesting({
      'videoCompletedIds': [id],
      'videoCompletionTimes': {id: 400},
      'videoPlayheads': {
        id: {'positionSeconds': 24, 'durationSeconds': 120, 'updatedAt': 450},
      },
    });
    await Future<void>.delayed(Duration.zero);
    expect(user.isWatched(id), isTrue);
    expect(user.isVideoInProgress(id), isTrue);
    expect(await user.getVideoPosition(id), 24);
  });

  test('loads persisted completion reset and purges it and playheads at signout',
      () async {
    const id = 'stored-sermon';
    const watchedId = 'completed-sermon';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList('video_completed_ids_v1', [watchedId]);
    await prefs.setString(
      'video_completion_resets_v1',
      jsonEncode({id: 200, 'invalid-legacy-entry': 'ignore'}),
    );
    await prefs.setString('video_playheads_map_v1', jsonEncode({
      id: {'positionSeconds': 117, 'durationSeconds': 120, 'updatedAt': 100},
    }));
    await prefs.setDouble('video_playhead_$id', 117);
    await prefs.setString('unrelated_preferences', 'keep');

    await user.loadLocalHistory();
    expect(user.isWatched(watchedId), isTrue);
    expect(user.isWatched(id), isFalse);
    expect(await user.getVideoPosition(id), 0);

    await user.clearPlaybackDataForSignOut();
    expect(user.isWatched(watchedId), isFalse);
    expect(await user.getVideoPosition(id), 0);
    expect(prefs.containsKey('video_completed_ids_v1'), isFalse);
    expect(prefs.containsKey('video_completion_resets_v1'), isFalse);
    expect(prefs.containsKey('video_playheads_map_v1'), isFalse);
    expect(prefs.containsKey('video_playhead_$id'), isFalse);
    expect(prefs.getString('unrelated_preferences'), 'keep');
  });
}
