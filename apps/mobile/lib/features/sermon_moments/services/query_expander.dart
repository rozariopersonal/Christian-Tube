import 'dart:async';

import 'package:dio/dio.dart';

import '../../../core/analytics/analytics_service.dart';

typedef LlmTelemetryCallback = void Function(Map<String, dynamic> event);

class _ExpandAttemptResult {
  final String? text;
  final int? promptTokens;
  final int? completionTokens;
  final int? totalTokens;
  final String status;
  final String? errorCode;

  const _ExpandAttemptResult({
    this.text,
    this.promptTokens,
    this.completionTokens,
    this.totalTokens,
    required this.status,
    this.errorCode,
  });
}

/// Expands short or conceptual sermon search queries into natural spoken
/// sermon phrases and biblical references using Gemini.
class QueryExpander {
  QueryExpander({
    Dio? dio,
    Duration timeout = const Duration(milliseconds: 3500),
    int maxCacheEntries = 50,
    LlmTelemetryCallback? onLlmTelemetry,
  })  : _dio = dio ??
            Dio(BaseOptions(
              connectTimeout: timeout,
              receiveTimeout: timeout,
              sendTimeout: timeout,
            )),
        _maxCacheEntries = maxCacheEntries,
        _onLlmTelemetry = onLlmTelemetry ?? _defaultLlmTelemetry;

  static const _systemPrompt =
      'You expand a user\'s search query for Christian sermon transcripts into '
      'spoken sermon phrases and Bible references.\n'
      'Output 25-45 words of natural phrases, verses, and concepts a preacher '
      'actually speaks when teaching on this topic (e.g. for "sermon on the '
      'mount": "Matthew 5 6 7 Beatitudes blessed are the poor in spirit meek '
      'peacemakers salt of the earth light of the world turn the other cheek '
      'love your enemies Lord\'s Prayer do not judge narrow gate").\n\n'
      'Rules:\n'
      '- Output ONLY the search words/phrases. No meta-words ("sermon", '
      '"exploring", "message about"), no labels, no quotes.\n'
      '- If the query is an exact Bible reference ("John 3:16"), a person\'s '
      'name, or gibberish ("asdfghjkl"), return it UNCHANGED.';

  static const List<String> fallbackModels = [
    'gemini-2.5-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
  ];

  final Dio _dio;
  final int _maxCacheEntries;
  final LlmTelemetryCallback _onLlmTelemetry;
  final Map<String, String> _cache = <String, String>{};

  static void _defaultLlmTelemetry(Map<String, dynamic> event) {
    AnalyticsService.instance.trackLlmCall(
      featureKey: event['featureKey'] as String,
      provider: event['provider'] as String,
      model: event['model'] as String,
      operation: event['operation'] as String,
      status: event['status'] as String,
      latencyMs: event['latencyMs'] as int,
      fallbackAttempts: event['fallbackAttempts'] as int? ?? 0,
      promptTokens: event['promptTokens'] as int?,
      completionTokens: event['completionTokens'] as int?,
      totalTokens: event['totalTokens'] as int?,
      inputLength: event['inputLength'] as int,
      outputLength: event['outputLength'] as int,
      changedQuery: event['changedQuery'] as bool,
      errorCode: event['errorCode'] as String?,
    );
  }

  /// Returns an expanded query string, or [query] unchanged if expansion is
  /// skipped, unavailable, times out, or fails.
  Future<String> expand(
    String query, {
    required String? apiKey,
    required String model,
  }) async {
    final sw = Stopwatch()..start();
    final trimmed = query.trim();
    final key = apiKey?.trim() ?? '';
    final resolvedModel =
        model.trim().isEmpty ? fallbackModels.first : model.trim();

    if (trimmed.isEmpty || key.isEmpty || trimmed.length >= 120) {
      sw.stop();
      _emitTelemetry(
        model: resolvedModel,
        status: 'skipped',
        latencyMs: sw.elapsedMilliseconds,
        fallbackAttempts: 0,
        inputLength: trimmed.length,
        outputLength: 0,
        changedQuery: false,
      );
      return trimmed;
    }

    final cacheKey = '${model.trim()}::${trimmed.toLowerCase()}';
    final cached = _cache[cacheKey];
    if (cached != null) {
      sw.stop();
      _emitTelemetry(
        model: resolvedModel,
        status: 'cache_hit',
        latencyMs: sw.elapsedMilliseconds,
        fallbackAttempts: 0,
        inputLength: trimmed.length,
        outputLength: cached.length,
        changedQuery: cached.toLowerCase() != trimmed.toLowerCase(),
      );
      return cached;
    }

    final candidates = <String>[
      resolvedModel,
      for (final m in fallbackModels)
        if (m != resolvedModel) m,
    ];

    var lastStatus = 'error';
    String? lastErrorCode;
    var lastModel = resolvedModel;

    for (var i = 0; i < candidates.length; i++) {
      final candidate = candidates[i];
      lastModel = candidate;
      final attempt = await _tryExpand(trimmed, key: key, model: candidate);
      final expanded = attempt.text;
      if (expanded != null) {
        sw.stop();
        _putCache(cacheKey, expanded);
        _emitTelemetry(
          model: candidate,
          status: 'ok',
          latencyMs: sw.elapsedMilliseconds,
          fallbackAttempts: i,
          promptTokens: attempt.promptTokens,
          completionTokens: attempt.completionTokens,
          totalTokens: attempt.totalTokens,
          inputLength: trimmed.length,
          outputLength: expanded.length,
          changedQuery: expanded.toLowerCase() != trimmed.toLowerCase(),
        );
        return expanded;
      }
      lastStatus = attempt.status;
      lastErrorCode = attempt.errorCode;
    }

    sw.stop();
    _emitTelemetry(
      model: lastModel,
      status: lastStatus,
      latencyMs: sw.elapsedMilliseconds,
      fallbackAttempts: candidates.length - 1,
      inputLength: trimmed.length,
      outputLength: 0,
      changedQuery: false,
      errorCode: lastErrorCode,
    );
    return trimmed;
  }

  Future<_ExpandAttemptResult> _tryExpand(
    String trimmed, {
    required String key,
    required String model,
  }) async {
    try {
      final generationConfig = <String, dynamic>{
        'temperature': 0.1,
        'maxOutputTokens': 90,
      };
      if (model.contains('2.5')) {
        generationConfig['thinkingConfig'] = {'thinkingBudget': 0};
      }

      final response = await _dio.post(
        'https://generativelanguage.googleapis.com/v1beta/models/'
        '${Uri.encodeComponent(model)}:generateContent',
        queryParameters: {'key': key},
        data: {
          'systemInstruction': {
            'parts': [
              {'text': _systemPrompt}
            ],
          },
          'contents': [
            {
              'role': 'user',
              'parts': [
                {'text': trimmed}
              ],
            }
          ],
          'generationConfig': generationConfig,
        },
      );

      final data = response.data is Map
          ? Map<String, dynamic>.from(response.data as Map)
          : const <String, dynamic>{};
      final usageRaw = data['usageMetadata'];
      final usage =
          usageRaw is Map ? Map<String, dynamic>.from(usageRaw) : null;
      final promptTokens = (usage?['promptTokenCount'] as num?)?.toInt();
      final completionTokens =
          (usage?['candidatesTokenCount'] as num?)?.toInt();
      final totalTokens = (usage?['totalTokenCount'] as num?)?.toInt();

      final candidates = data['candidates'] as List? ?? const [];
      final first = candidates.isNotEmpty && candidates.first is Map
          ? Map<String, dynamic>.from(candidates.first as Map)
          : const <String, dynamic>{};
      final content = first['content'] is Map
          ? Map<String, dynamic>.from(first['content'] as Map)
          : const <String, dynamic>{};
      final parts = content['parts'] as List? ?? const [];
      final text = parts.isNotEmpty && parts.first is Map
          ? ((parts.first as Map)['text'] ?? '').toString().trim()
          : '';
      if (text.isEmpty) {
        return _ExpandAttemptResult(
          promptTokens: promptTokens,
          completionTokens: completionTokens,
          totalTokens: totalTokens,
          status: 'error',
          errorCode: 'empty_response',
        );
      }
      return _ExpandAttemptResult(
        text: text,
        promptTokens: promptTokens,
        completionTokens: completionTokens,
        totalTokens: totalTokens,
        status: 'ok',
      );
    } on DioException catch (e) {
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.error is TimeoutException) {
        return _ExpandAttemptResult(
          status: 'timeout',
          errorCode: e.error is TimeoutException ? 'timeout' : e.type.name,
        );
      }
      final statusCode = e.response?.statusCode;
      if (statusCode == 429) {
        return const _ExpandAttemptResult(
          status: 'rate_limited',
          errorCode: 'http_429',
        );
      }
      return _ExpandAttemptResult(
        status: 'error',
        errorCode: statusCode != null ? 'http_$statusCode' : e.type.name,
      );
    } on TimeoutException {
      return const _ExpandAttemptResult(
        status: 'timeout',
        errorCode: 'timeout',
      );
    } catch (_) {
      return const _ExpandAttemptResult(
        status: 'error',
        errorCode: 'unexpected_error',
      );
    }
  }

  void _emitTelemetry({
    required String model,
    required String status,
    required int latencyMs,
    required int fallbackAttempts,
    int? promptTokens,
    int? completionTokens,
    int? totalTokens,
    required int inputLength,
    required int outputLength,
    required bool changedQuery,
    String? errorCode,
  }) {
    try {
      _onLlmTelemetry(<String, dynamic>{
        'featureKey': 'sermon_rag',
        'provider': 'gemini',
        'model': model,
        'operation': 'query_expansion',
        'status': status,
        'latencyMs': latencyMs,
        'fallbackAttempts': fallbackAttempts,
        if (promptTokens != null) 'promptTokens': promptTokens,
        if (completionTokens != null) 'completionTokens': completionTokens,
        if (totalTokens != null) 'totalTokens': totalTokens,
        'inputLength': inputLength,
        'outputLength': outputLength,
        'changedQuery': changedQuery,
        if (errorCode != null) 'errorCode': errorCode,
      });
    } catch (_) {
      // Telemetry failures must never break query expansion.
    }
  }

  void _putCache(String key, String value) {
    if (_cache.length >= _maxCacheEntries) {
      _cache.remove(_cache.keys.first);
    }
    _cache[key] = value;
  }
}
