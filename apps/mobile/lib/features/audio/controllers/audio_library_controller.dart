import 'package:flutter/foundation.dart';

import '../../../core/models/channel.dart';
import '../../../core/services/user_preference_service.dart';
import '../../../shared/services/library_languages_controller.dart';
import '../../../shared/ui/language_meta.dart';
import '../../channels/channel_service.dart';
import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../models/user_playlist_model.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_download_service.dart';
import '../services/audio_local_store.dart';
import '../services/audio_playlist_service.dart';
import '../services/audio_subscription_filter.dart';
import 'audio_player_controller.dart';

/// Top-level Audio destination view toggled by the single pill row.
enum AudioHomeView {
  home,
  library;

  static AudioHomeView fromQuery(String? raw) {
    if ((raw ?? '').trim().toLowerCase() == 'library') {
      return AudioHomeView.library;
    }
    return AudioHomeView.home;
  }

  String get queryValue => name;
}

/// Content scopes in the single horizontal pill row on Audio Home.
enum AudioHomeScope {
  all,
  following,
  sermon,
  bibleTeaching,
  song;

  static AudioHomeScope fromQuery(String? raw) {
    switch ((raw ?? '').trim().toLowerCase()) {
      case 'following':
        return AudioHomeScope.following;
      case 'sermon':
      case 'sermons':
        return AudioHomeScope.sermon;
      case 'bibleteaching':
      case 'teaching':
      case 'teachings':
        return AudioHomeScope.bibleTeaching;
      case 'song':
      case 'songs':
        return AudioHomeScope.song;
      default:
        return AudioHomeScope.all;
    }
  }

  String get queryValue => name;

  String get label {
    switch (this) {
      case AudioHomeScope.all:
        return 'All';
      case AudioHomeScope.following:
        return 'Following';
      case AudioHomeScope.sermon:
        return 'Sermons';
      case AudioHomeScope.bibleTeaching:
        return 'Teaching';
      case AudioHomeScope.song:
        return 'Songs';
    }
  }
}

/// Immutable snapshot of the YT Music Audio Home & Unified Library state.
///
/// Strictly free of speaker/person-credit classification.
@immutable
class AudioLibraryViewState {
  final bool isLoading;
  final bool isOffline;
  final AudioHomeView view;
  final AudioHomeScope scope;
  final AudioFilterDraft filter;

  final List<AudioSeries> allSeries;
  final List<AudioSeries> featuredSeries;
  final List<AudioEditorialCollection> editorialCollections;
  final List<String> availableLanguages;
  final List<String> availableTopics;

  // Unified Library & personal projections
  final List<AudioHistoryEntry> historyEntries;
  final List<AudioTrack> likedTracks;
  final List<AudioTrack> watchLaterTracks;
  final List<AudioDownloadEntry> downloadedEntries;
  final List<UserPlaylistModel> userPlaylists;
  final List<Channel> followedChannels;
  final Set<String> subscribedChannelIds;
  final Set<String> subscribedChannelNames;

  const AudioLibraryViewState({
    this.isLoading = true,
    this.isOffline = false,
    this.view = AudioHomeView.home,
    this.scope = AudioHomeScope.all,
    this.filter = const AudioFilterDraft(),
    this.allSeries = const [],
    this.featuredSeries = const [],
    this.editorialCollections = const [],
    this.availableLanguages = const [],
    this.availableTopics = const [],
    this.historyEntries = const [],
    this.likedTracks = const [],
    this.watchLaterTracks = const [],
    this.downloadedEntries = const [],
    this.userPlaylists = const [],
    this.followedChannels = const [],
    this.subscribedChannelIds = const {},
    this.subscribedChannelNames = const {},
  });

  bool get hasActiveFilters => !filter.isEmpty;

  int get activeFilterCount => filter.activeFilterCount;

  int get totalDownloadBytes {
    var total = 0;
    for (final entry in downloadedEntries) {
      total += entry.bytesTotal > 0 ? entry.bytesTotal : entry.bytesReceived;
    }
    return total;
  }

  List<AudioTrack> get downloadedTracks =>
      downloadedEntries.map((e) => e.track).toList(growable: false);

  bool isTrackLiked(String trackId) =>
      likedTracks.any((t) => t.id == trackId);

  bool isTrackWatchLater(String trackId) =>
      watchLaterTracks.any((t) => t.id == trackId);

  bool _matchesScope(AudioSeries series, AudioHomeScope targetScope) {
    switch (targetScope) {
      case AudioHomeScope.all:
        return true;
      case AudioHomeScope.following:
        return isSubscribedAudioSeries(
          subscribedChannelIds: subscribedChannelIds,
          subscribedChannelNames: subscribedChannelNames,
          series: series,
        );
      case AudioHomeScope.sermon:
        if (series.contentKinds.any((k) => k.toLowerCase() == 'sermon')) {
          return true;
        }
        final cat = series.category.toLowerCase();
        return cat.contains('sermon') ||
            cat.contains('archive') ||
            cat.contains('conference') ||
            cat.contains('youtube');
      case AudioHomeScope.bibleTeaching:
        if (series.contentKinds.any(
            (k) => k.toLowerCase() == 'bibleteaching' || k.toLowerCase() == 'teaching')) {
          return true;
        }
        final cat = series.category.toLowerCase();
        return cat.contains('teaching') ||
            cat.contains('bible') ||
            cat.contains('foundation') ||
            cat.contains('disciple') ||
            cat.contains('verse') ||
            cat.contains('devotion') ||
            cat.contains('church') ||
            cat.contains('family') ||
            cat.contains('living');
      case AudioHomeScope.song:
        if (series.contentKinds.any((k) => k.toLowerCase() == 'song')) {
          return true;
        }
        return series.category.toLowerCase() == 'songs' ||
            series.collectionType.toLowerCase() == 'album';
    }
  }

  bool _matchesDraft(AudioSeries series, AudioFilterDraft draft) {
    if (draft.languages.isNotEmpty) {
      final seriesLangs = series.effectiveLanguages
          .map(LanguageMeta.canonicalCode)
          .where((l) => l.isNotEmpty)
          .toSet();
      final matchesLang = draft.languages.any(
        (selected) => seriesLangs.contains(LanguageMeta.canonicalCode(selected)),
      );
      if (!matchesLang) return false;
    }

    if (draft.topics.isNotEmpty) {
      final seriesTopics = <String>{
        ...series.topics.map((t) => t.toLowerCase()),
        if (series.category.isNotEmpty) series.category.toLowerCase(),
      };
      final matchesTopic = draft.topics.any(
        (t) => seriesTopics.contains(t.toLowerCase()),
      );
      if (!matchesTopic) return false;
    }

    if (draft.scriptureBook != null && draft.scriptureBook!.trim().isNotEmpty) {
      final book = draft.scriptureBook!.trim().toLowerCase();
      final matchesTitleOrDesc = series.title.toLowerCase().contains(book) ||
          series.description.toLowerCase().contains(book);
      final matchesTrackBook = series.tracks.any(
        (t) =>
            (t.scriptureBook ?? '').toLowerCase() == book ||
            t.scriptureReferences.any((r) => r.book.toLowerCase() == book),
      );
      if (!matchesTitleOrDesc && !matchesTrackBook) return false;
    }

    return true;
  }

  /// Counts series matching the active [scope] and a candidate [draft] filter
  /// for the Tap-Only Filter Sheet live count button (`Show N results`).
  int countMatchingSeries(AudioFilterDraft draft) {
    return allSeries
        .where((s) => _matchesScope(s, scope) && _matchesDraft(s, draft))
        .length;
  }

  /// Series matching the active scope pill and active filter sheet selections.
  List<AudioSeries> get scopedSeries {
    return allSeries
        .where((s) => _matchesScope(s, scope) && _matchesDraft(s, filter))
        .toList(growable: false);
  }

  /// Personal Listen Again tiles (unaffected by browse filters).
  List<AudioHistoryEntry> get listenAgainItems {
    return historyEntries
        .where((e) => e.trackSnapshot != null)
        .take(12)
        .toList(growable: false);
  }

  /// Quick Picks tracks (up to 16 tracks for 4-row YT Music columns/grid).
  List<AudioTrack> get quickPickTracks {
    if (isOffline && downloadedTracks.isNotEmpty) {
      return downloadedTracks.take(16).toList(growable: false);
    }
    final tracks = <AudioTrack>[];
    final seen = <String>{};
    for (final s in scopedSeries) {
      for (final t in s.tracks) {
        if (seen.add(t.id)) {
          tracks.add(t);
          if (tracks.length >= 16) return tracks;
        }
      }
    }
    // If series don't embed tracks yet, surface listen-again / downloaded tracks.
    for (final entry in historyEntries) {
      final t = entry.trackSnapshot;
      if (t != null && seen.add(t.id)) {
        tracks.add(t);
        if (tracks.length >= 16) return tracks;
      }
    }
    for (final t in downloadedTracks) {
      if (seen.add(t.id)) {
        tracks.add(t);
        if (tracks.length >= 16) return tracks;
      }
    }
    return tracks;
  }

  /// Releases from followed channels (omitted when empty).
  List<AudioSeries> get followedChannelSeries {
    if (subscribedChannelIds.isEmpty && subscribedChannelNames.isEmpty) {
      return const [];
    }
    return allSeries
        .where(
          (s) =>
              isSubscribedAudioSeries(
                subscribedChannelIds: subscribedChannelIds,
                subscribedChannelNames: subscribedChannelNames,
                series: s,
              ) &&
              _matchesDraft(s, filter),
        )
        .take(10)
        .toList(growable: false);
  }

  /// Featured editorial series matching the active scope and filter.
  List<AudioSeries> get filteredFeaturedSeries {
    final source = featuredSeries.isNotEmpty ? featuredSeries : allSeries;
    return source
        .where((s) => _matchesScope(s, scope) && _matchesDraft(s, filter))
        .take(10)
        .toList(growable: false);
  }

  /// Deterministic newest series shelf (always available as fallback).
  List<AudioSeries> get recentlyAddedSeries {
    final sorted = List<AudioSeries>.from(scopedSeries)
      ..sort((a, b) {
        final at = a.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
        final bt = b.latestPublishedAt?.millisecondsSinceEpoch ?? -1;
        final cmp = bt.compareTo(at);
        if (cmp != 0) return cmp;
        return a.title.toLowerCase().compareTo(b.title.toLowerCase());
      });
    return sorted.take(12).toList(growable: false);
  }

  AudioLibraryViewState copyWith({
    bool? isLoading,
    bool? isOffline,
    AudioHomeView? view,
    AudioHomeScope? scope,
    AudioFilterDraft? filter,
    List<AudioSeries>? allSeries,
    List<AudioSeries>? featuredSeries,
    List<AudioEditorialCollection>? editorialCollections,
    List<String>? availableLanguages,
    List<String>? availableTopics,
    List<AudioHistoryEntry>? historyEntries,
    List<AudioTrack>? likedTracks,
    List<AudioTrack>? watchLaterTracks,
    List<AudioDownloadEntry>? downloadedEntries,
    List<UserPlaylistModel>? userPlaylists,
    List<Channel>? followedChannels,
    Set<String>? subscribedChannelIds,
    Set<String>? subscribedChannelNames,
  }) {
    return AudioLibraryViewState(
      isLoading: isLoading ?? this.isLoading,
      isOffline: isOffline ?? this.isOffline,
      view: view ?? this.view,
      scope: scope ?? this.scope,
      filter: filter ?? this.filter,
      allSeries: allSeries ?? this.allSeries,
      featuredSeries: featuredSeries ?? this.featuredSeries,
      editorialCollections: editorialCollections ?? this.editorialCollections,
      availableLanguages: availableLanguages ?? this.availableLanguages,
      availableTopics: availableTopics ?? this.availableTopics,
      historyEntries: historyEntries ?? this.historyEntries,
      likedTracks: likedTracks ?? this.likedTracks,
      watchLaterTracks: watchLaterTracks ?? this.watchLaterTracks,
      downloadedEntries: downloadedEntries ?? this.downloadedEntries,
      userPlaylists: userPlaylists ?? this.userPlaylists,
      followedChannels: followedChannels ?? this.followedChannels,
      subscribedChannelIds: subscribedChannelIds ?? this.subscribedChannelIds,
      subscribedChannelNames:
          subscribedChannelNames ?? this.subscribedChannelNames,
    );
  }
}

/// Owns the YT Music Audio Home & Unified Shared Library lifecycle:
/// catalog loading, single-row scope switching, tap-only filter state,
/// graceful offline-first mode, and unified library projections.
class AudioLibraryController extends ChangeNotifier {
  final AudioCatalogService _catalogService;
  final AudioLocalStore _localStore;
  final AudioPlaylistService _playlistService;
  final ChannelService _channelService;
  final AudioDownloadService _downloadService;
  final LibraryLanguagesController _langController;
  final bool _ownsLangController;

  AudioLibraryViewState _state;
  AudioLibraryViewState get state => _state;

  bool _disposed = false;

  AudioLibraryController({
    AudioCatalogService? catalogService,
    AudioLocalStore? localStore,
    AudioPlaylistService? playlistService,
    ChannelService? channelService,
    AudioDownloadService? downloadService,
    LibraryLanguagesController? langController,
    AudioHomeView initialView = AudioHomeView.home,
    AudioHomeScope initialScope = AudioHomeScope.all,
    AudioLibraryViewState? initialState,
    bool autoLoad = true,
  })  : _catalogService = catalogService ?? AudioCatalogService(),
        _localStore = localStore ?? AudioLocalStore.instance,
        _playlistService = playlistService ?? AudioPlaylistService.instance,
        _channelService = channelService ?? ChannelService(),
        _downloadService = downloadService ?? AudioDownloadService.instance,
        _langController = langController ?? LibraryLanguagesController(),
        _ownsLangController = langController == null,
        _state = initialState ??
            AudioLibraryViewState(
              view: initialView,
              scope: initialScope,
            ) {
    if (autoLoad) {
      _channelService.addListener(_onChannelsChanged);
      _downloadService.addListener(_onDownloadsChanged);
      AudioPlayerController.instance.addListener(_onPlayerChanged);
      loadData();
    }
  }

  void _onChannelsChanged() {
    if (_disposed) return;
    _state = _state.copyWith(
      subscribedChannelIds: _channelService.subscribedChannelIds,
      subscribedChannelNames: _channelService.subscribedChannelNames,
      followedChannels: _resolveFollowedChannels(),
    );
    notifyListeners();
  }

  void _onDownloadsChanged() {
    if (_disposed) return;
    _state = _state.copyWith(
      downloadedEntries: _collectCompletedDownloads(),
    );
    notifyListeners();
  }

  void _onPlayerChanged() {
    if (_disposed) return;
    _refreshPersonalState();
  }

  List<AudioDownloadEntry> _collectCompletedDownloads() {
    if (!_downloadService.isSupportedOnPlatform) return const [];
    return _downloadService.entries.values
        .where((e) => e.status == AudioDownloadStatus.completed)
        .toList(growable: false);
  }

  List<Channel> _resolveFollowedChannels() {
    final ids = _channelService.subscribedChannelIds;
    if (ids.isEmpty) return const [];
    return _channelService.channels
        .where((c) => ids.contains(c.id))
        .toList(growable: false);
  }

  Future<void> loadData({bool forceRefresh = false}) async {
    if (_disposed) return;
    _state = _state.copyWith(isLoading: true);
    notifyListeners();

    if (forceRefresh) {
      _catalogService.invalidateCaches();
    }

    AudioCatalog? catalog;
    var offline = false;
    try {
      catalog = await _catalogService.getCatalog(forceRefresh: forceRefresh);
    } catch (_) {
      offline = true;
    }

    final series = catalog?.series ?? const <AudioSeries>[];
    if (series.isEmpty && !kIsWeb) {
      final downloads = _collectCompletedDownloads();
      if (downloads.isNotEmpty) {
        offline = true;
      }
    }

    final languages = <String>{
      ...?catalog?.availableLanguages,
      for (final s in series) ...s.effectiveLanguages,
    }..removeWhere((l) => l.trim().isEmpty || l.toLowerCase() == 'all');

    final topics = <String>{
      ...?catalog?.availableTopics,
      for (final s in series) ...[
        ...s.topics,
        if (s.category.trim().isNotEmpty) s.category.trim(),
      ],
    }..removeWhere((t) => t.trim().isEmpty);

    await _refreshPersonalState(notify: false);

    List<UserPlaylistModel> playlists = _state.userPlaylists;
    if (!offline) {
      try {
        playlists = await _playlistService.listPlaylists();
      } catch (_) {}
    }

    if (_disposed) return;
    _state = _state.copyWith(
      isLoading: false,
      isOffline: offline,
      allSeries: series,
      featuredSeries: catalog?.featuredSeries ?? const [],
      editorialCollections: catalog?.collections ?? const [],
      availableLanguages: languages.toList()..sort(),
      availableTopics: topics.toList()..sort(),
      downloadedEntries: _collectCompletedDownloads(),
      userPlaylists: playlists,
      followedChannels: _resolveFollowedChannels(),
      subscribedChannelIds: _channelService.subscribedChannelIds,
      subscribedChannelNames: _channelService.subscribedChannelNames,
    );
    notifyListeners();
  }

  Future<void> _refreshPersonalState({bool notify = true}) async {
    final history = await _localStore.getHistory();
    final liked = await _localStore.getPinnedTracks(AudioPinReason.liked);
    final watchLater =
        await _localStore.getPinnedTracks(AudioPinReason.listenLater);
    if (_disposed) return;
    _state = _state.copyWith(
      historyEntries: history,
      likedTracks: liked,
      watchLaterTracks: watchLater,
      downloadedEntries: _collectCompletedDownloads(),
    );
    if (notify) notifyListeners();
  }

  void selectScope(AudioHomeScope scope) {
    if (_state.view == AudioHomeView.home && _state.scope == scope) return;
    _state = _state.copyWith(view: AudioHomeView.home, scope: scope);
    notifyListeners();
  }

  void selectLibraryView() {
    if (_state.view == AudioHomeView.library) return;
    _state = _state.copyWith(view: AudioHomeView.library);
    notifyListeners();
  }

  void syncRouteParams({String? viewParam, String? scopeParam}) {
    final nextView = AudioHomeView.fromQuery(viewParam);
    final nextScope = AudioHomeScope.fromQuery(scopeParam);
    if (nextView == _state.view && nextScope == _state.scope) return;
    _state = _state.copyWith(view: nextView, scope: nextScope);
    notifyListeners();
  }

  void applyFilter(AudioFilterDraft draft) {
    if (_state.filter == draft) return;
    _state = _state.copyWith(filter: draft);
    notifyListeners();
  }

  void clearFilter() {
    if (_state.filter.isEmpty) return;
    _state = _state.copyWith(filter: const AudioFilterDraft());
    notifyListeners();
  }

  void removeLanguageFilter(String langCode) {
    final updated = Set<String>.from(_state.filter.languages)..remove(langCode);
    applyFilter(_state.filter.copyWith(languages: updated));
  }

  void removeTopicFilter(String topic) {
    final updated = Set<String>.from(_state.filter.topics)..remove(topic);
    applyFilter(_state.filter.copyWith(topics: updated));
  }

  void clearBookFilter() {
    applyFilter(_state.filter.copyWith(clearScriptureBook: true));
  }

  Future<void> toggleLikeTrack(AudioTrack track) async {
    final liked = _state.isTrackLiked(track.id);
    if (liked) {
      await _localStore.unpinTrack(track.id, AudioPinReason.liked);
    } else {
      await _localStore.pinTrack(track, AudioPinReason.liked);
    }
    await _refreshPersonalState();
  }

  Future<void> toggleWatchLaterTrack(AudioTrack track) async {
    final saved = _state.isTrackWatchLater(track.id);
    if (saved) {
      await _localStore.unpinTrack(track.id, AudioPinReason.listenLater);
    } else {
      await _localStore.pinTrack(track, AudioPinReason.listenLater);
    }
    await _refreshPersonalState();
  }

  Future<void> clearHistory() async {
    final nowMs = DateTime.now().toUtc().millisecondsSinceEpoch;
    await UserPreferenceService.instance.setAudioHistoryClearBefore(nowMs);
    await _localStore.clearHistoryBefore(nowMs);
    await _refreshPersonalState();
  }

  Future<UserPlaylistModel?> createPlaylist({
    required String title,
    String? description,
  }) async {
    final created = await _playlistService.createPlaylist(
      title: title,
      description: description,
    );
    if (created != null && !_disposed) {
      _state = _state.copyWith(
        userPlaylists: [created, ..._state.userPlaylists],
      );
      notifyListeners();
    }
    return created;
  }

  Future<void> renamePlaylist(String playlistId, String newTitle) async {
    final updated = await _playlistService.updatePlaylist(
      playlistId,
      title: newTitle,
    );
    if (updated != null && !_disposed) {
      _state = _state.copyWith(
        userPlaylists: _state.userPlaylists
            .map((p) => p.id == playlistId ? updated : p)
            .toList(growable: false),
      );
      notifyListeners();
    }
  }

  Future<void> deletePlaylist(String playlistId) async {
    final ok = await _playlistService.deletePlaylist(playlistId);
    if (ok && !_disposed) {
      _state = _state.copyWith(
        userPlaylists: _state.userPlaylists
            .where((p) => p.id != playlistId)
            .toList(growable: false),
      );
      notifyListeners();
    }
  }

  Future<bool> addTrackToPlaylist(String playlistId, AudioTrack track) async {
    final updated = await _playlistService.addItem(
      playlistId,
      mediaType: 'audio',
      mediaId: track.id,
      snapshot: track.toJson(),
    );
    if (updated != null && !_disposed) {
      _state = _state.copyWith(
        userPlaylists: _state.userPlaylists
            .map((p) => p.id == playlistId ? updated : p)
            .toList(growable: false),
      );
      notifyListeners();
      return true;
    }
    return false;
  }

  @override
  void dispose() {
    _disposed = true;
    _channelService.removeListener(_onChannelsChanged);
    _downloadService.removeListener(_onDownloadsChanged);
    AudioPlayerController.instance.removeListener(_onPlayerChanged);
    if (_ownsLangController) {
      _langController.dispose();
    }
    super.dispose();
  }
}
