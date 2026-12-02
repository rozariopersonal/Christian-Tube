import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_catalog_models.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/services/audio_catalog_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';

class _FakeChannelService extends ChannelService {
  _FakeChannelService(Set<String> initialNames)
      : names = Set.of(initialNames),
        ids = Set.of(initialNames),
        super.forTesting();

  Set<String> names;
  Set<String> ids;

  @override
  Set<String> get subscribedChannelNames => names;

  @override
  Set<String> get subscribedChannelIds => ids;

  @override
  Future<void> fetchChannels() async {}

  void setSubscription(Set<String> next) {
    names = Set.of(next);
    ids = Set.of(next);
    notifyListeners();
  }
}

class _FakeCatalogService extends AudioCatalogService {
  final List<AudioSeries> series;
  bool? lastForceRefresh;
  int catalogCalls = 0;

  _FakeCatalogService(this.series);

  @override
  Future<AudioCatalog> getCatalog({bool forceRefresh = false}) async {
    lastForceRefresh = forceRefresh;
    catalogCalls++;
    return AudioCatalog(series: series);
  }
}

AudioSeries _series(
  String id,
  String title, {
  String category = 'Verse By Verse',
  String language = 'en',
  String description = '',
  List<String> topics = const [],
  List<String> contentKinds = const [],
}) {
  return AudioSeries(
    id: id,
    title: title,
    description: description,
    coverUrl: null,
    trackCount: 5,
    category: category,
    language: language,
    topics: topics,
    contentKinds: contentKinds,
    tracks: const [],
  );
}

AudioSeries _channelSeries(
  String id,
  String title,
  int trackCount, {
  String category = 'YouTube',
  String language = 'en',
  DateTime? latestPublishedAt,
}) {
  return AudioSeries(
    id: id,
    title: title,
    description: '',
    coverUrl: null,
    trackCount: trackCount,
    category: category,
    language: language,
    channelId: id,
    channelName: title,
    latestPublishedAt: latestPublishedAt,
    tracks: const [],
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('AudioLibraryController Scope, View, and Filter Tests', () {
    test('switches between home scopes and unified library view cleanly',
        () async {
      final sampleSeries = [
        _series('1', 'Romans Exposition',
            category: 'Bible Teaching', contentKinds: ['bibleTeaching']),
        _series('2', 'Sunday Sermons',
            category: 'Sermons', contentKinds: ['sermon']),
        _series('3', 'Worship Hymns',
            category: 'Songs', contentKinds: ['song']),
      ];

      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService(sampleSeries),
        langController: LibraryLanguagesController(),
        autoLoad: false,
      );
      await controller.loadData();

      expect(controller.state.view, AudioHomeView.home);
      expect(controller.state.scope, AudioHomeScope.all);
      expect(controller.state.scopedSeries.length, 3);

      controller.selectScope(AudioHomeScope.sermon);
      expect(controller.state.scopedSeries.map((s) => s.id), ['2']);

      controller.selectScope(AudioHomeScope.bibleTeaching);
      expect(controller.state.scopedSeries.map((s) => s.id), ['1']);

      controller.selectScope(AudioHomeScope.song);
      expect(controller.state.scopedSeries.map((s) => s.id), ['3']);

      controller.selectLibraryView();
      expect(controller.state.view, AudioHomeView.library);

      controller.selectScope(AudioHomeScope.all);
      expect(controller.state.view, AudioHomeView.home);
      expect(controller.state.scopedSeries.length, 3);

      controller.dispose();
    });

    test('applies tap-only filters (topic, language, scriptureBook) and live count',
        () async {
      final sampleSeries = [
        _series('1', 'Romans Exposition',
            category: 'Verse By Verse',
            language: 'en',
            topics: ['Grace', 'Salvation']),
        _series('2', 'Genesis Foundations',
            category: 'Foundations',
            language: 'ta',
            topics: ['Creation']),
      ];

      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService(sampleSeries),
        langController: LibraryLanguagesController(),
        autoLoad: false,
      );
      await controller.loadData();

      expect(
        controller.state
            .countMatchingSeries(const AudioFilterDraft(topics: {'Grace'})),
        1,
      );

      controller.applyFilter(const AudioFilterDraft(
        languages: {'en'},
        topics: {'Grace'},
        scriptureBook: 'Romans',
      ));
      expect(controller.state.hasActiveFilters, isTrue);
      expect(controller.state.activeFilterCount, 3);
      expect(controller.state.scopedSeries.map((s) => s.id), ['1']);

      controller.removeTopicFilter('Grace');
      expect(controller.state.filter.topics, isEmpty);

      controller.clearBookFilter();
      expect(controller.state.filter.scriptureBook, isNull);

      controller.clearFilter();
      expect(controller.state.hasActiveFilters, isFalse);
      expect(controller.state.scopedSeries.length, 2);

      controller.dispose();
    });

    test('forceRefresh propagates to the catalog service', () async {
      final sampleSeries = [
        _series('1', 'Romans Exposition'),
        _series('2', 'Genesis Survey'),
      ];

      final fake = _FakeCatalogService(sampleSeries);
      final controller = AudioLibraryController(
        catalogService: fake,
        langController: LibraryLanguagesController(),
      );

      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(fake.catalogCalls, greaterThanOrEqualTo(1));
      expect(fake.lastForceRefresh, isFalse);

      await controller.loadData(forceRefresh: true);

      expect(fake.lastForceRefresh, isTrue);
      expect(controller.state.allSeries.length, 2);

      controller.dispose();
    });

    test('Following scope and followedChannelSeries react to subscription changes',
        () async {
      final channels = _FakeChannelService(const {});
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService([
          _channelSeries('alpha', 'Alpha Channel', 20),
          _channelSeries('beta', 'Beta Channel', 10),
        ]),
        channelService: channels,
        langController: LibraryLanguagesController(),
      );
      await controller.loadData();

      controller.selectScope(AudioHomeScope.following);
      expect(controller.state.scopedSeries, isEmpty);
      expect(controller.state.followedChannelSeries, isEmpty);

      channels.setSubscription(const {'alpha'});
      expect(controller.state.scopedSeries.map((s) => s.id), ['alpha']);
      expect(controller.state.followedChannelSeries.map((s) => s.id), ['alpha']);

      channels.setSubscription(const {});
      expect(controller.state.scopedSeries, isEmpty);

      controller.dispose();
    });
  });
}
