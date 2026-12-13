import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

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
  })  : _api = apiDio ?? ApiClient().dio,
        _vector = vectorDio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
            )),
        _storage = storage ?? const FlutterSecureStorage(),
        _queryExpander = queryExpander ?? QueryExpander();

  final FlutterSecureStorage _storage;
  final QueryExpander _queryExpander;
  static const _vectorUrlStorageKey = 'sermon_rag_upstash_url';
  static const _vectorTokenStorageKey = 'sermon_rag_upstash_read_token';
  static const _namespaceStorageKey = 'sermon_rag_upstash_namespace';
  static const _geminiKeyStorageKey = 'sermon_rag_gemini_api_key';
  static const _geminiModelStorageKey = 'sermon_rag_gemini_model';
  static const _configTimeStorageKey = 'sermon_rag_config_time';
  final Dio _api;
  final Dio _vector;
  String? _vectorUrl;
  String? _vectorToken;
  String _namespace = 'video-chunks';
  String? _geminiApiKey;
  String _geminiModel = 'gemini-2.5-flash';
  DateTime? _configFetchedAt;

  Future<void> loadConfiguration({bool forceRefresh = false}) async {
    final now = DateTime.now();
    if (!forceRefresh &&
        _vectorUrl != null &&
        _vectorToken != null &&
        _geminiApiKey != null &&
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
      if (vectorUrl.isEmpty || vectorToken.isEmpty) {
        throw StateError('Moment search is not configured.');
      }
      _vectorUrl = vectorUrl.replaceAll(RegExp(r'/+$'), '');
      _vectorToken = vectorToken;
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
        _storage.write(key: _vectorTokenStorageKey, value: _vectorToken),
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
      if (_vectorUrl == null || _vectorToken == null) rethrow;
    }
  }

  Future<void> _loadCachedConfiguration() async {
    _vectorUrl = await _storage.read(key: _vectorUrlStorageKey);
    _vectorToken = await _storage.read(key: _vectorTokenStorageKey);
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
  }) async {
    final result = await searchMomentsWithExpansion(query, topK: topK);
    return result.moments;
  }

  /// Searches using both the raw query and (when available) an LLM-expanded
  /// semantic query in parallel, merging and deduplicating hits by chunk.
  Future<({List<SermonMoment> moments, String expandedQuery})>
      searchMomentsWithExpansion(String query, {int topK = 50}) async {
    await loadConfiguration();
    final trimmed = query.trim();
    if (trimmed.isEmpty) {
      return (moments: const <SermonMoment>[], expandedQuery: '');
    }

    final rawFuture = _queryVector(trimmed, topK: topK);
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
      expandedHits = await _queryVector(expanded, topK: topK);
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
  }) async {
    final response = await _vector.post(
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
    final data = Map<String, dynamic>.from(response.data as Map);
    return (data['result'] as List? ?? const [])
        .map((item) =>
            SermonMoment.fromJson(Map<String, dynamic>.from(item as Map)))
        .where((item) => item.videoId.isNotEmpty)
        .toList(growable: false);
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