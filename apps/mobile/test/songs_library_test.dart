import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile/features/songs/adapters/song_catalog_adapter.dart';
import 'package:mobile/features/songs/controllers/songs_library_controller.dart';
import 'package:mobile/features/songs/models/song.dart';
import 'package:mobile/features/songs/services/songs_catalog_service.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';

class _FakeCatalogAdapter implements SongCatalogAdapter {
  final List<Song> songs;
  bool shouldFail = false;

  _FakeCatalogAdapter(this.songs);

  @override
  Future<List<Song>> fetchSongs({bool forceRefresh = false}) async {
    if (shouldFail) throw Exception('network');
    return songs;
  }

  @override
  Future<Song?> fetchSong(String songId, {bool forceRefresh = false}) async {
    for (final s in songs) {
      if (s.id == songId) return s;
    }
    return null;
  }

  @override
  Future<List<Song>> search(String query, {int limit = 50}) async {
    final term = query.trim();
    if (term.isEmpty) return const [];
    return songs.where((s) => s.matchesQuery(term)).take(limit).toList();
  }
}

Song _song({
  required String id,
  required String title,
  String? author,
  String? album,
  String? collection,
  String language = 'en',
  List<String> verses = const ['Line one\nLine two'],
}) {
  return Song(
    id: id,
    title: title,
    author: author,
    album: album,
    collection: collection,
    language: language,
    verses: verses,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Song model', () {
    test('round-trips through JSON', () {
      final song = _song(
        id: 's1',
        title: 'Amazing Grace',
        author: 'John Newton',
        album: 'Hymns',
        collection: 'Classic',
        language: 'en',
        verses: ['Amazing grace\nhow sweet',
                  'That saved a wretch like me'],
      );
      final decoded = Song.fromJson(song.toJson());
      expect(decoded.id, 's1');
      expect(decoded.title, 'Amazing Grace');
      expect(decoded.author, 'John Newton');
      expect(decoded.album, 'Hymns');
      expect(decoded.collection, 'Classic');
      expect(decoded.language, 'en');
      expect(decoded.verses.length, 2);
      expect(decoded.audioUrl, isNull);
    });

    test('fromJson defaults missing fields', () {
      final decoded = Song.fromJson(const {'id': 'x', 'title': 'T'});
      expect(decoded.language, 'en');
      expect(decoded.verses, isEmpty);
      expect(decoded.author, isNull);
    });

    test('empty assigns default language', () {
      const empty = Song.empty();
      expect(empty.id, '');
      expect(empty.language, 'en');
    });

    test('round-trips optional transliteration fields', () {
      final song = _song(
        id: 'ta-1',
        title: 'எனக்காய் ஜீவன் விட்டவரே',
        author: 'சிலுவை',
        language: 'ta',
        verses: const ['தமிழ் வரி ஒன்று', 'தமிழ் வரி இரண்டு'],
      );
      final withTranslit = Song(
        id: song.id,
        title: song.title,
        titleRoman: 'Enakkaai Jeevan Vittavarae',
        author: song.author,
        language: song.language,
        verses: song.verses,
        versesRoman: const ['Tamil line one', 'Tamil line two'],
      );

      final decoded = Song.fromJson(withTranslit.toJson());
      expect(decoded.titleRoman, 'Enakkaai Jeevan Vittavarae');
      expect(decoded.versesRoman, const ['Tamil line one', 'Tamil line two']);
      expect(decoded.hasTransliteration, isTrue);
    });

    test('songs without transliteration report hasTransliteration false', () {
      final plain = _song(id: 's1', title: 'A');
      const withEmptyRoman = Song(
        id: 's2',
        title: 'B',
        language: 'ta',
        verses: ['வரி'],
        versesRoman: [''],
      );
      expect(plain.hasTransliteration, isFalse);
      expect(withEmptyRoman.hasTransliteration, isFalse);
    });

    test('formatShareText includes title, attribution, verses, and link', () {
      final song = _song(
        id: 's1',
        title: 'Amazing Grace',
        author: 'John Newton',
        verses: const [
          'Amazing grace\nhow sweet the sound',
          'Twas grace that taught\nmy heart to fear',
        ],
      );

      final shared = song.formatShareText(
        link: 'https://example.com/song/s1',
        fallbackAttribution: 'ChristianApp',
      );

      expect(
        shared,
        'Amazing Grace — John Newton\n'
        '\n'
        'Amazing grace\nhow sweet the sound\n'
        '\n'
        'Twas grace that taught\nmy heart to fear\n'
        '\n'
        'https://example.com/song/s1',
      );
    });

    test('formatShareText respects romanized flag with per-verse fallback', () {
      const song = Song(
        id: 'ta-1',
        title: 'எனக்காய் ஜீவன்',
        titleRoman: 'Enakkaai Jeevan',
        collection: 'Tamil Hymns',
        language: 'ta',
        verses: ['தமிழ் வரி 1', 'தமிழ் வரி 2'],
        versesRoman: ['Tamil vari 1', ''],
      );

      final shared = song.formatShareText(
        link: 'https://example.com/song/ta-1',
        romanized: true,
        fallbackAttribution: 'ChristianApp',
      );

      expect(
        shared,
        'Enakkaai Jeevan — Tamil Hymns\n'
        '\n'
        'Tamil vari 1\n'
        '\n'
        'தமிழ் வரி 2\n'
        '\n'
        'https://example.com/song/ta-1',
      );
    });

    test('formatShareText handles empty verses and blank metadata', () {
      const song = Song(
        id: 's-empty',
        title: 'Untitled Hymn',
        author: '   ',
        collection: '',
        language: 'en',
        verses: ['  ', ''],
      );

      final shared = song.formatShareText(
        link: 'https://example.com/song/s-empty',
        fallbackAttribution: 'ChristianApp',
      );

      expect(
        shared,
        'Untitled Hymn — ChristianApp\n'
        '\n'
        'https://example.com/song/s-empty',
      );
    });
  });

  group('SongsLibraryController', () {
    test('loads flat catalog without artificial groupings', () async {
      final controller = SongsLibraryController(
        service: SongsCatalogService(
          adapter: _FakeCatalogAdapter([
            _song(id: 'a', title: 'A', author: 'X', collection: 'One'),
            _song(id: 'b', title: 'B', author: 'X', collection: 'One'),
            _song(id: 'c', title: 'C', author: 'Y', collection: 'Two'),
          ]),
        ),
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(controller.state.isLoading, isFalse);
      expect(controller.state.songs.length, 3);
      expect(controller.filteredSongs.length, 3);
      expect(controller.searchResults.map((s) => s.id), ['a', 'b', 'c']);
      controller.dispose();
    });

    test('search query filters results across titles, authors, and lyrics',
        () async {
      final controller = SongsLibraryController(
        service: SongsCatalogService(
          adapter: _FakeCatalogAdapter([
            const Song(
              id: 'a',
              title: 'Amazing Grace',
              author: 'John Newton',
              album: 'Hymns',
              language: 'en',
              verses: ['Amazing grace how sweet the sound'],
            ),
            _song(id: 'b', title: 'Rejoice', author: 'Mary', album: 'Hymns'),
            _song(id: 'c', title: 'Full of Grace', author: 'Amy', album: 'Two'),
            _song(id: 'd', title: 'Walk On', author: 'John', album: 'Two'),
          ]),
        ),
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      await controller.setSearchQuery('grace');
      expect(controller.searchResults.length, 2);
      expect(controller.searchResults.map((s) => s.id).toSet(),
          {'a', 'c'});

      await controller.setSearchQuery('john');
      expect(controller.searchResults.length, 2);
      await controller.setSearchQuery('rejoice');
      expect(controller.searchResults.length, 1);

      await controller.setSearchQuery('   ');
      expect(controller.searchResults.length, 4);
      await controller.setSearchQuery('');
      expect(controller.searchResults.length, 4);
      controller.dispose();
    });

    test('search matches transliterated titles and lyrics', () async {
      final controller = SongsLibraryController(
        service: SongsCatalogService(
          adapter: _FakeCatalogAdapter([
            const Song(
              id: 'ta-1',
              title: 'எனக்காய் ஜீவன் விட்டவரே',
              titleRoman: 'Enakkaai Jeevan Vittavarae',
              language: 'ta',
              verses: ['தமிழ் வரி'],
              versesRoman: ['Tamil line'],
            ),
            _song(id: 'ta-2', title: 'வேறு', language: 'ta'),
          ]),
        ),
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      await controller.setSearchQuery('enakkaai');
      expect(controller.searchResults.length, 1);
      expect(controller.searchResults.first.id, 'ta-1');

      await controller.setSearchQuery('tamil line');
      expect(controller.searchResults.length, 1);
      controller.dispose();
    });

    test('filters songs by the global language selection', () async {
      final lang = LibraryLanguagesController();
      lang.announceLanguages(['en', 'ta']);

      final controller = SongsLibraryController(
        service: SongsCatalogService(
          adapter: _FakeCatalogAdapter([
            _song(id: 'a', title: 'A', language: 'en'),
            _song(id: 'b', title: 'B', language: 'ta'),
            _song(id: 'c', title: 'C', language: 'ta'),
          ]),
        ),
        langController: lang,
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(controller.filteredSongs.length, 3, reason: 'all selected by default');

      await lang.selectLanguages({'ta'});
      // Language change notifies listeners synchronously after selectLanguages.
      expect(controller.filteredSongs.length, 2);
      expect(controller.filteredSongs.every((s) => s.language == 'ta'), isTrue);

      await lang.selectLanguages({'en'});
      expect(controller.filteredSongs.length, 1);
      controller.dispose();
      lang.dispose();
    });

    test('handles a failing load by keeping empty state', () async {
      final adapter = _FakeCatalogAdapter([
        _song(id: 'a', title: 'A'),
      ]);
      adapter.shouldFail = true;
      final controller = SongsLibraryController(
        service: SongsCatalogService(adapter: adapter),
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      expect(controller.state.isLoading, isFalse);
      expect(controller.state.songs, isEmpty);
      controller.dispose();
    });

    test('self-owns a language controller when none is injected and filters',
        () async {
      SharedPreferences.setMockInitialValues({});
      final controller = SongsLibraryController(
        service: SongsCatalogService(
          adapter: _FakeCatalogAdapter([
            _song(id: 'a', title: 'A', language: 'en'),
            _song(id: 'b', title: 'B', language: 'ta'),
          ]),
        ),
      );
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);

      // The self-owned controller announces the songs' languages.
      final available = controller.languageController.state.availableLanguages
          .map((l) => l.toLowerCase())
          .toSet();
      expect(available, containsAll(['all', 'en', 'ta']));

      // Selecting a language on the shared controller filters songs.
      await controller.languageController.selectLanguages({'ta'});
      expect(controller.filteredSongs.length, 1);
      expect(controller.filteredSongs.first.id, 'b');
      controller.dispose();
    });
  });

  group('SongsCatalogService', () {
    test('search delegates to the underlying adapter', () async {
      final service = SongsCatalogService(
        adapter: _FakeCatalogAdapter([
          _song(id: 'a', title: 'Amazing Grace', author: 'John'),
          _song(id: 'b', title: 'Rejoice', author: 'John'),
        ]),
      );

      final results = await service.search('grace');
      expect(results.map((s) => s.id), ['a']);

      final authors = await service.search('John');
      expect(authors.map((s) => s.id).toSet(), {'a', 'b'});

      expect(await service.search('   '), isEmpty);
    });
  });
}
