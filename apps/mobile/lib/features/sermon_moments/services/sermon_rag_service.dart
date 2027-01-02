import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../core/analytics/analytics_service.dart';
import '../../../core/api/api_client.dart';
import '../models/sermon_rag_models.dart';
import 'query_expander.dart';

/// Searches sermon transcript moments through the vector index.
class SermonRagService {
  SermonRagService({
    Dio? apiDio,
    Dio? vectorDio,
    FlutterSecureStorage? storage,
    QueryExpander? queryExpander,
    AnalyticsService? analyticsService,
  })  : _api = apiDio ?? ApiClient().dio,
        _vector = vectorDio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
            )),
        _storage = storage ?? const FlutterSecureStorage(),
        _queryExpander = queryExpander ?? QueryExpander(),
        _analytics = analyticsService ?? AnalyticsService.instance;

  final FlutterSecureStorage _storage;
  final QueryExpander _queryExpander;
  final AnalyticsService _analytics;
  static const _vectorUrlStorageKey = 'sermon_rag_upstash_url';
  static const _vectorTokenStorageKey = 'sermon_rag_upstash_read_token';
  static const _namespaceStorageKey = 'sermon_rag_upstash_namespace';
  static const _geminiKeyStorageKey = 'sermon_rag_gemini_api_key';
  static const _geminiModelStorageKey = 'sermon_rag_gemini_model';
  static const _configTimeStorageKey = 'sermon_rag_config_time';
  static const _proxyStorageKey = 'sermon_rag_proxy_search';
  final Dio _api;
  final Dio _vector;
  String? _vectorUrl;
  String? _vectorToken;
  bool _proxySearch = false;
  String _namespace = 'video-chunks';
  String? _geminiApiKey;
  String _geminiModel = 'gemini-2.5-flash';
  DateTime? _configFetchedAt;

  Future<void> loadConfiguration({bool forceRefresh = false}) async {
    final now = DateTime.now();
    if (!forceRefresh &&
        (_proxySearch || (_vectorUrl != null && _vectorToken != null)) &&
        _configFetchedAt != null &&
        now.difference(_configFetchedAt!) < const Duration(hours: 12)) {
      return;
    }
    try {
      final response = await _api.get('/api/sermon-rag/config');
      final data = Map<String, dynamic>.from(response.data as Map);
      final vector = Map<String, dynamic>.from(data['upstashVector'] as Map);
      final vectorUrl = (vector['restUrl'] ?? '').toString().trim();
      final vectorToken = (vector['readOnlyToken'] ?? '').toString().trim();
      final proxySearch = data['proxySearch'] == true;
      if (!proxySearch && (vectorUrl.isEmpty || vectorToken.isEmpty)) {
        throw StateError('Moment search is not configured.');
      }
      _vectorUrl = vectorUrl.replaceAll(RegExp(r'/+$'), '');
      _vectorToken = vectorToken.isEmpty ? null : vectorToken;
      _proxySearch = proxySearch;
      _namespace = (vector['namespace'] ?? 'video-chunks').toString();
      final rawGeminiKey = (data['geminiApiKey'] ?? '').toString().trim();
      _geminiApiKey = rawGeminiKey.isEmpty ? null : rawGeminiKey;
      final rawGeminiModel = (data['model'] ?? '').toString().trim();
      if (rawGeminiModel.isNotEmpty) {
        _geminiModel = rawGeminiModel;
      }
      _configFetchedAt = now;
      await Future.wait([
        _storage.write(key: _vectorUrlStorageKey, value: _vectorUrl),
        if (_vectorToken != null)
          _storage.write(key: _vectorTokenStorageKey, value: _vectorToken)
        else
          _storage.delete(key: _vectorTokenStorageKey),
        _storage.write(key: _proxyStorageKey, value: _proxySearch.toString()),
        _storage.write(key: _namespaceStorageKey, value: _namespace),
        if (_geminiApiKey != null)
          _storage.write(key: _geminiKeyStorageKey, value: _geminiApiKey)
        else
          _storage.delete(key: _geminiKeyStorageKey),
        _storage.write(key: _geminiModelStorageKey, value: _geminiModel),
        _storage.write(
            key: _configTimeStorageKey, value: now.toIso8601String()),
      ]);
    } catch (_) {
      await _loadCachedConfiguration();
      if (!_proxySearch && (_vectorUrl == null || _vectorToken == null)) rethrow;
    }
  }

  Future<void> _loadCachedConfiguration() async {
    _vectorUrl = await _storage.read(key: _vectorUrlStorageKey);
    _vectorToken = await _storage.read(key: _vectorTokenStorageKey);
    _proxySearch = await _storage.read(key: _proxyStorageKey) == 'true';
    _namespace = await _storage.read(key: _namespaceStorageKey) ?? _namespace;
    final cachedKey = (await _storage.read(key: _geminiKeyStorageKey))?.trim();
    _geminiApiKey = (cachedKey == null || cachedKey.isEmpty) ? null : cachedKey;
    final cachedModel =
        (await _storage.read(key: _geminiModelStorageKey))?.trim();
    if (cachedModel != null && cachedModel.isNotEmpty) {
      _geminiModel = cachedModel;
    }
    _configFetchedAt = DateTime.tryParse(
      await _storage.read(key: _configTimeStorageKey) ?? '',
    );
  }

  Future<List<SermonMoment>> searchMoments(
    String query, {
    int topK = 50,
    bool isReformulation = false,
  }) async {
    final result = await searchMomentsWithExpansion(
      query,
      topK: topK,
      isReformulation: isReformulation,
    );
    return result.moments;
  }

  /// Searches using both the raw query and (when available) an LLM-expanded
  /// semantic query in parallel, merging and deduplicating hits by chunk, then
  /// asks the backend to optionally rerank the best candidates. Any rerank
  /// failure keeps the plain vector-score order.
  Future<({List<SermonMoment> moments, String expandedQuery, bool reranked})>
      searchMomentsWithExpansion(
    String query, {
    int topK = 50,
    bool isReformulation = false,
  }) async {
    final base = await _searchMerged(
      query,
      topK: topK,
      isReformulation: isReformulation,
    );
    if (base.moments.length < _minRerankCandidates) {
      return (
        moments: base.moments,
        expandedQuery: base.expandedQuery,
        reranked: false,
      );
    }
    final sorted = [...base.moments]
      ..sort((a, b) => b.score.compareTo(a.score));
    final reordered = await _rerank(query.trim(), sorted);
    return (
      moments: reordered ?? sorted,
      expandedQuery: base.expandedQuery,
      reranked: reordered != null,
    );
  }

  static const _minRerankCandidates = 3;
  static const _rerankCandidates = 20;

  /// Returns [sorted] reordered by the backend reranker, or null when the
  /// reranker is unavailable, disabled, slow, or returned nothing usable.
  Future<List<SermonMoment>?> _rerank(
    String query,
    List<SermonMoment> sorted,
  ) async {
    final head = sorted
        .where((m) => m.chunkId.isNotEmpty)
        .take(_rerankCandidates)
        .toList(growable: false);
    if (head.length < _minRerankCandidates) return null;
    try {
      final response = await _api
          .post('/api/sermon-rag/rerank', data: {
            'query': query,
            'ids': [for (final m in head) m.chunkId],
          })
          .timeout(const Duration(seconds: 4));
      final data = response.data;
      if (data is! Map || data['reranked'] != true || data['order'] is! List) {
        return null;
      }
      final byId = {for (final m in head) m.chunkId: m};
      final ordered = <SermonMoment>[];
      final used = <String>{};
      for (final raw in data['order'] as List) {
        final moment = byId[raw?.toString()];
        if (moment != null && used.add(moment.chunkId)) ordered.add(moment);
      }
      if (ordered.isEmpty) return null;
      for (final m in sorted) {
        final key = m.chunkId.isNotEmpty ? m.chunkId : '${m.videoId}:${m.startSeconds}';
        if (used.add(key)) ordered.add(m);
      }
      return ordered;
    } catch (_) {
      return null;
    }
  }

  Future<({List<SermonMoment> moments, String expandedQuery})> _searchMerged(
    String query, {
    required int topK,
    required bool isReformulation,
  }) async {
    await loadConfiguration();
    final trimmed = query.trim();
    if (trimmed.isEmpty) {
      return (moments: const <SermonMoment>[], expandedQuery: '');
    }

    final rawFuture = _queryVector(
      trimmed,
      topK: topK,
      isExpandedQuery: false,
      isReformulation: isReformulation,
    );
    final expandFuture = _queryExpander.expand(
      trimmed,
      apiKey: _geminiApiKey,
      model: _geminiModel,
    );

    final rawHits = await rawFuture;
    final expanded = await expandFuture;

    if (expanded.isEmpty ||
        expanded.toLowerCase() == trimmed.toLowerCase()) {
      return (moments: rawHits, expandedQuery: trimmed);
    }

    List<SermonMoment> expandedHits = const [];
    try {
      expandedHits = await _queryVector(
        expanded,
        topK: topK,
        isExpandedQuery: true,
        isReformulation: isReformulation,
      );
    } catch (_) {
      // Keep raw hits if the secondary expanded query fails.
      return (moments: rawHits, expandedQuery: trimmed);
    }

    return (
      moments: _mergeHits(rawHits, expandedHits),
      expandedQuery: expanded,
    );
  }

  Future<List<SermonMoment>> _queryVector(
    String queryText, {
    required int topK,
    bool isExpandedQuery = false,
    bool isReformulation = false,
  }) async {
    final sw = Stopwatch()..start();
    final trimmed = queryText.trim();
    final queryLength = trimmed.length;
    final wordCount = trimmed.isEmpty
        ? 0
        : trimmed.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).length;
    final queryType = classifyQueryType(trimmed);

    try {
      final response = _proxySearch
          ? await _api.post('/api/sermon-rag/search', data: {
              'query': queryText,
              'topK': topK,
            })
          : await _vector.post(
        '${_vectorUrl!}/query-data/${Uri.encodeComponent(_namespace)}',
        data: {
          'data': queryText,
          'topK': topK,
          'includeMetadata': true,
          'includeData': true,
          'queryMode': 'HYBRID',
        },
        options: Options(
          headers: {'Authorization': 'Bearer $_vectorToken'},
        ),
      );
      sw.stop();
      final data = Map<String, dynamic>.from(response.data as Map);
      final hits = (data[_proxySearch ? 'results' : 'result'] as List? ?? const [])
          .map((item) =>
              SermonMoment.fromJson(Map<String, dynamic>.from(item as Map)))
          .where((item) => item.videoId.isNotEmpty)
          .toList(growable: false);

      double? topScore;
      double? avgScore;
      if (hits.isNotEmpty) {
        var maxScore = hits.first.score;
        var sumScore = 0.0;
        for (final hit in hits) {
          if (hit.score > maxScore) maxScore = hit.score;
          sumScore += hit.score;
        }
        topScore = maxScore;
        avgScore = sumScore / hits.length;
      }

      _trackVectorSearchSafely(
        status: hits.isEmpty ? 'empty' : 'ok',
        resultCount: hits.length,
        topScore: topScore,
        avgScore: avgScore,
        latencyMs: sw.elapsedMilliseconds,
        queryLength: queryLength,
        wordCount: wordCount,
        queryType: queryType,
        isExpandedQuery: isExpandedQuery,
        isReformulation: isReformulation,
      );
      return hits;
    } catch (e) {
      sw.stop();
      _trackVectorSearchSafely(
        status: _classifyVectorError(e),
        resultCount: 0,
        latencyMs: sw.elapsedMilliseconds,
        queryLength: queryLength,
        wordCount: wordCount,
        queryType: queryType,
        isExpandedQuery: isExpandedQuery,
        isReformulation: isReformulation,
      );
      rethrow;
    }
  }

  static String _classifyVectorError(Object e) {
    if (e is DioException) {
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.error is TimeoutException) {
        return 'timeout';
      }
      if (e.response?.statusCode == 429) {
        return 'rate_limited';
      }
    } else if (e is TimeoutException) {
      return 'timeout';
    }
    return 'error';
  }

  void _trackVectorSearchSafely({
    required String status,
    required int resultCount,
    double? topScore,
    double? avgScore,
    required int latencyMs,
    required int queryLength,
    required int wordCount,
    required String queryType,
    required bool isExpandedQuery,
    required bool isReformulation,
  }) {
    try {
      _analytics.trackVectorSearch(
        featureKey: 'sermon_rag',
        source: 'sermon_moments',
        namespace: _namespace,
        queryMode: 'HYBRID',
        status: status,
        resultCount: resultCount,
        topScore: topScore,
        avgScore: avgScore,
        latencyMs: latencyMs,
        queryLength: queryLength,
        wordCount: wordCount,
        queryType: queryType,
        isExpandedQuery: isExpandedQuery,
        isReformulation: isReformulation,
      );
    } catch (_) {
      // Telemetry failures must never break vector search.
    }
  }

  static List<SermonMoment> _mergeHits(
    List<SermonMoment> rawHits,
    List<SermonMoment> expandedHits,
  ) {
    final merged = <String, SermonMoment>{};
    for (final hit in [...rawHits, ...expandedHits]) {
      final key = hit.chunkId.isNotEmpty
          ? hit.chunkId
          : '${hit.videoId}:${hit.startSeconds}';
      final existing = merged[key];
      if (existing == null || hit.score > existing.score) {
        merged[key] = hit;
      }
    }
    return merged.values.toList(growable: false);
  }
}
