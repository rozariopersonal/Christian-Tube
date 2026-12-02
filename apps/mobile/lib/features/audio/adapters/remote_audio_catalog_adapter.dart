import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../../core/config/app_config.dart';
import '../models/audio_catalog_models.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_catalog_adapter.dart';
import 'seed_audio_catalog.dart';

/// Fetches the audio catalog, browse pages, search results, series/track
/// detail, channels, collections, and stream resolutions from the backend
/// (DB-first).
class RemoteAudioCatalogAdapter implements AudioCatalogAdapter {
  final http.Client _client;
  final AudioCatalogAdapter? _offlineFallback;

  static AudioCatalog? _cachedCatalog;
  static final Map<String, AudioSeries> _cachedSeries = {};

  /// Clears in-memory catalog and series caches.
  static void invalidateCache() {
    _cachedCatalog = null;
    _cachedSeries.clear();
  }

  @visibleForTesting
  static void seedCacheForTesting([List<AudioSeries>? catalog]) {
    final list = catalog ?? SeedAudioCatalog.catalog;
    _cachedCatalog = AudioCatalog.fromSeries(list);
  }

  RemoteAudioCatalogAdapter({
    http.Client? client,
    AudioCatalogAdapter? offlineFallback,
  })  : _client = client ?? http.Client(),
        _offlineFallback = offlineFallback;

  @override
  Future<bool> get isReady async => true;

  Uri _buildUri(String path, [Map<String, String>? query]) {
    final base = AppConfig.apiBaseUrl.endsWith('/')
        ? AppConfig.apiBaseUrl.substring(0, AppConfig.apiBaseUrl.length - 1)
        : AppConfig.apiBaseUrl;
    final uri = Uri.parse('$base$path');
    if (query == null || query.isEmpty) {
      return uri;
    }
    return uri.replace(queryParameters: query);
  }

  /// Fetches the full audio catalog (`GET /api/audio/catalog`).
  @override
  Future<AudioCatalog> fetchCatalog({bool forceRefresh = false}) async {
    if (forceRefresh) {
      RemoteAudioCatalogAdapter.invalidateCache();
    }
    if (_cachedCatalog != null && _cachedCatalog!.series.isNotEmpty) {
      return _cachedCatalog!;
    }

    final url = _buildUri('/api/audio/catalog');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        if (body is Map<String, dynamic>) {
          final parsed = AudioCatalog.fromEnvelope(body);
          if (parsed.series.isNotEmpty || parsed.collections.isNotEmpty) {
            _cachedCatalog = parsed;
            return parsed;
          }
        }
      }
    } catch (_) {
      // Fall through to offline fallback below.
    }

    final offline = await _tryOfflineCatalog();
    if (offline != null) {
      _cachedCatalog = offline;
      return offline;
    }

    final seedWrapped = AudioCatalog.fromSeries(SeedAudioCatalog.catalog);
    _cachedCatalog = seedWrapped;
    return seedWrapped;
  }

  /// Paginated browse (`GET /api/audio/browse`).
  /// Falls back to filtering the cached/offline catalog when unavailable.
  Future<AudioBrowsePage> browse({
    AudioFilterDraft? filter,
    int page = 1,
    int limit = 24,
    String? cursor,
  }) async {
    final query = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
      if (filter != null) ...filter.toQueryParameters(),
    };
    final url = _buildUri('/api/audio/browse', query);
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) {
          return AudioBrowsePage.fromJson(decoded);
        }
      }
    } catch (_) {
      // Fall through to local catalog filtering fallback.
    }

    final catalog = await fetchCatalog();
    final filtered = _applyLocalFilter(catalog.series, filter);
    final start = ((page - 1) * limit).clamp(0, filtered.length);
    final end = (start + limit).clamp(0, filtered.length);
    return AudioBrowsePage(
      items: filtered.sublist(start, end),
      total: filtered.length,
      page: page,
      limit: limit,
      hasMore: end < filtered.length,
    );
  }

  List<AudioSeries> _applyLocalFilter(
    List<AudioSeries> input,
    AudioFilterDraft? filter,
  ) {
    if (filter == null || filter.isEmpty) return input;
    return input.where((s) {
      if (filter.collectionType != null &&
          filter.collectionType!.isNotEmpty &&
          s.collectionType != filter.collectionType) {
        return false;
      }
      if (filter.contentKind != null &&
          filter.contentKind!.isNotEmpty &&
          s.contentKinds.isNotEmpty &&
          !s.contentKinds.contains(filter.contentKind)) {
        return false;
      }
      if (filter.languages.isNotEmpty &&
          !s.effectiveLanguages.any(filter.languages.contains)) {
        return false;
      }
      if (filter.topics.isNotEmpty &&
          !s.topics.any(filter.topics.contains) &&
          !filter.topics.contains(s.category)) {
        return false;
      }
      if (filter.channelId != null &&
          filter.channelId!.isNotEmpty &&
          s.channelId != filter.channelId) {
        return false;
      }
      return true;
    }).toList(growable: false);
  }

  Future<AudioCatalog?> _tryOfflineCatalog() async {
    final fallback = _offlineFallback;
    if (fallback == null || !await _isOfflineReady(fallback)) return null;
    try {
      final local = await fallback.fetchCatalog();
      if (local.series.isNotEmpty) return local;
    } catch (_) {}
    return null;
  }

  Future<bool> _isOfflineReady(AudioCatalogAdapter fallback) async {
    try {
      final ready = await fallback.isReady;
      if (ready) return true;
    } catch (_) {}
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

    final url = _buildUri('/api/audio/series/$seriesId');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final map = body['data'] as Map<String, dynamic>?;
        if (map != null) {
          final series = AudioSeries.fromJson(map);
          _cachedSeries[seriesId] = series;
          return series;
        }
      }
    } catch (_) {}

    final offlineFallback = _offlineFallback;
    if (offlineFallback != null && await _isOfflineReady(offlineFallback)) {
      try {
        final local = await offlineFallback.fetchSeries(seriesId);
        if (local != null) {
          _cachedSeries[seriesId] = local;
          return local;
        }
      } catch (_) {}
    }

    final fallback = SeedAudioCatalog.seriesById[seriesId];
    if (fallback != null) {
      _cachedSeries[seriesId] = fallback;
    }
    return fallback;
  }

  /// Fetches a single track by ID (`GET /api/audio/tracks/:id`).
  Future<AudioTrack?> fetchTrack(String trackId) async {
    if (trackId.isEmpty) return null;
    final url = _buildUri('/api/audio/tracks/$trackId');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final rawData = body['data'];
        final map = rawData is Map
            ? Map<String, dynamic>.from(rawData)
            : body;
        if (map['id'] != null) {
          return AudioTrack.fromJson(map);
        }
      }
    } catch (_) {}
    return null;
  }

  /// Fetches series belonging to a YouTube channel (`GET /api/audio/channels/:id`).
  Future<AudioBrowsePage> fetchChannel(
    String channelId, {
    int page = 1,
    int limit = 24,
  }) async {
    final url = _buildUri('/api/audio/channels/$channelId', {
      'page': '$page',
      'limit': '$limit',
    });
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) {
          return AudioBrowsePage.fromJson(decoded);
        }
      }
    } catch (_) {}

    final catalog = await fetchCatalog();
    final matching = catalog.series
        .where((s) => s.channelId == channelId)
        .toList(growable: false);
    return AudioBrowsePage(
      items: matching,
      total: matching.length,
      page: page,
      limit: limit,
      hasMore: false,
    );
  }

  /// Fetches a curated editorial collection by ID (`GET /api/audio/collections/:id`).
  Future<AudioEditorialCollection?> fetchCollection(String collectionId) async {
    if (collectionId.isEmpty) return null;
    final url = _buildUri('/api/audio/collections/$collectionId');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final rawData = body['data'];
        final map = rawData is Map
            ? Map<String, dynamic>.from(rawData)
            : body;
        if (map['id'] != null || map['title'] != null) {
          return AudioEditorialCollection.fromJson(map);
        }
      }
    } catch (_) {}
    return null;
  }

  /// Resolves an audio playback stream URL (`GET /api/audio/stream/:id`).
  Future<AudioStreamResolution?> resolveStream(
    String trackId, {
    String? fallbackAudioUrl,
  }) async {
    if (trackId.isEmpty) return null;
    final url = _buildUri('/api/audio/stream/$trackId');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        if (body is Map<String, dynamic>) {
          final resolution = AudioStreamResolution.fromJson(trackId, body);
          if (resolution.streamUrl.isNotEmpty) {
            return resolution;
          }
        }
      }
    } catch (_) {}

    if (fallbackAudioUrl != null && fallbackAudioUrl.isNotEmpty) {
      return AudioStreamResolution(
        trackId: trackId,
        streamUrl: fallbackAudioUrl,
      );
    }
    return null;
  }

  /// Searches the audio catalog (`GET /api/audio/search?q=...`).
  @override
  Future<AudioSearchResult> search(
    String query, {
    AudioFilterDraft? filter,
    int limit = 20,
  }) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) {
      return AudioSearchResult(query: '');
    }

    final params = <String, String>{
      'q': trimmed,
      'limit': '$limit',
      if (filter != null) ...filter.toQueryParameters(),
    };
    final url = _buildUri('/api/audio/search', params);
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 5));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) {
          return AudioSearchResult.fromEnvelope(trimmed, decoded);
        }
      }
    } catch (_) {}

    final offlineFallback = _offlineFallback;
    if (offlineFallback != null && await _isOfflineReady(offlineFallback)) {
      try {
        return await offlineFallback.search(
          trimmed,
          filter: filter,
          limit: limit,
        );
      } catch (_) {}
    }

    return AudioSearchResult(query: trimmed);
  }

  /// Directly fetches an AudioTrack by its associated YouTube Video ID.
  Future<AudioTrack?> fetchTrackByYoutubeId(String videoId) async {
    final url = _buildUri('/api/audio/track-by-youtube/$videoId');
    try {
      final res = await _client.get(url).timeout(const Duration(seconds: 5));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final map = body['data'] as Map<String, dynamic>?;
        if (map != null) {
          return AudioTrack.fromJson(map);
        }
      }
    } catch (_) {}
    return null;
  }
}
