import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/api/release_revision.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/language_meta.dart';
import '../../channels/channel_service.dart';
import '../adapters/seed_audio_catalog.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_local_library.dart';
import '../services/audio_storage_service.dart';
import '../services/audio_subscription_filter.dart';
import '../services/audio_sync_manager.dart';
import 'audio_player_controller.dart';

enum AudioFormat { youtube, archive, songs }

enum AudioViewMode {
  featured,
  byCategory,
  bySpeaker,
  alphabetical,
}

/// Sort options for the YouTube channel grid in the Audio tab.
enum AudioChannelSort {
  /// Channels with the most tracks first.
  mostTracks,

  /// Alphabetical by channel name (A–Z).
  name,

  /// Channels with the most recently published track first.
  newest,
}

/// Immutable snapshot of the Audio Library browse state.
///
/// Follows the repository standard: views read this single derived value
/// object and never reach into services directly.
@immutable
class AudioLibraryViewState {
  final bool isLoading;
  final List<AudioSeries> seriesList;

  final AudioTrack? lastPlayedTrack;
  final int lastPlayedSeconds;

  final AudioFormat selectedFormat;
  final String selectedCategory;
  final Set<String> selectedLanguages;
  final List<String> availableLanguages;
  final Map<String, int> languageTrackCounts;

  final String searchQuery;
  final AudioViewMode viewMode;
  final AudioChannelSort channelSort;
  final List<AudioSeries>? asyncSearchResults;

  /// Channel subscriptions the user has, keyed by YouTube channel id. The
  /// YouTube tab restricts the channel grid to subscribed channels — empty
  /// means the tab shows its "subscribe" call to action instead.
  final Set<String> subscribedChannelIds;

  /// Channel display names for the legacy (pre-relational) name-based bridge.
  final Set<String> subscribedChannelNames;

  /// Locally downloaded series IDs (`AudioLocalLibrary.downloadedSeriesIds`).
  final Set<String> downloadedSeriesIds;

  /// Series IDs with saved playback progress (`AudioStorageService`).
  final Set<String> inProgressSeriesIds;

  const AudioLibraryViewState({
    this.isLoading = true,
    this.seriesList = const [],
    this.asyncSearchResults,
    this.lastPlayedTrack,
    this.lastPlayedSeconds = 0,
    this.selectedFormat = AudioFormat.youtube,
    this.selectedCategory = 'All',
    this.selectedLanguages = const {'All'},
    this.availableLanguages = const ['All'],
    this.languageTrackCounts = const {},
    this.searchQuery = '',
    this.viewMode = AudioViewMode.featured,
    this.channelSort = AudioChannelSort.mostTracks,
    this.subscribedChannelIds = const {},
    this.subscribedChannelNames = const {},
    this.downloadedSeriesIds = const {},
    this.inProgressSeriesIds = const {},
  });

  bool get isAllLanguagesSelected =>
      selectedLanguages.isEmpty ||
      selectedLanguages.any((l) => l.toLowerCase() == 'all');

  bool get isSearching => searchQuery.trim().isNotEmpty;

  bool get hasChannelSubscriptions =>
      subscribedChannelIds.isNotEmpty || subscribedChannelNames.isNotEmpty;

  /// Whether the YouTube tab should render its "subscribe" call to action:
  /// there is nothing to show because the user has no channel subscriptions.
  bool get shouldShowSubscribedCta =>
      selectedFormat == AudioFormat.youtube &&
      !hasChannelSubscriptions &&
      filteredSeries.isEmpty;

  AudioLibraryViewState copyWith({
    bool? isLoading,
    List<AudioSeries>? seriesList,
    List<AudioSeries>? asyncSearchResults,
    bool clearAsyncSearchResults = false,
    AudioTrack? lastPlayedTrack,
    bool clearLastPlayed = false,
    int? lastPlayedSeconds,
    AudioFormat? selectedFormat,
    String? selectedCategory,
    Set<String>? selectedLanguages,
    List<String>? availableLanguages,
    Map<String, int>? languageTrackCounts,
    String? searchQuery,
    AudioViewMode? viewMode,
    AudioChannelSort? channelSort,
    Set<String>? subscribedChannelIds,
    Set<String>? subscribedChannelNames,
    Set<String>? downloadedSeriesIds,
    Set<String>? inProgressSeriesIds,
  }) {
    return AudioLibraryViewState(
      isLoading: isLoading ?? this.isLoading,
      seriesList: seriesList ?? this.seriesList,
      asyncSearchResults: clearAsyncSearchResults ? null : (asyncSearchResults ?? this.asyncSearchResults),
      lastPlayedTrack:
          clearLastPlayed ? null : (lastPlayedTrack ?? this.lastPlayedTrack),
      lastPlayedSeconds: lastPlayedSeconds ?? this.lastPlayedSeconds,
      selectedFormat: selectedFormat ?? this.selectedFormat,
      selectedCategory: selectedCategory ?? this.selectedCategory,
      selectedLanguages: selectedLanguages ?? this.selectedLanguages,
      availableLanguages: availableLanguages ?? this.availableLanguages,
      languageTrackCounts: languageTrackCounts ?? this.languageTrackCounts,
      searchQuery: searchQuery ?? this.searchQuery,
      viewMode: viewMode ?? this.viewMode,
      channelSort: channelSort ?? this.channelSort,
      subscribedChannelIds: {...(subscribedChannelIds ?? this.subscribedChannelIds)},
      subscribedChannelNames: {...(subscribedChannelNames ?? this.subscribedChannelNames)},
      downloadedSeriesIds: {...(downloadedSeriesIds ?? this.downloadedSeriesIds)},
      inProgressSeriesIds: {...(inProgressSeriesIds ?? this.inProgressSeriesIds)},
    );
  }

  bool _matchesLanguage(AudioSeries s) {
    if (isAllLanguagesSelected) return true;
    if (s.language.trim().isEmpty && s.isCuratedSeries) return true;
    final code = LanguageMeta.canonicalCode(s.language);
    return code.isNotEmpty &&
        selectedLanguages.any((l) => l.toLowerCase() == code);
  }

  /// Series matching the active format without applying search queries; used by
  /// [AudioSearchDelegate] so unsubscribed YouTube channels never leak.
  List<AudioSeries> get eligibleSearchSeries {
    return seriesList.where((s) {
      final isYouTube = s.category.toLowerCase() == 'youtube';
      if (isYouTube &&
          !isSubscribedAudioSeries(
            subscribedChannelIds: subscribedChannelIds,
            subscribedChannelNames: subscribedChannelNames,
            series: s,
          )) {
        return false;
      }
      return _matchesLanguage(s);
    }).toList(growable: false);
  }

  /// Pure section-scoped selector supporting independent `/audio/youtube`,
  /// `/audio/archive`, and `/audio/songs` subpages without mutating a shared
  /// [selectedFormat].
  List<AudioSeries> seriesForSection(
    AudioFormat format, {
    String category = 'All',
    String status = 'all',
    AudioChannelSort sort = AudioChannelSort.mostTracks,
    bool curatedOnly = false,
  }) {
    final activeInProgress = <String>{
      ...inProgressSeriesIds,
      if (lastPlayedTrack != null && lastPlayedTrack!.seriesId.isNotEmpty)
        lastPlayedTrack!.seriesId,
    };

    final filtered = seriesList.where((s) {
      final isSong = s.category.toLowerCase() == 'songs';
      final isYouTube = s.category.toLowerCase() == 'youtube';

      if (format == AudioFormat.songs && !isSong) return false;
      if (format == AudioFormat.youtube && !isYouTube) return false;
      if (format == AudioFormat.archive && (isSong || isYouTube)) return false;

      if (curatedOnly &&
          !(s.isCuratedSeries &&
              (s.channelId == null || s.channelId!.isEmpty))) {
        return false;
      }

      if (format == AudioFormat.youtube &&
          !isSubscribedAudioSeries(
            subscribedChannelIds: subscribedChannelIds,
            subscribedChannelNames: subscribedChannelNames,
            series: s,
          )) {
        return false;
      }

      if (format == AudioFormat.archive &&
          category != 'All' &&
          s.category != category) {
        return false;
      }

      if (!_matchesLanguage(s)) return false;

      switch (status) {
        case 'downloaded':
          return downloadedSeriesIds.contains(s.id);
        case 'in_progress':
          return activeInProgress.contains(s.id);
        default:
          return true;
      }
    }).toList();

    if (format == AudioFormat.youtube) {
      switch (sort) {
        case AudioChannelSort.name:
          filtered.sort(
            (a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()),
          );
          break;
        case AudioChannelSort.newest:
          filtered.sort((a, b) {
            final at = a.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
            final bt = b.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
            final recency = bt.compareTo(at);
            return recency != 0
                ? recency
                : a.title.toLowerCase().compareTo(b.title.toLowerCase());
          });
          break;
        case AudioChannelSort.mostTracks:
          filtered.sort((a, b) => b.trackCount.compareTo(a.trackCount));
          break;
      }
    }

    return filtered;
  }

  /// Active format/category/language predicate shared by the browse list and
  /// the deep async search results so both surfaces honor the same filters.
  bool _matchesActiveFilters(AudioSeries s) {
    final isSong = s.category.toLowerCase() == 'songs';
    final isYouTube = s.category.toLowerCase() == 'youtube';

    if (selectedFormat == AudioFormat.songs && !isSong) return false;
    if (selectedFormat == AudioFormat.youtube && !isYouTube) return false;
    if (selectedFormat == AudioFormat.archive && (isSong || isYouTube)) return false;

    if (selectedFormat == AudioFormat.youtube &&
        !isSubscribedAudioSeries(
          subscribedChannelIds: subscribedChannelIds,
          subscribedChannelNames: subscribedChannelNames,
          series: s,
        )) {
      return false;
    }

    final matchesCategory =
        selectedCategory == 'All' || s.category == selectedCategory;
    if (selectedFormat == AudioFormat.archive && !matchesCategory) return false;

    if (!_matchesLanguage(s)) return false;
    return true;
  }

  /// Series matching the active category and language filters.
  List<AudioSeries> get filteredSeries {
    return seriesList.where(_matchesActiveFilters).toList();
  }

  /// The YouTube channel grid, ordered by the active [channelSort].
  List<AudioSeries> get channelSortedSeries {
    final list = filteredSeries;
    switch (channelSort) {
      case AudioChannelSort.name:
        final sorted = List<AudioSeries>.from(list)
          ..sort((a, b) =>
              a.title.toLowerCase().compareTo(b.title.toLowerCase()));
        return sorted;
      case AudioChannelSort.newest:
        final sorted = List<AudioSeries>.from(list)
          ..sort((a, b) {
            final at = a.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
            final bt = b.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
            final recency = bt.compareTo(at);
            if (recency != 0) return recency;
            return a.title.toLowerCase().compareTo(b.title.toLowerCase());
          });
        return sorted;
      case AudioChannelSort.mostTracks:
        return List<AudioSeries>.from(list)
          ..sort((a, b) => b.trackCount.compareTo(a.trackCount));
    }
  }

  /// Instant search results matching the active query against titles,
  /// speakers, categories, and descriptions. Uses deep async results if available.
  List<AudioSeries> get searchResults {
    final clean = searchQuery.trim().toLowerCase();
    if (clean.isEmpty) return filteredSeries;

    if (asyncSearchResults != null) {
      return asyncSearchResults!.where(_matchesActiveFilters).toList();
    }

    return filteredSeries.where((s) {
      return s.title.toLowerCase().contains(clean) ||
          s.speaker.toLowerCase().contains(clean) ||
          s.category.toLowerCase().contains(clean) ||
          s.description.toLowerCase().contains(clean);
    }).toList();
  }

  /// Groups matching series by Category.
  Map<String, List<AudioSeries>> get seriesByCategory {
    final map = <String, List<AudioSeries>>{};
    for (final s in filteredSeries) {
      final cat = s.category.isNotEmpty ? s.category : 'Archive';
      map.putIfAbsent(cat, () => []).add(s);
    }
    return map;
  }

  /// Groups matching series by Speaker / Author.
  Map<String, List<AudioSeries>> get seriesBySpeaker {
    final map = <String, List<AudioSeries>>{};
    for (final s in filteredSeries) {
      final speaker = s.speaker.isNotEmpty ? s.speaker : 'Unknown Speaker';
      map.putIfAbsent(speaker, () => []).add(s);
    }
    return map;
  }

  /// Groups matching series alphabetically by first letter (A-Z, #).
  Map<String, List<AudioSeries>> get seriesAlphabetical {
    final sorted = List<AudioSeries>.from(filteredSeries)
      ..sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));

    final map = <String, List<AudioSeries>>{};
    for (final s in sorted) {
      final firstChar = s.title.trim().isNotEmpty
          ? s.title.trim()[0].toUpperCase()
          : '#';
      final groupKey = RegExp(r'[A-Z]').hasMatch(firstChar) ? firstChar : '#';
      map.putIfAbsent(groupKey, () => []).add(s);
    }
    return map;
  }
}

/// Owns the Audio Library browse lifecycle: catalog loading, continue-listening
/// state, and category/language filtering. The screen is a thin assembler that
/// only listens to [state].
class AudioLibraryController extends ChangeNotifier {
  static const String _catalogCacheKey = 'ct_cached_audio_catalog';

  static const categories = [
    'All',
    'Bible Survey',
    'Foundations',
    'Discipleship',
    'Christian Living',
    'Daily Devotions',
    'Verse By Verse',
    'Family & Home',
    'The Church',
    'Conferences',
    'Archive',
  ];

  final AudioCatalogService _catalogService;
  final AudioStorageService _storageService;
  final AudioLocalLibrary _localLibrary;

  /// Shared source of truth for the language filter. The whole library (books,
  /// songs, articles, audio) filters by this one selection.
  final LibraryLanguagesController _langController;
  late final bool _ownsLangController;
  final bool _isSharedSingleton;

  /// Source of the user's channel subscriptions, bridged by name to audio
  /// YouTube series.
  final ChannelService _channelService;

  static AudioLibraryController? _shared;

  /// Shared UI instance wiring the Hub and section subpages to
  /// [LibraryLanguagesController.instance] without disposing on navigation.
  static AudioLibraryController get shared =>
      _shared ??= AudioLibraryController._createShared();

  /// Resets the shared Hub instance cleanly between unit/widget tests.
  @visibleForTesting
  static void resetSharedForTesting() {
    _shared?._forceDispose();
    _shared = null;
  }

  AudioLibraryViewState _state = const AudioLibraryViewState();
  AudioLibraryViewState get state => _state;

  LibraryLanguagesController get languageController => _langController;

  bool _disposed = false;
  int _loadEpoch = 0;

  AudioLibraryController({
    AudioCatalogService? catalogService,
    AudioStorageService? storageService,
    AudioLocalLibrary? localLibrary,
    LibraryLanguagesController? langController,
    ChannelService? channelService,
  })  : _catalogService = catalogService ?? AudioCatalogService(),
        _storageService = storageService ?? AudioStorageService(),
        _localLibrary = localLibrary ?? AudioLocalLibrary(),
        _langController = langController ?? LibraryLanguagesController(),
        _ownsLangController = langController == null,
        _isSharedSingleton = false,
        _channelService = channelService ?? ChannelService() {
    _init();
  }

  AudioLibraryController._createShared()
      : _catalogService = AudioCatalogService(),
        _storageService = AudioStorageService(),
        _localLibrary = AudioLocalLibrary(),
        _langController = LibraryLanguagesController.instance,
        _ownsLangController = false,
        _isSharedSingleton = true,
        _channelService = ChannelService() {
    _init();
  }

  void _init() {
    _state = AudioLibraryViewState(
      subscribedChannelIds: _channelService.subscribedChannelIds,
      subscribedChannelNames: _channelService.subscribedChannelNames,
    );
    _langController.addListener(_onLangChanged);
    _channelService.addListener(_onChannelSubscriptionsChanged);
    loadData();
    AudioPlayerController.instance.addListener(_onPlayerStateChanged);
  }

  void _onChannelSubscriptionsChanged() {
    if (_disposed) return;
    final ids = _channelService.subscribedChannelIds;
    final names = _channelService.subscribedChannelNames;
    if (setEquals(ids, _state.subscribedChannelIds) &&
        setEquals(names, _state.subscribedChannelNames)) {
      return;
    }
    _state = _state.copyWith(
      subscribedChannelIds: ids,
      subscribedChannelNames: names,
    );
    notifyListeners();
  }

  void _onLangChanged() {
    if (_disposed) return;
    _state = _state.copyWith(
      selectedLanguages: _langController.state.selectedLanguages,
    );
    notifyListeners();
  }

  void _onPlayerStateChanged() {
    if (_disposed) return;
    final player = AudioPlayerController.instance.state;
    if (player.currentTrack != null) {
      if (_state.lastPlayedTrack?.id != player.currentTrack!.id ||
          (_state.lastPlayedSeconds - player.position.inSeconds).abs() > 2) {
        _state = _state.copyWith(
          lastPlayedTrack: player.currentTrack,
          lastPlayedSeconds: player.position.inSeconds,
        );
        notifyListeners();
      }
    }
  }

  Future<List<AudioSeries>> _loadCachedCatalog() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final cachedJson = prefs.getString(_catalogCacheKey);
      if (cachedJson == null || cachedJson.isEmpty) return const [];
      final List<dynamic> list = jsonDecode(cachedJson);
      return list
          .whereType<Map<String, dynamic>>()
          .map((e) => AudioSeries.fromJson(e))
          .toList();
    } catch (_) {
      // Corrupt/old cache is non-fatal; fall through to SQLite / network.
      return const [];
    }
  }

  Future<void> _saveCachedCatalog(List<AudioSeries> catalog) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final encoded = jsonEncode(
        catalog.map((s) => s.copyWith(tracks: const []).toJson()).toList(),
      );
      await prefs.setString(_catalogCacheKey, encoded);
    } catch (_) {}
  }

  Future<void> loadData({bool forceRefresh = false}) async {
    final epoch = ++_loadEpoch;
    // Check cloud for playback updates across devices in background
    AudioPlayerController.instance.syncWithCloud();

    if (forceRefresh) {
      await ReleaseRevision.load();
      _catalogService.invalidateCaches();
    }

    if (_disposed || epoch != _loadEpoch) return;

    // Stale-while-revalidate instant paint: prefer SharedPreferences (works on
    // mobile + web), falling back to the local SQLite mirror if ready.
    if (!forceRefresh && _state.seriesList.isEmpty) {
      final prefsCached = await _loadCachedCatalog();
      if (_disposed || epoch != _loadEpoch) return;
      if (prefsCached.isNotEmpty) {
        await _applyCatalog(prefsCached, isLoading: true);
      } else {
        try {
          if (await _catalogService.localAdapter.isReady) {
            final sqliteCached =
                await _catalogService.localAdapter.fetchCatalog();
            if (sqliteCached.isNotEmpty && !_disposed && epoch == _loadEpoch) {
              await _applyCatalog(sqliteCached, isLoading: true);
              _saveCachedCatalog(sqliteCached);
            }
          }
        } catch (_) {}
      }
    }

    if (_disposed || epoch != _loadEpoch) return;

    try {
      final catalog =
          await _catalogService.getCatalog(forceRefresh: forceRefresh);
      if (_disposed || epoch != _loadEpoch) return;
      final isSeed = identical(catalog, SeedAudioCatalog.catalog);
      if (isSeed && _state.seriesList.isNotEmpty) {
        if (_state.isLoading) {
          _state = _state.copyWith(isLoading: false);
          notifyListeners();
        }
      } else {
        await _applyCatalog(
          catalog,
          skipLastTrackLookup: !forceRefresh,
          isLoading: false,
        );
        if (!isSeed && catalog.isNotEmpty) {
          _saveCachedCatalog(catalog);
        }
      }
    } catch (e) {
      debugPrint('AudioLibraryController loadData error: $e');
      if (!_disposed && epoch == _loadEpoch && _state.isLoading) {
        _state = _state.copyWith(isLoading: false);
        notifyListeners();
      }
    }

    if (_disposed || epoch != _loadEpoch) return;

    // Run full SQLite tracklist sync in the background after the fast catalog
    // request settles so it never competes on cold start or blocks refresh.
    final syncManager = AudioSyncManager(_catalogService.localAdapter);
    syncManager.syncCatalog(fullRefresh: forceRefresh).then((_) async {
      if (_disposed || epoch != _loadEpoch) return;
      if (identical(_state.seriesList, SeedAudioCatalog.catalog) ||
          _state.seriesList.isEmpty) {
        try {
          if (await _catalogService.localAdapter.isReady) {
            final synced = await _catalogService.localAdapter.fetchCatalog();
            if (synced.isNotEmpty && !_disposed && epoch == _loadEpoch) {
              await _applyCatalog(synced, isLoading: false);
              _saveCachedCatalog(synced);
            }
          }
        } catch (_) {}
      }
    }).catchError((e) {
      debugPrint('Background sync failed: $e');
    });
  }

  Future<void> _applyCatalog(
    List<AudioSeries> catalog, {
    bool skipLastTrackLookup = false,
    bool isLoading = false,
  }) async {
    AudioTrack? lastTrack = _state.lastPlayedTrack;
    int lastSec = _state.lastPlayedSeconds;
    if (!skipLastTrackLookup || lastTrack == null) {
      lastTrack = await _storageService.getLastTrack();
      lastSec = 0;
      if (lastTrack != null) {
        lastSec = await _storageService.getPosition(lastTrack.id);
      }
    }

    final counts = <String, int>{'All': 0};
    final Set<String> uniqueLangs = {};

    for (final s in catalog) {
      final lang = LanguageMeta.canonicalCode(s.language);
      if (lang.isEmpty || lang == 'all') continue;
      uniqueLangs.add(lang);
      counts['All'] = (counts['All'] ?? 0) + s.trackCount;
      counts[lang] = (counts[lang] ?? 0) + s.trackCount;
    }

    final sortedLangs = uniqueLangs.toList()
      ..sort((a, b) => (counts[b] ?? 0).compareTo(counts[a] ?? 0));

    // Register this content type's languages with the shared controller.
    _langController.announceLanguages(uniqueLangs);

    Set<String> downloadedIds = _state.downloadedSeriesIds;
    Set<String> inProgressIds = _state.inProgressSeriesIds;
    try {
      final results = await Future.wait([
        _localLibrary.downloadedSeriesIds(),
        _storageService.getInProgressSeriesIds(),
      ]);
      downloadedIds = results[0];
      inProgressIds = results[1];
    } catch (_) {}

    if (_disposed) return;
    _state = _state.copyWith(
      isLoading: isLoading,
      seriesList: catalog,
      lastPlayedTrack: lastTrack,
      lastPlayedSeconds: lastSec,
      languageTrackCounts: counts,
      availableLanguages: ['All', ...sortedLangs],
      selectedLanguages: _langController.state.selectedLanguages,
      downloadedSeriesIds: downloadedIds,
      inProgressSeriesIds: inProgressIds,
    );
    notifyListeners();
  }

  /// Refreshes local downloaded & in-progress series IDs without triggering a
  /// network catalog reload (e.g. upon returning from `/audio/series/:id`).
  Future<void> refreshLocalStatus() async {
    try {
      final results = await Future.wait([
        _localLibrary.downloadedSeriesIds(),
        _storageService.getInProgressSeriesIds(),
      ]);
      if (_disposed) return;
      _state = _state.copyWith(
        downloadedSeriesIds: results[0],
        inProgressSeriesIds: results[1],
      );
      notifyListeners();
    } catch (_) {}
    if (!_disposed &&
        identical(_state.seriesList, SeedAudioCatalog.catalog) &&
        !_state.isLoading) {
      loadData();
    }
  }

  void selectCategory(String category) {
    _state = _state.copyWith(selectedCategory: category);
    notifyListeners();
  }

  void selectFormat(AudioFormat format) {
    if (_state.selectedFormat == format) return;
    _state = _state.copyWith(selectedFormat: format, selectedCategory: 'All');
    notifyListeners();
  }

  void selectLanguages(Set<String> newSelection) {
    _langController.selectLanguages(newSelection);
  }

  void setSearchQuery(String query) {
    if (_state.searchQuery == query) return;
    _state = _state.copyWith(searchQuery: query, clearAsyncSearchResults: true);
    notifyListeners();
    
    if (query.trim().isNotEmpty) {
      _performAsyncSearch(query.trim());
    }
  }
  
  Future<void> _performAsyncSearch(String query) async {
    try {
      final results = await _catalogService.search(query);
      if (_disposed || _state.searchQuery.trim() != query) return;
      _state = _state.copyWith(asyncSearchResults: results);
      notifyListeners();
    } catch (_) {
      // Clear async search results on error so old query results don't linger
      if (!_disposed && _state.searchQuery.trim() == query) {
        _state = _state.copyWith(clearAsyncSearchResults: true);
        notifyListeners();
      }
    }
  }

  void clearSearch() {
    if (_state.searchQuery.isEmpty) return;
    _state = _state.copyWith(searchQuery: '', clearAsyncSearchResults: true);
    notifyListeners();
  }

  void setViewMode(AudioViewMode mode) {
    if (_state.viewMode == mode) return;
    _state = _state.copyWith(viewMode: mode);
    notifyListeners();
  }

  void setChannelSort(AudioChannelSort sort) {
    if (_state.channelSort == sort) return;
    _state = _state.copyWith(channelSort: sort);
    notifyListeners();
  }

  void resetFilters() {
    _state = _state.copyWith(
      selectedFormat: AudioFormat.youtube,
      selectedCategory: 'All',
      searchQuery: '',
      viewMode: AudioViewMode.featured,
      clearAsyncSearchResults: true,
    );
    notifyListeners();
    _langController.reset();
  }

  @override
  // ignore: must_call_super
  void dispose() {
    if (_isSharedSingleton) return;
    _forceDispose();
  }

  void _forceDispose() {
    if (_disposed) return;
    _disposed = true;
    _langController.removeListener(_onLangChanged);
    _channelService.removeListener(_onChannelSubscriptionsChanged);
    if (_ownsLangController) _langController.dispose();
    AudioPlayerController.instance.removeListener(_onPlayerStateChanged);
    super.dispose();
  }
}