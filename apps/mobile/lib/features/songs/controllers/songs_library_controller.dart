import 'package:flutter/foundation.dart';

import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/services/library_page_languages.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/song.dart';
import '../services/songs_catalog_service.dart';

/// Immutable snapshot of the Songbook browse state.
@immutable
class SongsViewState {
  final bool isLoading;
  final bool isSearching;
  final List<Song> songs;
  final List<Song>? searchHits;

  /// Trimmed search text. Empty means no search filter is active.
  final String query;

  const SongsViewState({
    this.isLoading = true,
    this.isSearching = false,
    this.songs = const [],
    this.searchHits,
    this.query = '',
  });

  SongsViewState copyWith({
    bool? isLoading,
    bool? isSearching,
    List<Song>? songs,
    List<Song>? searchHits,
    bool clearSearchHits = false,
    String? query,
  }) {
    return SongsViewState(
      isLoading: isLoading ?? this.isLoading,
      isSearching: isSearching ?? this.isSearching,
      songs: songs ?? this.songs,
      searchHits: clearSearchHits ? null : (searchHits ?? this.searchHits),
      query: query ?? this.query,
    );
  }
}

/// Owns the Songbook browse lifecycle: loading the catalog, filtering by the
/// global language, and delegating search (titles, authors, collections, and
/// lyrics) to [SongsCatalogService.search].
class SongsLibraryController extends ChangeNotifier {
  final SongsCatalogService _service;
  final LibraryLanguagesController _langController;
  late final LibraryPageLanguages pageLanguages;

  SongsViewState _state = const SongsViewState();
  SongsViewState get state => _state;

  int _searchSeq = 0;

  /// The shared language controller backing the browse filter.
  LibraryLanguagesController get languageController => _langController;

  SongsLibraryController({
    SongsCatalogService? service,
    LibraryLanguagesController? langController,
  })  : _service = service ?? SongsCatalogService(),
        _langController = langController ?? LibraryLanguagesController.instance {
    pageLanguages = LibraryPageLanguages(_langController)
      ..addListener(_onLanguageChanged);
    load();
  }

  void _onLanguageChanged() {
    notifyListeners();
  }

  @override
  void dispose() {
    pageLanguages.dispose();
    super.dispose();
  }

  Future<void> load({bool forceRefresh = false}) async {
    _state = _state.copyWith(isLoading: true);
    notifyListeners();
    try {
      final songs = await _service.getSongs(forceRefresh: forceRefresh);
      if (!forceRefresh && songs.isEmpty && _state.songs.isNotEmpty) {
        _state = _state.copyWith(isLoading: false);
        notifyListeners();
        return;
      }
      _state = _state.copyWith(isLoading: false, songs: songs);
      _announceLanguages(songs);
    } catch (e) {
      debugPrint('Songs catalog load failed: $e');
      _state = _state.copyWith(isLoading: false);
    }
    notifyListeners();
  }

  Future<void> setSearchQuery(String query) async {
    final q = query.trim();
    if (_state.query == q) return;
    final seq = ++_searchSeq;

    if (q.isEmpty) {
      _state = _state.copyWith(
        query: '',
        isSearching: false,
        clearSearchHits: true,
      );
      notifyListeners();
      return;
    }

    // Immediate metadata filter while async FTS5/full-lyric search resolves.
    final instant = filteredSongs
        .where((s) => s.matchesQuery(q))
        .toList(growable: false);
    _state = _state.copyWith(
      query: q,
      isSearching: true,
      searchHits: instant,
    );
    notifyListeners();

    try {
      final hits = await _service.search(q, limit: 100);
      if (seq != _searchSeq) return;
      _state = _state.copyWith(
        isSearching: false,
        searchHits: hits,
      );
      notifyListeners();
    } catch (_) {
      if (seq != _searchSeq) return;
      _state = _state.copyWith(isSearching: false);
      notifyListeners();
    }
  }

  void _announceLanguages(List<Song> songs) {
    final codes = <String>{};
    for (final s in songs) {
      if (s.language.isNotEmpty) codes.add(s.language);
    }
    pageLanguages.setCatalogue(codes);
    _langController.announceLanguages(codes);
  }

  /// Per-language song counts across the whole loaded catalog (plus `All`).
  Map<String, int> get languageCounts {
    final counts = <String, int>{'All': 0};
    for (final s in _state.songs) {
      final code = LanguageMeta.canonicalCode(s.language);
      if (code.isEmpty || code == 'all') continue;
      counts['All'] = (counts['All'] ?? 0) + 1;
      counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  }

  /// Songs filtered by the global language selection.
  List<Song> get filteredSongs {
    final langState = pageLanguages.effective;
    if (langState.isAllLanguages) return _state.songs;
    return _state.songs.where((s) => langState.includes(s.language)).toList();
  }

  /// Language-filtered songs further narrowed by the active search query.
  List<Song> get searchResults {
    final query = _state.query;
    if (query.isEmpty) return filteredSongs;
    final hits = _state.searchHits;
    if (hits == null) {
      return filteredSongs.where((s) => s.matchesQuery(query)).toList();
    }
    final langState = pageLanguages.effective;
    if (langState.isAllLanguages) return hits;
    return hits.where((s) => langState.includes(s.language)).toList();
  }
}
