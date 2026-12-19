import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/services/library_page_languages.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/wftw_index_entry.dart';
import '../services/article_sync_service.dart';
import '../services/article_collections.dart';
import '../services/wftw_index_service.dart';

/// Function signature for offline full-content article search, injectable for
/// unit and widget tests.
typedef OfflineArticleSearchFn = Future<Map<String, Set<String>>> Function(
  String query, {
  Iterable<String>? languages,
  int limit,
});

/// Immutable observable state for [ArticleBrowserController].
class ArticleBrowserState {
  final List<WftwIndexEntry> entries;
  final bool isLoading;
  final String? error;
  final String query;
  final bool isSearching;
  final Map<String, Set<String>>? offlineMatchKeys;

  const ArticleBrowserState({
    this.entries = const [],
    this.isLoading = true,
    this.error,
    this.query = '',
    this.isSearching = false,
    this.offlineMatchKeys,
  });

  ArticleBrowserState copyWith({
    List<WftwIndexEntry>? entries,
    bool? isLoading,
    String? error,
    bool clearError = false,
    String? query,
    bool? isSearching,
    Map<String, Set<String>>? offlineMatchKeys,
    bool clearOfflineMatches = false,
  }) {
    return ArticleBrowserState(
      entries: entries ?? this.entries,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
      query: query ?? this.query,
      isSearching: isSearching ?? this.isSearching,
      offlineMatchKeys: clearOfflineMatches
          ? null
          : (offlineMatchKeys ?? this.offlineMatchKeys),
    );
  }
}

/// Manages article index loading, language filtering, instant + offline FTS5
/// search, and memoized year grouping for [ArticleBrowserScreen].
class ArticleBrowserController extends ChangeNotifier {
  String _collectionFilter = '';
  bool _favouritesOnly = false;
  String get collectionFilter => _collectionFilter;
  bool get favouritesOnly => _favouritesOnly;
  void setCollectionFilter(String filter) {
    _collectionFilter = _collectionFilter == filter ? '' : filter;
    _cachedByYear = null;
    notifyListeners();
  }

  void toggleFavourites() {
    _favouritesOnly = !_favouritesOnly;
    _cachedByYear = null;
    notifyListeners();
  }

  void _onCollectionChanged() {
    _cachedByYear = null;
    if (!_disposed) notifyListeners();
  }

  final WftwIndexLoader? _loader;
  final LibraryLanguagesController _langController;
  late final LibraryPageLanguages pageLanguages;
  final OfflineArticleSearchFn _offlineSearch;

  ArticleBrowserState _state = const ArticleBrowserState();
  ArticleBrowserState get state => _state;

  Timer? _searchDebounceTimer;
  int _searchSeq = 0;
  bool _disposed = false;

  // Year-group memoization cache
  List<WftwIndexEntry>? _lastEntries;
  String? _lastQuery;
  Set<String>? _lastLangs;
  Map<String, Set<String>>? _lastOfflineMatches;
  Map<int, List<WftwIndexEntry>>? _cachedByYear;

  ArticleBrowserController({
    WftwIndexLoader? loader,
    LibraryLanguagesController? langController,
    OfflineArticleSearchFn? offlineSearch,
  })  : _loader = loader,
        _langController = langController ?? LibraryLanguagesController.instance,
        _offlineSearch =
            offlineSearch ?? ArticleSyncService().searchOfflineContent {
    ArticleCollections.instance.addListener(_onCollectionChanged);
    pageLanguages = LibraryPageLanguages(_langController)
      ..addListener(_onLanguagesChanged);
  }

  LibraryLanguagesController get langController => _langController;

  void _onLanguagesChanged() {
    if (_disposed) return;
    notifyListeners();
    if (_state.query.trim().isNotEmpty) {
      _runOfflineSearch(_state.query.trim());
    }
  }

  Future<void> loadEntries({bool forceRefresh = false}) async {
    if (_disposed) return;
    _state = _state.copyWith(isLoading: true, clearError: true);
    notifyListeners();

    try {
      final entries = _loader != null
          ? await _loader()
          : await WftwIndexService().getArticlesIndex(
              forceRefresh: forceRefresh,
            );
      if (_disposed) return;

      if (forceRefresh && entries.isEmpty && _state.entries.isNotEmpty) {
        _state = _state.copyWith(isLoading: false);
        notifyListeners();
        return;
      }

      final languages = <String>{};
      for (final e in entries) {
        if (e.lang.isNotEmpty) languages.add(e.lang);
      }
      pageLanguages.setCatalogue(languages);
      _langController.announceLanguages(languages);

      _state = _state.copyWith(
        entries: entries,
        isLoading: false,
        clearError: true,
      );
      notifyListeners();
    } catch (e) {
      if (_disposed) return;
      if (_state.entries.isNotEmpty) {
        // Non-destructive refresh: keep last-known entries on transient error.
        _state = _state.copyWith(isLoading: false);
      } else {
        _state = _state.copyWith(isLoading: false, error: e.toString());
      }
      notifyListeners();
    }
  }

  void setSearchQuery(String value, {bool immediate = false}) {
    if (_disposed) return;
    _searchDebounceTimer?.cancel();
    final trimmed = value.trim();
    if (trimmed.isEmpty) {
      _searchSeq++;
      _state = _state.copyWith(
        query: '',
        isSearching: false,
        clearOfflineMatches: true,
      );
      notifyListeners();
      return;
    }

    if (immediate) {
      _applyQuery(value);
    } else {
      _searchDebounceTimer = Timer(const Duration(milliseconds: 220), () {
        if (!_disposed) _applyQuery(value);
      });
    }
  }

  void _applyQuery(String value) {
    final trimmed = value.trim();
    if (_state.query == value && _state.offlineMatchKeys != null) return;
    _state = _state.copyWith(
      query: value,
      isSearching: trimmed.isNotEmpty,
      clearOfflineMatches: trimmed.isEmpty,
    );
    notifyListeners();
    if (trimmed.isNotEmpty) {
      _runOfflineSearch(trimmed);
    }
  }

  Future<void> _runOfflineSearch(String trimmedQuery) async {
    final seq = ++_searchSeq;
    final langState = pageLanguages.effective;
    final langs = langState.isAllLanguages
        ? null
        : langState.selectedLanguages.map((l) => l.toLowerCase());

    try {
      final hits = await _offlineSearch(
        trimmedQuery,
        languages: langs,
        limit: 100,
      );
      if (_disposed || seq != _searchSeq) return;
      _state = _state.copyWith(
        isSearching: false,
        offlineMatchKeys: hits,
      );
      notifyListeners();
    } catch (_) {
      if (_disposed || seq != _searchSeq) return;
      _state = _state.copyWith(isSearching: false);
      notifyListeners();
    }
  }

  List<WftwIndexEntry> get langFiltered {
    final langState = pageLanguages.effective;
    if (langState.isAllLanguages) return _state.entries;
    return _state.entries.where((e) => langState.includes(e.lang)).toList();
  }

  List<WftwIndexEntry> get filteredEntries {
    final c = ArticleCollections.instance;
    final entries = _collectionFilter.isNotEmpty || _favouritesOnly
        ? _state.entries
        : langFiltered;
    final base = entries.where((e) {
      final s = c.state(c.key(e.lang, e.id));
      final p = ((s['progress'] as Map?)?['percent'] as num?) ?? 0;
      if (_favouritesOnly && s['favourite'] != true) return false;
      return switch (_collectionFilter) {
        'Read later' => s['later'] == true,
        'In progress' => s['progress'] != null && p < 100,
        'Completed' => s['completed'] == true,
        _ => true,
      };
    }).toList();
    final q = _state.query.trim().toLowerCase();
    if (q.isEmpty) return base;

    final hits = _state.offlineMatchKeys;
    return base.where((e) {
      if (e.title.toLowerCase().contains(q)) return true;
      if (hits != null && hits.isNotEmpty) {
        final code = LanguageMeta.canonicalCode(e.lang).toLowerCase();
        if (hits[code]?.contains(e.id) ?? false) return true;
      }
      return false;
    }).toList();
  }

  bool isOfflineBodyMatch(WftwIndexEntry entry) {
    final q = _state.query.trim().toLowerCase();
    if (q.isEmpty) return false;
    if (entry.title.toLowerCase().contains(q)) return false;
    final hits = _state.offlineMatchKeys;
    if (hits == null) return false;
    final code = LanguageMeta.canonicalCode(entry.lang).toLowerCase();
    return hits[code]?.contains(entry.id) ?? false;
  }

  Map<String, int> get languageCounts {
    final counts = <String, int>{'All': _state.entries.length};
    for (final e in _state.entries) {
      final code = LanguageMeta.canonicalCode(e.lang);
      if (code.isEmpty || code == 'all') continue;
      counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  }

  String get countLabel {
    final langState = pageLanguages.effective;
    final count = langFiltered.length;
    if (langState.isAllLanguages) return '$count articles • All';
    if (langState.selectedLanguages.length == 1) {
      return '$count articles • ${LanguageMeta.fromCode(langState.selectedLanguages.first).englishName}';
    }
    return '$count articles • ${langState.selectedLanguages.length} languages';
  }

  Map<int, List<WftwIndexEntry>> get byYear {
    final langs = pageLanguages.effective.selectedLanguages;
    if (_cachedByYear != null &&
        _lastEntries == _state.entries &&
        _lastQuery == _state.query &&
        _lastOfflineMatches == _state.offlineMatchKeys &&
        setEquals(_lastLangs, langs)) {
      return _cachedByYear!;
    }
    _lastEntries = _state.entries;
    _lastQuery = _state.query;
    _lastOfflineMatches = _state.offlineMatchKeys;
    _lastLangs = Set.of(langs);
    _cachedByYear = groupByYear(filteredEntries);
    return _cachedByYear!;
  }

  @override
  void dispose() {
    _disposed = true;
    ArticleCollections.instance.removeListener(_onCollectionChanged);
    _searchDebounceTimer?.cancel();
    pageLanguages.dispose();
    super.dispose();
  }
}
