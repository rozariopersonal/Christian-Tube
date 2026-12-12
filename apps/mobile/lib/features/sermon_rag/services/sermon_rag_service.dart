import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../core/api/api_client.dart';
import '../models/sermon_rag_models.dart';

String? geminiTextDeltaFromSseLine(String line) {
  if (!line.startsWith('data:')) return null;
  final payload = line.substring(5).trim();
  if (payload.isEmpty || payload == '[DONE]') return null;
  try {
    final decoded = jsonDecode(payload) as Map<String, dynamic>;
    final delta = decoded['delta'];
    if (decoded['event_type'] != 'step.delta' ||
        delta is! Map ||
        delta['type'] != 'text') {
      return null;
    }
    final text = delta['text'];
    return text is String && text.isNotEmpty ? text : null;
  } on FormatException {
    return null;
  } on TypeError {
    return null;
  }
}

class SermonRagService {
  SermonRagService({
    Dio? apiDio,
    Dio? geminiDio,
    Dio? vectorDio,
    FlutterSecureStorage? storage,
  })  : _api = apiDio ?? ApiClient().dio,
        _gemini = geminiDio ??
            Dio(BaseOptions(
              baseUrl: 'https://generativelanguage.googleapis.com',
              connectTimeout: const Duration(seconds: 20),
              receiveTimeout: const Duration(minutes: 2),
            )),
        _vector = vectorDio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
            )),
        _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;
  static const _apiKeyStorageKey = 'sermon_rag_gemini_key';
  static const _modelStorageKey = 'sermon_rag_gemini_model';
  static const _vectorUrlStorageKey = 'sermon_rag_upstash_url';
  static const _vectorTokenStorageKey = 'sermon_rag_upstash_read_token';
  static const _namespaceStorageKey = 'sermon_rag_upstash_namespace';
  static const _configTimeStorageKey = 'sermon_rag_config_time';
  final Dio _api;
  final Dio _gemini;
  final Dio _vector;
  String? _key;
  String _model = 'gemini-3.8-flash';
  String? _vectorUrl;
  String? _vectorToken;
  String _namespace = 'video-chunks';
  DateTime? _configFetchedAt;
  CancelToken? _activeRequest;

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
      _model = (data['model'] ?? 'gemini-3.8-flash').toString();
      final key = (data['geminiApiKey'] ?? '').toString().trim();
      _key = key.isEmpty ? null : key;
      _configFetchedAt = now;
      await Future.wait([
        _storage.write(key: _vectorUrlStorageKey, value: _vectorUrl),
        _storage.write(key: _vectorTokenStorageKey, value: _vectorToken),
        _storage.write(key: _namespaceStorageKey, value: _namespace),
        _storage.write(key: _modelStorageKey, value: _model),
        _storage.write(
            key: _configTimeStorageKey, value: now.toIso8601String()),
        if (_key == null)
          _storage.delete(key: _apiKeyStorageKey)
        else
          _storage.write(key: _apiKeyStorageKey, value: _key!),
      ]);
    } catch (_) {
      await _loadCachedConfiguration();
      if (_vectorUrl == null || _vectorToken == null) rethrow;
    }
  }

  Future<void> _loadCachedConfiguration() async {
    _key = await _storage.read(key: _apiKeyStorageKey);
    _model = await _storage.read(key: _modelStorageKey) ?? _model;
    _vectorUrl = await _storage.read(key: _vectorUrlStorageKey);
    _vectorToken = await _storage.read(key: _vectorTokenStorageKey);
    _namespace = await _storage.read(key: _namespaceStorageKey) ?? _namespace;
    _configFetchedAt = DateTime.tryParse(
      await _storage.read(key: _configTimeStorageKey) ?? '',
    );
  }

  Future<List<SermonMoment>> searchMoments(String query) async {
    await loadConfiguration();
    final response = await _vector.post(
      '${_vectorUrl!}/query-data/${Uri.encodeComponent(_namespace)}',
      data: {
        'data': query,
        'topK': 12,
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

  Stream<String> answer(
    String question,
    List<SermonMoment> sources,
    List<SermonChatMessage> history,
  ) async* {
    var key = _key;
    var model = _model;
    try {
      await loadConfiguration();
      key = _key;
      model = _model;
    } catch (_) {
      // Use the previously issued device key if config refresh is temporarily unavailable.
      key ??= await _storage.read(key: _apiKeyStorageKey);
    }
    if (key == null || key.isEmpty)
      throw StateError('Gemini key is unavailable.');

    final sourceText = sources.asMap().entries.map((entry) {
      final n = entry.key + 1;
      final source = entry.value;
      return '[S$n] ${source.title} — ${source.channelName} at ${source.timestamp}\n${source.quote}';
    }).join('\n\n');
    final conversation =
        history.where((message) => message.text.isNotEmpty).toList();
    final previousTurns = conversation.length <= 1
        ? ''
        : conversation
            .take(conversation.length - 1)
            .toList()
            .reversed
            .take(10)
            .toList()
            .reversed
            .map((message) =>
                '${message.role == 'user' ? 'User' : 'Assistant'}: ${message.text}')
            .join('\n');
    final prompt =
        '''You answer questions about sermon videos using only the supplied transcript excerpts. If evidence is insufficient, say so. Cite every factual claim with source labels such as [S1]. Never invent a timestamp or quotation.

Previous conversation:
$previousTurns

Transcript excerpts:
$sourceText

Question: $question''';
    final cancelToken = CancelToken();
    _activeRequest = cancelToken;
    try {
      final response = await _gemini.post<ResponseBody>(
        '/v1beta/interactions',
        data: {
          'model': model,
          'input': prompt,
          'stream': true,
          'store': false,
        },
        options: Options(
          responseType: ResponseType.stream,
          headers: {'x-goog-api-key': key},
        ),
        cancelToken: cancelToken,
      );
      final stream = response.data?.stream;
      if (stream == null)
        throw StateError('Gemini returned an empty response.');
      await for (final line in stream
          .cast<List<int>>()
          .transform(utf8.decoder)
          .transform(const LineSplitter())) {
        final text = geminiTextDeltaFromSseLine(line);
        if (text != null) yield text;
      }
    } finally {
      if (identical(_activeRequest, cancelToken)) _activeRequest = null;
    }
  }

  void cancelResponse() {
    _activeRequest?.cancel('Chat request cancelled');
    _activeRequest = null;
  }
}

