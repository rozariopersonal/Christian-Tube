import 'dart:async';
import 'package:flutter/foundation.dart';

import '../adapters/remote_audio_catalog_adapter.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_download_service.dart';
import '../services/audio_storage_service.dart';
import 'audio_player_controller.dart';

enum AudioTrackSort { newest, oldest, az }

/// Immutable snapshot of the series detail screen state.
@immutable
class AudioSeriesViewState {
  final AudioSeries? series;
  final Map<String, int> savedPositions;
  final bool isLoading;
  final bool isLoadingMore;
  final bool hasMore;
  final int page;
  final int totalTracks;
  final String searchQuery;
  final AudioTrackSort sort;

  const AudioSeriesViewState({
    this.series,
    this.savedPositions = const {},
    this.isLoading = true,
    this.isLoadingMore = false,
    this.hasMore = false,
    this.page = 1,
    this.totalTracks = 0,
    this.searchQuery = '',
    this.sort = AudioTrackSort.newest,
  });

  bool get isSearching => searchQuery.trim().isNotEmpty;

  /// Tracks matching the active in-channel search query (or already filtered
  /// server-side when paginated).
  List<AudioTrack> get filteredTracks {
    final tracks = series?.tracks ?? const <AudioTrack>[];
    final clean = searchQuery.trim().toLowerCase();
    if (clean.isEmpty) return tracks;
    return tracks.where((t) {
      return t.title.toLowerCase().contains(clean) ||
          t.speaker.toLowerCase().contains(clean) ||
          (t.youtubeVideoId ?? '').toLowerCase().contains(clean);
    }).toList();
  }

  AudioSeriesViewState copyWith({
    AudioSeries? series,
    bool clearSeries = false,
    Map<String, int>? savedPositions,
    bool? isLoading,
    bool? isLoadingMore,
    bool? hasMore,
    int? page,
    int? totalTracks,
    String? searchQuery,
    AudioTrackSort? sort,
  }) {
    return AudioSeriesViewState(
      series: clearSeries ? null : (series ?? this.series),
      savedPositions: savedPositions ?? this.savedPositions,
      isLoading: isLoading ?? this.isLoading,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      hasMore: hasMore ?? this.hasMore,
      page: page ?? this.page,
      totalTracks: totalTracks ?? this.totalTracks,
      searchQuery: searchQuery ?? this.searchQuery,
      sort: sort ?? this.sort,
    );
  }
}

/// Owns the series detail lifecycle: paginated loading, infinite scroll,
/// batch saved-position restoration, sort/search, and Download/Play All.
class AudioSeriesController extends ChangeNotifier {
  static const int pageSize = 50;

  final String seriesId;
  final AudioCatalogService _catalogService;
  final AudioStorageService _storageService;
  final AudioPlayerController? _playerControllerOverride;
  final Future<void> Function(AudioTrack) _playSong;

  AudioPlayerController get _playerController =>
      _playerControllerOverride ?? AudioPlayerController.instance;

  AudioSeriesViewState _state;
  AudioSeriesViewState get state => _state;

  bool _disposed = false;
  int _loadEpoch = 0;
  int _playEpoch = 0;
  Timer? _searchDebounce;
  bool _usedServerPagination = false;
  bool _everPaginated = false;

  AudioSeriesController({
    required this.seriesId,
    AudioSeries? initialSeries,
    AudioCatalogService? catalogService,
    AudioStorageService? storageService,
    AudioPlayerController? playerController,
    Future<void> Function(AudioTrack)? playSong,
  })  : _playerControllerOverride = playerController,
        _playSong = playSong ??
            ((track) =>
                (playerController ?? AudioPlayerController.instance)
                    .playNow(track)),
        _catalogService = catalogService ?? AudioCatalogService(),
        _storageService = storageService ?? AudioStorageService(),
        _state = AudioSeriesViewState(
          series: initialSeries,
          totalTracks: initialSeries?.trackCount ?? 0,
        ) {
    _loadPage(page: 1, reset: true);
  }

  String _sortKey(AudioTrackSort sort) {
    switch (sort) {
      case AudioTrackSort.newest:
        return 'newest';
      case AudioTrackSort.oldest:
        return 'oldest';
      case AudioTrackSort.az:
        return 'az';
    }
  }

  Future<void> _loadPage({required int page, required bool reset}) async {
    final epoch = reset ? ++_loadEpoch : _loadEpoch;
    final cleanQ = _state.searchQuery.trim();
    final sortKey = _sortKey(_state.sort);

    final pageResult = await _catalogService.getSeriesPage(
      seriesId,
      page: page,
      limit: pageSize,
      sort: sortKey,
      query: cleanQ.isEmpty ? null : cleanQ,
    );
    if (_disposed || epoch != _loadEpoch) return;

    if (pageResult != null) {
      _usedServerPagination = pageResult.hasMore || page > 1;
      if (_usedServerPagination) _everPaginated = true;
      final incoming = pageResult.series;
      final existing = _state.series?.tracks ?? const <AudioTrack>[];
      final existingIds = existing.map((t) => t.id).toSet();
      final mergedTracks = reset
          ? incoming.tracks
          : [
              ...existing,
              ...incoming.tracks.where((t) => !existingIds.contains(t.id)),
            ];

      final positions = await _storageService.getPositionsForTracks(
        incoming.tracks.map((t) => t.id).toList(),
      );
      if (_disposed || epoch != _loadEpoch) return;

      AudioDownloadService.instance.syncFromDisk(incoming.tracks);

      final mergedPositions = reset
          ? positions
          : {..._state.savedPositions, ...positions};

      _state = _state.copyWith(
        series: incoming.copyWith(tracks: mergedTracks),
        savedPositions: mergedPositions,
        isLoading: false,
        isLoadingMore: false,
        hasMore: pageResult.hasMore,
        page: pageResult.page,
        totalTracks: pageResult.totalTracks,
      );
      notifyListeners();
      return;
    }

    // Fallback: legacy full-series fetch (e.g. test fakes overriding getSeries)
    if (reset) {
      final full = await _catalogService.getSeries(seriesId);
      if (_disposed || epoch != _loadEpoch) return;
      final tracks = full?.tracks ?? const <AudioTrack>[];
      final positions = await _storageService.getPositionsForTracks(
        tracks.map((t) => t.id).toList(),
      );
      if (_disposed || epoch != _loadEpoch) return;
      if (full != null) {
        AudioDownloadService.instance.syncFromDisk(tracks);
      }
      _state = _state.copyWith(
        series: full ?? _state.series,
        savedPositions: positions,
        isLoading: false,
        isLoadingMore: false,
        hasMore: false,
        page: 1,
        totalTracks: full?.trackCount ?? tracks.length,
      );
      notifyListeners();
    } else {
      _state = _state.copyWith(isLoadingMore: false, hasMore: false);
      notifyListeners();
    }
  }

  /// Loads the next page when scrolling near the bottom of the track list.
  Future<void> loadMore() async {
    if (_state.isLoading ||
        _state.isLoadingMore ||
        !_state.hasMore ||
        (_searchDebounce?.isActive ?? false)) {
      return;
    }
    _state = _state.copyWith(isLoadingMore: true);
    notifyListeners();
    await _loadPage(page: _state.page + 1, reset: false);
  }

  List<AudioTrack> _sortTracks(List<AudioTrack> input, AudioTrackSort sort) {
    final sorted = List<AudioTrack>.from(input);
    if (sort == AudioTrackSort.az) {
      sorted.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
    } else if (sort == AudioTrackSort.oldest) {
      sorted.sort((a, b) => (a.publishedAt ?? '').compareTo(b.publishedAt ?? ''));
    } else {
      sorted.sort((a, b) => (b.publishedAt ?? '').compareTo(a.publishedAt ?? ''));
    }
    return sorted;
  }

  /// Updates the sort order and reloads from page 1 when paginated.
  void setSort(AudioTrackSort sort) {
    if (_state.sort == sort) return;
    _state = _state.copyWith(sort: sort);
    if (_state.isLoading || _everPaginated || _usedServerPagination || _state.hasMore) {
      _state = _state.copyWith(isLoading: true);
      notifyListeners();
      unawaited(_loadPage(page: 1, reset: true));
    } else if (_state.series != null) {
      _state = _state.copyWith(
        series: _state.series!.copyWith(
          tracks: _sortTracks(_state.series!.tracks, sort),
        ),
      );
      notifyListeners();
    } else {
      notifyListeners();
    }
  }

  /// Updates the in-channel search query (local when all tracks are loaded,
  /// debounced server query when paginated).
  void setSearchQuery(String query) {
    if (_state.searchQuery == query) return;
    _playEpoch++;
    _state = _state.copyWith(searchQuery: query);
    notifyListeners();

    if (_everPaginated || _usedServerPagination || _state.hasMore) {
      _searchDebounce?.cancel();
      _searchDebounce = Timer(const Duration(milliseconds: 300), () {
        if (!_disposed) {
          unawaited(_loadPage(page: 1, reset: true));
        }
      });
    }
  }

  void clearSearch() => setSearchQuery('');

  /// Resolves the full tracklist (fetching unpaginated series if `hasMore`)
  /// for Download All.
  Future<List<AudioTrack>> resolveAllTracks() async {
    final current = _state.series?.tracks ?? const <AudioTrack>[];
    if (!_state.hasMore && !_state.isSearching) {
      return current;
    }
    final full = await _catalogService.getSeries(seriesId);
    return full?.tracks ?? current;
  }

  /// Refreshes the series from page 1 (clearing in-memory series cache).
  Future<void> refresh() async {
    RemoteAudioCatalogAdapter.invalidateSeriesCache(seriesId);
    _state = _state.copyWith(isLoading: true);
    notifyListeners();
    await _loadPage(page: 1, reset: true);
  }

  void _expandQueueInBackground(int loadedCount, int playEpoch) {
    if (_state.hasMore && !_state.isSearching) {
      unawaited(
        resolveAllTracks().then((full) {
          if (_disposed ||
              playEpoch != _playEpoch ||
              _state.isSearching ||
              full.length <= loadedCount) {
            return;
          }
          if (_playerController.state.currentTrack?.seriesId != seriesId) {
            return;
          }
          final sorted = _sortTracks(full, _state.sort);
          _playerController.updateQueueForSeries(seriesId, sorted);
        }),
      );
    }
  }

  /// Plays [track] individually (via Play Now), without queueing the whole
  /// series. Use [playAll] to queue the full series explicitly.
  Future<void> playTrack(AudioTrack track) async {
    ++_playEpoch;
    if (_state.series?.category.toLowerCase() == 'songs') {
      await _playSong(track);
      return;
    }
    await _playerController.playNow(track);
  }

  /// Starts Play All immediately on the loaded tracks and background-fetches
  /// the full queue when paginated so playback continues past page 1.
  Future<void> playAll() async {
    final playEpoch = ++_playEpoch;
    final tracks = _state.filteredTracks;
    if (tracks.isEmpty) return;
    await _playerController.playTrack(
      tracks.first,
      queue: tracks,
    );
    _expandQueueInBackground(tracks.length, playEpoch);
  }

  @override
  void dispose() {
    _disposed = true;
    _searchDebounce?.cancel();
    super.dispose();
  }
}
