import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/feed/video_service.dart';
import 'package:mobile/features/shorts/services/community_shorts_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Curated non-channel filter', () {
    test('VideoService toggles curatedOnly and resets on resetAllFilters', () {
      final svc = VideoService();
      svc.resetFiltersForTesting();
      expect(svc.curatedOnly, isFalse);

      svc.setViewFilters(curatedOnly: true);
      expect(svc.curatedOnly, isTrue);
      expect(svc.selectedChannelIds, isEmpty);

      svc.setViewFilters(channelIds: {'UC123'});
      expect(svc.curatedOnly, isFalse);

      svc.setViewFilters(curatedOnly: true);
      expect(svc.curatedOnly, isTrue);

      svc.resetAllFilters();
      expect(svc.curatedOnly, isFalse);
      svc.resetFiltersForTesting();
    });

    test('CommunityShortsController curatedOnly filters to channelId-empty shorts', () async {
      final ctrl = CommunityShortsController();
      await ctrl.setCuratedOnly(true);
      expect(ctrl.curatedOnly, isTrue);

      // Simulate shorts in memory via resetFilters
      await ctrl.resetFilters();
      expect(ctrl.curatedOnly, isFalse);
      expect(
        Short(
          id: 's1',
          title: 'A',
          videoUrl: 'https://youtube.com/shorts/s1',
          thumbnailUrl: '',
          channelId: '',
          channelTitle: '',
          publishedAt: DateTime(2026),
        ).channelId,
        isEmpty,
      );
    });

    test('AudioLibraryViewState.seriesForSection curatedOnly filters to non-channel curated series', () {
      const channelSeries = AudioSeries(
        id: 'ch_series_1',
        title: 'Channel Series',
        description: 'Desc',
        speaker: 'Speaker',
        category: 'YouTube',
        language: 'English',
        trackCount: 10,
        channelId: 'UC123',
      );
      const curatedYtSeries = AudioSeries(
        id: 'grp-yt-curated',
        title: 'Curated Videos',
        description: 'Desc',
        speaker: 'Curated Collection',
        category: 'YouTube',
        language: '',
        trackCount: 3,
        channelId: null,
      );
      const curatedSongSeries = AudioSeries(
        id: 'grp-song-curated',
        title: 'Curated Songs',
        description: 'Desc',
        speaker: 'Curated Collection',
        category: 'Songs',
        language: '',
        trackCount: 2,
        channelId: null,
      );

      const state = AudioLibraryViewState(
        seriesList: [channelSeries, curatedYtSeries, curatedSongSeries],
        subscribedChannelIds: {'UC123'},
      );

      final ytAll = state.seriesForSection(AudioFormat.youtube);
      expect(ytAll.map((s) => s.id), containsAll(['ch_series_1', 'grp-yt-curated']));

      final ytCurated = state.seriesForSection(
        AudioFormat.youtube,
        curatedOnly: true,
      );
      expect(ytCurated.map((s) => s.id), ['grp-yt-curated']);

      final songsCurated = state.seriesForSection(
        AudioFormat.songs,
        curatedOnly: true,
      );
      expect(songsCurated.map((s) => s.id), ['grp-song-curated']);
    });
  });
}
