import 'package:flutter/foundation.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_catalog_service.dart';
import '../services/audio_download_service.dart';
import '../services/audio_local_store.dart';
import '../services/audio_storage_service.dart';
import 'audio_player_controller.dart';

/// Immutable snapshot of the YT Music series detail screen state.
///
/// Strictly free of speaker/person-credit classification.
@immutable
class AudioSeriesViewState {
  final AudioSeries? series;
  final Map<String, int> savedPositions;
  final Set<String> playedTrackIds;
  final bool isSeriesSaved;
  final bool isLoading;
  final String searchQuery;

  const AudioSeriesViewState({
    this.series,
    this.savedPositions = const {},
    this.playedTrackIds = const {},
    this.isSeriesSaved = false,
    this.isLoading = true,
    this.searchQuery = '',
  });

  /// Inline search is rendered ONLY when a series has more than 12 tracks.
  bool get showInlineSearch => (series?.tracks.length ?? 0) > 12;

  bool get isSearching => searchQuery.trim().isNotEmpty;

  /// Total duration across all tracks in the series.
  Duration get totalDuration {
    final tracks = series?.tracks ?? const <AudioTrack>[];
    var totalSeconds = 0;
    for (final t in tracks) {
      totalSeconds += t.durationSeconds;
    }
    return Duration(seconds: totalSeconds);
  }

  /// Next track to play or resume (first track with in-progress position, else
  /// first unplayed track, else first track).
  AudioTrack? get resumeTrack {
    final tracks = series?.tracks ?? const <AudioTrack>[];
    if (tracks.isEmpty) return null;
    for (final t in tracks) {
      final pos = savedPositions[t.id] ?? 0;
      if (pos > 5 && !isTrackPlayed(t)) {
        return t;
      }
    }
    for (final t in tracks) {
      if (!isTrackPlayed(t)) return t;
    }
    return tracks.first;
  }

  bool get hasResumeProgress {
    final target = resumeTrack;
    if (target == null) return false;
    return (savedPositions[target.id] ?? 0) > 5 && !isTrackPlayed(target);
  }

  bool isTrackPlayed(AudioTrack track) {
    if (playedTrackIds.contains(track.id)) return true;
    final pos = savedPositions[track.id] ?? 0;
    if (track.durationSeconds > 0 && pos >= track.durationSeconds * 0.95) {
      return true;
    }
    return false;
  }

  /// Tracks matching the active inline search query (title, scripture ref,
  /// topics, or video ID). Falls back to full list when query is blank.
  List<AudioTrack> get filteredTracks {
    final tracks = series?.tracks ?? const <AudioTrack>[];
    final clean = searchQuery.trim().toLowerCase();
    if (clean.isEmpty) return tracks;
    return tracks.where((t) {
      if (t.title.toLowerCase().contains(clean)) return true;
      if (t.scriptureRefText.toLowerCase().contains(clean)) return true;
      if (t.topics.any((topic) => topic.toLowerCase().contains(clean))) {
        return true;
      }
      if ((t.youtubeVideoId ?? '').toLowerCase().contains(clean)) return true;
      return false;
    }).toList(growable: false);
  }

  AudioSeriesViewState copyWith({
    AudioSeries? series,
    bool clearSeries = false,
    Map<String, int>? savedPositions,
    Set<String>? playedTrackIds,
    bool? isSeriesSaved,
    bool? isLoading,
    String? searchQuery,
  }) {
    return AudioSeriesViewState(
      series: clearSeries ? null : (series ?? this.series),
      savedPositions: savedPositions ?? this.savedPositions,
      playedTrackIds: playedTrackIds ?? this.playedTrackIds,
      isSeriesSaved: isSeriesSaved ?? this.isSeriesSaved,
      isLoading: isLoading ?? this.isLoading,
      searchQuery: searchQuery ?? this.searchQuery,
    );
  }
}

/// Owns the series detail lifecycle: loading the full tracklist, restoring per
/// track playback positions & played state, and reflecting saved/downloaded
/// status.
class AudioSeriesController extends ChangeNotifier {
  final String seriesId;
  final AudioCatalogService _catalogService;
  final AudioStorageService _storageService;
  final AudioLocalStore _localStore;

  AudioSeriesViewState _state;
  AudioSeriesViewState get state => _state;

  bool _disposed = false;

  AudioSeriesController({
    required this.seriesId,
    AudioSeries? initialSeries,
    AudioCatalogService? catalogService,
    AudioStorageService? storageService,
    AudioLocalStore? localStore,
    AudioSeriesViewState? initialState,
    bool autoLoad = true,
  })  : _catalogService = catalogService ?? AudioCatalogService(),
        _storageService = storageService ?? AudioStorageService(),
        _localStore = localStore ?? AudioLocalStore.instance,
        _state = initialState ??
            AudioSeriesViewState(
              series: initialSeries,
              isLoading: initialSeries == null || initialSeries.tracks.isEmpty,
            ) {
    AudioPlayerController.instance.addListener(_onPlayerChanged);
    if (autoLoad) {
      _load();
    }
  }

  void _onPlayerChanged() {
    if (_disposed) return;
    final playerPlayed = AudioPlayerController.instance.state.playedTrackIds;
    final merged = {..._state.playedTrackIds, ...playerPlayed};
    if (!setEquals(merged, _state.playedTrackIds)) {
      _state = _state.copyWith(playedTrackIds: merged);
      notifyListeners();
    }
  }

  Future<void> refresh() => _load(forceRefresh: true);

  Future<void> _load({bool forceRefresh = false}) async {
    AudioSeries? series;
    try {
      series = await _catalogService.getSeries(
        seriesId,
        forceRefresh: forceRefresh,
      );
    } catch (_) {}

    // Offline fallback to pinned local snapshot.
    series ??= await _localStore.getSeriesSnapshot(seriesId);
    final effectiveSeries = series ?? _state.series;

    final positions = <String, int>{};
    final markedPlayed = await _localStore.getMarkedAsPlayedIds();
    final savedSnapshot = await _localStore.getSeriesSnapshot(seriesId);

    if (effectiveSeries != null) {
      for (final track in effectiveSeries.tracks) {
        final pos = await _storageService.getPosition(track.id);
        if (pos > 0) {
          positions[track.id] = pos;
        }
      }
      if (!kIsWeb) {
        AudioDownloadService.instance.syncFromDisk(effectiveSeries.tracks);
      }
    }

    final mergedPlayed = {
      ...markedPlayed,
      ...AudioPlayerController.instance.state.playedTrackIds,
    };

    if (_disposed) return;
    _state = _state.copyWith(
      series: effectiveSeries,
      savedPositions: positions,
      playedTrackIds: mergedPlayed,
      isSeriesSaved: savedSnapshot != null,
      isLoading: false,
    );
    notifyListeners();
  }

  Future<void> toggleSaveSeries() async {
    final series = _state.series;
    if (series == null) return;
    final nextSaved = !_state.isSeriesSaved;
    if (nextSaved) {
      await _localStore.pinSeries(series);
    } else {
      await _localStore.unpinSeries(series.id);
    }
    if (_disposed) return;
    _state = _state.copyWith(isSeriesSaved: nextSaved);
    notifyListeners();
  }

  Future<void> toggleTrackPlayed(AudioTrack track) async {
    final currentlyPlayed = _state.isTrackPlayed(track);
    final nextPlayed = !currentlyPlayed;
    await AudioPlayerController.instance.setTrackPlayed(track.id, nextPlayed);
    final updated = Set<String>.from(_state.playedTrackIds);
    if (nextPlayed) {
      updated.add(track.id);
    } else {
      updated.remove(track.id);
    }
    if (_disposed) return;
    _state = _state.copyWith(playedTrackIds: updated);
    notifyListeners();
  }

  void setSearchQuery(String query) {
    if (_state.searchQuery == query) return;
    _state = _state.copyWith(searchQuery: query);
    notifyListeners();
  }

  void clearSearch() => setSearchQuery('');

  @override
  void dispose() {
    _disposed = true;
    AudioPlayerController.instance.removeListener(_onPlayerChanged);
    super.dispose();
  }
}
