import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../core/api/api_client.dart';
import '../models/sermon_rag_models.dart';

/// Searches sermon transcript moments through the vector index.
class SermonRagService {
  SermonRagService({
    Dio? apiDio,
    Dio? vectorDio,
    FlutterSecureStorage? storage,
  })  : _api = apiDio ?? ApiClient().dio,
        _vector = vectorDio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
            )),
        _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;
  static const _vectorUrlStorageKey = 'sermon_rag_upstash_url';
  static const _vectorTokenStorageKey = 'sermon_rag_upstash_read_token';
  static const _namespaceStorageKey = 'sermon_rag_upstash_namespace';
  static const _configTimeStorageKey = 'sermon_rag_config_time';
  final Dio _api;
  final Dio _vector;
  String? _vectorUrl;
  String? _vectorToken;
  String _namespace = 'video-chunks';
  DateTime? _configFetchedAt;

  Future<void> loadConfiguration({bool forceRefresh = false}) async {
    final now = DateTime.now();
    if (!forceRefresh &&
        _vectorUrl != null &&
        _vectorToken != null &&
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
      _configFetchedAt = now;
      await Future.wait([
        _storage.write(key: _vectorUrlStorageKey, value: _vectorUrl),
        _storage.write(key: _vectorTokenStorageKey, value: _vectorToken),
        _storage.write(key: _namespaceStorageKey, value: _namespace),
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
    _configFetchedAt = DateTime.tryParse(
      await _storage.read(key: _configTimeStorageKey) ?? '',
    );
  }

  Future<List<SermonMoment>> searchMoments(String query, {int topK = 30}) async {
    await loadConfiguration();
    final response = await _vector.post(
      '${_vectorUrl!}/query-data/${Uri.encodeComponent(_namespace)}',
      data: {
        'data': query,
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
}