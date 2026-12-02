import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/audio/controllers/audio_library_controller.dart';
import 'package:mobile/features/audio/models/audio_catalog_models.dart';
import 'package:mobile/features/audio/models/audio_series.dart';
import 'package:mobile/features/audio/services/audio_catalog_service.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';

class _FakeCatalogService extends AudioCatalogService {
  final List<AudioSeries> series;
  _FakeCatalogService(this.series);

  @override
  Future<AudioCatalog> getCatalog({bool forceRefresh = false}) async =>
      AudioCatalog(series: series);
}

AudioSeries _series(String id, String language, {String category = 'Sermons'}) {
  return AudioSeries(
    id: id,
    title: 'Series $id',
    description: '',
    coverUrl: null,
    trackCount: 1,
    category: category,
    language: language,
    tracks: const [],
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('AudioLibraryController language filtering', () {
    setUp(() {
      SharedPreferences.setMockInitialValues({});
    });

    test('exposes available languages and filters scopedSeries by language draft',
        () async {
      final lang = LibraryLanguagesController();
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService([
          _series('en1', 'en'),
          _series('ta1', 'ta'),
        ]),
        langController: lang,
        autoLoad: false,
      );
      await controller.loadData();

      expect(controller.state.availableLanguages, containsAll(['en', 'ta']));
      expect(controller.state.hasActiveFilters, isFalse);
      expect(controller.state.scopedSeries.length, 2);

      controller.applyFilter(const AudioFilterDraft(languages: {'ta'}));
      expect(controller.state.hasActiveFilters, isTrue);
      expect(controller.state.filter.languages, {'ta'});
      expect(controller.state.scopedSeries.map((s) => s.id), ['ta1']);

      controller.dispose();
      lang.dispose();
    });

    test('clearFilter and removeLanguageFilter reset language filter state',
        () async {
      final lang = LibraryLanguagesController();
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService([
          _series('en1', 'en'),
          _series('ta1', 'ta'),
        ]),
        langController: lang,
        autoLoad: false,
      );
      await controller.loadData();

      controller.applyFilter(const AudioFilterDraft(languages: {'en', 'ta'}));
      expect(controller.state.filter.languages, {'en', 'ta'});

      controller.removeLanguageFilter('en');
      expect(controller.state.filter.languages, {'ta'});
      expect(controller.state.scopedSeries.map((s) => s.id), ['ta1']);

      controller.clearFilter();
      expect(controller.state.hasActiveFilters, isFalse);
      expect(controller.state.scopedSeries.length, 2);

      controller.dispose();
      lang.dispose();
    });

    test('matches canonical codes against full language names in series metadata',
        () async {
      final lang = LibraryLanguagesController();
      final controller = AudioLibraryController(
        catalogService: _FakeCatalogService([
          _series('en1', 'English'),
          _series('ta1', 'Tamil'),
          _series('fr1', 'Français'),
        ]),
        langController: lang,
        autoLoad: false,
      );
      await controller.loadData();

      // Canonical code 'ta' matches series tagged 'Tamil'.
      controller.applyFilter(const AudioFilterDraft(languages: {'ta'}));
      expect(controller.state.scopedSeries.map((s) => s.id), ['ta1']);

      // Full name 'tamil' also matches canonicalized series language.
      controller.applyFilter(const AudioFilterDraft(languages: {'tamil'}));
      expect(controller.state.scopedSeries.map((s) => s.id), ['ta1']);

      controller.dispose();
      lang.dispose();
    });
  });
}
