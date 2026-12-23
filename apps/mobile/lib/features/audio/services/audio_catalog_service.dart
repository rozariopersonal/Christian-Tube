import 'package:http/http.dart' as http;

import '../adapters/remote_audio_catalog_adapter.dart';
import '../adapters/sqlite_audio_catalog_adapter.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';

/// DB-first router for the audio catalog.
/// The catalog is always read from the backend PostgreSQL database via the
/// remote adapter. The local SQLite mirror is only an OFFLINE cache: the
/// remote adapter consults it when the DB is unreachable, so it is never the
/// primary read source and can't serve stale data while the backend is up.
class AudioCatalogService {
  final SqliteAudioCatalogAdapter _localAdapter;
  final RemoteAudioCatalogAdapter _remoteAdapter;
  
  static final Map<String, AudioTrack> _youtubeIdCache = {};
  static final Map<String, DateTime> _missingYoutubeIds = {};
  static final Map<String, Future<AudioTrack?>> _youtubeLookups = {};
  static const _missingTtl = Duration(minutes: 15);
  static int _lookupGeneration = 0;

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
    _missingYoutubeIds.clear();
    _youtubeLookups.clear();
    _lookupGeneration++;
  }

  /// Look up an audio track by its associated YouTube Video ID.
  /// Directly queries the backend endpoint with offline fallback to the local SQLite mirror.
  Future<AudioTrack?> findTrackByYoutubeId(String videoId) {
    if (videoId.isEmpty) return Future.value(null);
    final cached = _youtubeIdCache[videoId];
    if (cached != null) return Future.value(cached);
    final missingAt = _missingYoutubeIds[videoId];
    if (missingAt != null) {
      final age = DateTime.now().difference(missingAt);
      if (!age.isNegative && age < _missingTtl) return Future.value(null);
      _missingYoutubeIds.remove(videoId);
    }
    final pending = _youtubeLookups[videoId];
    if (pending != null) return pending;
    final request = _lookupTrack(videoId, _lookupGeneration);
    _youtubeLookups[videoId] = request;
    return request.whenComplete(() {
      if (identical(_youtubeLookups[videoId], request)) {
        _youtubeLookups.remove(videoId);
      }
    });
  }

  Future<AudioTrack?> _lookupTrack(String videoId, int generation) async {
    try {
      var track = await _remoteAdapter.fetchTrackByYoutubeId(videoId);
      if (track == null) {
        try {
          track = await _localAdapter.findTrackByYoutubeId(videoId);
        } catch (_) {
          // A failed mirror lookup should remain retryable.
          return null;
        }
      }
      if (generation == _lookupGeneration) {
        if (track != null) {
          _youtubeIdCache[videoId] = track;
        } else {
          if (_missingYoutubeIds.length >= 512) {
            _missingYoutubeIds.remove(_missingYoutubeIds.keys.first);
          }
          _missingYoutubeIds[videoId] = DateTime.now();
        }
      }
      return track;
    } catch (_) {
      // Offline results are never recorded as confirmed missing.
      try {
        return await _localAdapter.findTrackByYoutubeId(videoId);
      } catch (_) {
        return null;
      }
    }
  }

  /// Loads the top-level audio catalog from the backend database.
  Future<List<AudioSeries>> getCatalog({bool forceRefresh = false}) async {
    return _remoteAdapter.fetchCatalog(forceRefresh: forceRefresh);
  }

  /// Loads the full series with tracks from the backend database.
  Future<AudioSeries?> getSeries(
    String seriesId, {
    bool forceRefresh = false,
  }) async {
    return _remoteAdapter.fetchSeries(seriesId, forceRefresh: forceRefresh);
  }

  /// Loads a single paginated/sorted/filtered page of tracks for [seriesId].
  Future<AudioSeriesPageResult?> getSeriesPage(
    String seriesId, {
    int page = 1,
    int limit = 50,
    String sort = 'newest',
    String? query,
  }) async {
    return _remoteAdapter.fetchSeriesPage(
      seriesId,
      page: page,
      limit: limit,
      sort: sort,
      query: query,
    );
  }
  
  /// Searches the audio catalog via the backend search API (with an offline
  /// fallback to the local SQLite FTS mirror).
  Future<List<AudioSeries>> search(String query) async {
    if (query.trim().isEmpty) return [];
    return _remoteAdapter.search(query);
  }
}