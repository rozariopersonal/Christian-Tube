import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../../core/config/app_config.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_catalog_adapter.dart';
import 'seed_audio_catalog.dart';

/// Paginated series response returned by [RemoteAudioCatalogAdapter.fetchSeriesPage].
class AudioSeriesPageResult {
  final AudioSeries series;
  final int totalTracks;
  final int page;
  final bool hasMore;

  const AudioSeriesPageResult({
    required this.series,
    required this.totalTracks,
    required this.page,
    required this.hasMore,
  });
}

/// Fetches the audio catalog and series tracklists from the backend database
/// (DB-first) via `GET /api/audio/catalog` and `GET /api/audio/series/{id}`,
/// with an offline fallback. Audio media itself streams directly from
/// official cfcindia.org / Audio.com servers.
///
/// When the backend is unreachable, an optional `offlineFallback` (the SQLite
/// mirror) is consulted before the embedded seed catalog, so airplane users see
/// the full synced catalog rather than a handful of seed entries.
class RemoteAudioCatalogAdapter implements AudioCatalogAdapter {
  final http.Client _client;
  final AudioCatalogAdapter? _offlineFallback;
  static List<AudioSeries>? _cachedCatalog;
  static final Map<String, AudioSeries> _cachedSeries = {};

  /// Clears the in-memory catalog and series caches so the next fetch honors a
  /// fresh network pull (used on force-refresh after a new dataset revision).
  static void invalidateCache() {
    _cachedCatalog = null;
    _cachedSeries.clear();
  }

  /// Clears the in-memory cache for a single [seriesId] on pull-to-refresh.
  static void invalidateSeriesCache(String seriesId) {
    _cachedSeries.remove(seriesId);
  }

  @visibleForTesting
  static void seedCacheForTesting([List<AudioSeries>? catalog]) {
    _cachedCatalog = catalog ?? SeedAudioCatalog.catalog;
  }

  RemoteAudioCatalogAdapter({http.Client? client, AudioCatalogAdapter? offlineFallback})
      : _client = client ?? http.Client(),
        _offlineFallback = offlineFallback;

  @override
  Future<bool> get isReady async => true;

  @override
  Future<List<AudioSeries>> fetchCatalog({bool forceRefresh = false}) async {
    if (forceRefresh) {
      RemoteAudioCatalogAdapter.invalidateCache();
    }
    if (_cachedCatalog != null && _cachedCatalog!.isNotEmpty) {
      return _cachedCatalog!;
    }

    final url = Uri.parse('${AppConfig.apiBaseUrl}/api/audio/catalog');
    try {
      final res = await _client.get(url).timeout(
            const Duration(seconds: 25),
          );
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final list = (body['data'] as List<dynamic>? ?? [])
            .map((e) => AudioSeries.fromJson(e as Map<String, dynamic>))
            .toList();
        if (list.isNotEmpty) {
          _cachedCatalog = list;
          return list;
        }
      }
    } catch (_) {
      // Fall through to offline fallback below.
    }

    // Offline: prefer the synced local mirror over the tiny embedded seed.
    // Never cache fallback/seed data in `_cachedCatalog` so subsequent calls
    // can retry the backend once it becomes reachable.
    final offline = await _tryOfflineCatalog();
    if (offline != null) {
      return offline;
    }

    // Fallback seed catalog if offline
    return SeedAudioCatalog.catalog;
  }

  Future<List<AudioSeries>?> _tryOfflineCatalog() async {
    final fallback = _offlineFallback;
    if (fallback == null || !await _isOfflineReady(fallback)) return null;
    try {
      final local = await fallback.fetchCatalog();
      if (local.isNotEmpty) return local;
    } catch (_) {
      // Offline mirror unavailable (e.g. never synced); caller decides.
    }
    return null;
  }

  Future<bool> _isOfflineReady(AudioCatalogAdapter fallback) async {
    try {
      final ready = await fallback.isReady;
      if (ready) return true;
    } catch (_) {
      // Mirror cannot report readiness (plugin missing / DB absent).
    }
    return false;
  }

  @override
  Future<AudioSeries?> fetchSeries(
    String seriesId, {
    bool forceRefresh = false,
  }) async {
    if (!forceRefresh && _cachedSeries.containsKey(seriesId)) {
      return _cachedSeries[seriesId];
    }

    final url = Uri.parse('${AppConfig.apiBaseUrl}/api/audio/series/$seriesId');
    try {
      final res = await _client.get(url).timeout(
            const Duration(seconds: 20),
          );
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final map = body['data'] as Map<String, dynamic>?;
        if (map != null) {
          final series = AudioSeries.fromJson(map);
          _cachedSeries[seriesId] = series;
          return series;
        }
      }
    } catch (_) {
      // Fall through to offline fallback below.
    }

    // Offline: prefer the synced local mirror over the embedded seed series.
    final offlineFallback = _offlineFallback;
    if (offlineFallback != null && await _isOfflineReady(offlineFallback)) {
      try {
        final local = await offlineFallback.fetchSeries(seriesId);
        if (local != null) {
          _cachedSeries[seriesId] = local;
          return local;
        }
      } catch (_) {
        // Offline mirror unavailable; fall through to the seed.
      }
    }

    // Return seed series if available (do not cache so backend can be retried)
    return SeedAudioCatalog.seriesById[seriesId];
  }

  /// Fetches a single paginated/sorted/filtered page of tracks for [seriesId].
  /// Falls back to offline SQLite mirror or seed series when offline.
  Future<AudioSeriesPageResult?> fetchSeriesPage(
    String seriesId, {
    int page = 1,
    int limit = 50,
    String sort = 'newest',
    String? query,
  }) async {
    final cleanQ = (query ?? '').trim();
    final qp = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      'sort': sort,
      if (cleanQ.isNotEmpty) 'q': cleanQ,
    };
    final url = Uri.parse('${AppConfig.apiBaseUrl}/api/audio/series/$seriesId')
        .replace(queryParameters: qp);
    try {
      final res = await _client.get(url).timeout(
            const Duration(seconds: 20),
          );
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final map = body['data'] as Map<String, dynamic>?;
        if (map != null) {
          final series = AudioSeries.fromJson(map);
          final totalTracks =
              (map['totalTracks'] as num?)?.toInt() ?? series.trackCount;
          final respPage = (map['page'] as num?)?.toInt() ?? page;
          final hasMore = map['hasMore'] == true;
          return AudioSeriesPageResult(
            series: series,
            totalTracks: totalTracks,
            page: respPage,
            hasMore: hasMore,
          );
        }
      }
    } catch (_) {
      // Fall through to offline fallback below.
    }

    // Offline fallback: slice/sort/filter local series
    AudioSeries? local;
    final offlineFallback = _offlineFallback;
    if (offlineFallback != null && await _isOfflineReady(offlineFallback)) {
      try {
        local = await offlineFallback.fetchSeries(seriesId);
      } catch (_) {}
    }
    local ??= _cachedSeries[seriesId] ?? SeedAudioCatalog.seriesById[seriesId];
    if (local == null) return null;

    var tracks = List<AudioTrack>.from(local.tracks);
    if (cleanQ.isNotEmpty) {
      final lower = cleanQ.toLowerCase();
      tracks = tracks
          .where((t) =>
              t.title.toLowerCase().contains(lower) ||
              t.speaker.toLowerCase().contains(lower) ||
              (t.youtubeVideoId ?? '').toLowerCase().contains(lower))
          .toList();
    }
    if (sort == 'az') {
      tracks.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
    } else if (sort == 'oldest') {
      tracks = tracks.reversed.toList();
    }

    final totalTracks = tracks.length;
    final start = ((page - 1) * limit).clamp(0, totalTracks);
    final end = (start + limit).clamp(0, totalTracks);
    final pageTracks = tracks.sublist(start, end);
    return AudioSeriesPageResult(
      series: local.copyWith(tracks: pageTracks),
      totalTracks: totalTracks,
      page: page,
      hasMore: end < totalTracks,
    );
  }

  @override
  Future<List<AudioSeries>> search(String query) async {
    try {
      final url = Uri.parse('${AppConfig.apiBaseUrl}/api/audio/search')
          .replace(queryParameters: {'q': query, 'limit': '20'});
      final res = await _client.get(url).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final list = data['data'] as List<dynamic>? ?? [];
        return list.map((e) => AudioSeries.fromJson(e as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      // Ignore network errors for search; try the offline mirror below.
    }

    final offlineFallback = _offlineFallback;
    if (offlineFallback != null && await _isOfflineReady(offlineFallback)) {
      try {
        return await offlineFallback.search(query);
      } catch (_) {
        // Offline mirror unavailable; return empty.
      }
    }
    return [];
  }

  /// Directly fetches an AudioTrack by its associated YouTube Video ID.
  Future<AudioTrack?> fetchTrackByYoutubeId(String videoId) async {
    final url = Uri.parse('${AppConfig.apiBaseUrl}/api/audio/track-by-youtube/$videoId');
    final res = await _client.get(url).timeout(const Duration(seconds: 5));
    if (res.statusCode != 200) {
      throw StateError('Audio lookup failed (${res.statusCode})');
    }
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (!body.containsKey('data')) {
      throw const FormatException('Invalid audio lookup response');
    }
    final map = body['data'] as Map<String, dynamic>?;
    return map == null ? null : AudioTrack.fromJson(map);
  }
}
