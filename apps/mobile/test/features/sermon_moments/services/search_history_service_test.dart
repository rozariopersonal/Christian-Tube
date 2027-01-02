import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_sync_service.dart';
import 'package:mobile/features/sermon_moments/services/search_history_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const service = SearchHistoryService();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    UserSyncService.instance.setRemoteStateForTesting(null);
  });

  tearDown(() {
    UserSyncService.instance.setRemoteStateForTesting(null);
  });

  test('add, remove, and clear persist video search history locally', () async {
    expect(await service.load(SearchHistoryScope.video), isEmpty);

    await service.add(SearchHistoryScope.video, 'Faith');
    await service.add(SearchHistoryScope.video, 'Grace');
    await service.add(SearchHistoryScope.video, 'faith');
    expect(await service.load(SearchHistoryScope.video), ['faith', 'Grace']);

    await service.remove(SearchHistoryScope.video, 'Grace');
    expect(await service.load(SearchHistoryScope.video), ['faith']);

    await service.clear(SearchHistoryScope.video);
    expect(await service.load(SearchHistoryScope.video), isEmpty);
  });

  test('load merges remote videoSearches and applies tombstones', () async {
    SharedPreferences.setMockInitialValues({
      'search_history_video': ['LocalOnly', 'DeletedRemote'],
    });
    UserSyncService.instance.setRemoteStateForTesting({
      'videoSearches': [
        {'query': 'Grace', 'updatedAt': 2000},
        {'query': 'Faith', 'updatedAt': 3000},
      ],
      'videoSearchTombstones': {
        'deletedremote': 4000,
      },
    });

    final loaded = await service.load(SearchHistoryScope.video);
    expect(loaded, ['Faith', 'Grace', 'LocalOnly']);
  });

  test('load returns local items for non-video scopes regardless of remote state', () async {
    UserSyncService.instance.setRemoteStateForTesting({
      'videoSearches': [
        {'query': 'RemoteOnly', 'updatedAt': 5000},
      ],
    });
    await service.add(SearchHistoryScope.moments, 'humility');
    expect(await service.load(SearchHistoryScope.moments), ['humility']);
  });
}
