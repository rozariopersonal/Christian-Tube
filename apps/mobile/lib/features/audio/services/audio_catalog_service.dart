import 'package:http/http.dart' as http;

import '../adapters/remote_audio_catalog_adapter.dart';
import '../adapters/sqlite_audio_catalog_adapter.dart';
import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';

/// DB-first router for the audio catalog.
///
/// The catalog is read from the backend PostgreSQL database via the remote
/// adapter, with local SQLite offline cache when the backend is unreachable.
class AudioCatalogService {
  final SqliteAudioCatalogAdapter _localAdapter;
  final RemoteAudioCatalogAdapter _remoteAdapter;

  static final Map<String, AudioTrack> _youtubeIdCache = {};

  AudioCatalogService({
    http.Client? client,
    SqliteAudioCatalogAdapter? localAdapter,
    RemoteAudioCatalogAdapter? remoteAdapter,
  })  : _localAdapter = localAdapter ?? SqliteAudioCatalogAdapter(),
        _remoteAdapter = remoteAdapter ??
            RemoteAudioCatalogAdapter(
              client: client,
              offlineFallback: localAdapter ?? SqliteAudioCatalogAdapter(),
            );

  SqliteAudioCatalogAdapter get localAdapter => _localAdapter;
  RemoteAudioCatalogAdapter get remoteAdapter => _remoteAdapter;

  /// Clears in-memory caches (remote catalog/series + YouTube-id lookups) so
  /// the next read performs a fresh fetch. Used on force-refresh.
  void invalidateCaches() {
    RemoteAudioCatalogAdapter.invalidateCache();
    _youtubeIdCache.clear();
  }

  /// Look up an audio track by its associated YouTube Video ID.
  Future<AudioTrack?> findTrackByYoutubeId(String videoId) async {
    if (videoId.isEmpty) return null;
    if (_youtubeIdCache.containsKey(videoId)) {
      return _youtubeIdCache[videoId];
    }

    try {
      final remoteTrack = await _remoteAdapter.fetchTrackByYoutubeId(videoId);
      if (remoteTrack != null) {
        _youtubeIdCache[videoId] = remoteTrack;
        return remoteTrack;
      }
    } catch (_) {}

    try {
      final localTrack = await _localAdapter.findTrackByYoutubeId(videoId);
      if (localTrack != null) {
        _youtubeIdCache[videoId] = localTrack;
        return localTrack;
      }
    } catch (_) {}

    return null;
  }

  /// Loads the audio catalog (series, editorial collections, featured series,
  /// and facet metadata) from the backend database.
  Future<AudioCatalog> getCatalog({bool forceRefresh = false}) {
    return _remoteAdapter.fetchCatalog(forceRefresh: forceRefresh);
  }

  /// Paginated browse endpoint with offline catalog filtering fallback.
  Future<AudioBrowsePage> browse({
    AudioFilterDraft? filter,
    int page = 1,
    int limit = 24,
    String? cursor,
  }) {
    return _remoteAdapter.browse(
      filter: filter,
      page: page,
      limit: limit,
      cursor: cursor,
    );
  }

  /// Loads the full series with tracks from the backend database.
  Future<AudioSeries?> getSeries(
    String seriesId, {
    bool forceRefresh = false,
  }) {
    return _remoteAdapter.fetchSeries(seriesId, forceRefresh: forceRefresh);
  }

  /// Loads a single track by ID, falling back to the local SQLite mirror.
  Future<AudioTrack?> getTrack(String trackId) async {
    if (trackId.isEmpty) return null;
    final remote = await _remoteAdapter.fetchTrack(trackId);
    if (remote != null) return remote;
    return _localAdapter.findTrackById(trackId);
  }

  /// Loads series for a backing YouTube channel.
  Future<AudioBrowsePage> getChannel(
    String channelId, {
    int page = 1,
    int limit = 24,
  }) {
    return _remoteAdapter.fetchChannel(channelId, page: page, limit: limit);
  }

  /// Loads a curated editorial collection by ID.
  Future<AudioEditorialCollection?> getCollection(String collectionId) {
    return _remoteAdapter.fetchCollection(collectionId);
  }

  /// Resolves a playback stream URL for [trackId].
  Future<AudioStreamResolution?> resolveStream(
    String trackId, {
    String? fallbackAudioUrl,
  }) {
    return _remoteAdapter.resolveStream(
      trackId,
      fallbackAudioUrl: fallbackAudioUrl,
    );
  }

  /// Searches the audio catalog returning structured results (series, tracks,
  /// collections) with offline SQLite fallback.
  Future<AudioSearchResult> search(
    String query, {
    AudioFilterDraft? filter,
    int limit = 20,
  }) {
    return _remoteAdapter.search(query, filter: filter, limit: limit);
  }
}
