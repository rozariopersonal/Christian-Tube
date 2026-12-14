import 'package:dio/dio.dart';

/// Expands short or conceptual sermon search queries into natural spoken
/// sermon phrases and biblical references using Gemini.
class QueryExpander {
  QueryExpander({
    Dio? dio,
    Duration timeout = const Duration(milliseconds: 3500),
    int maxCacheEntries = 50,
  })  : _dio = dio ??
            Dio(BaseOptions(
              connectTimeout: timeout,
              receiveTimeout: timeout,
              sendTimeout: timeout,
            )),
        _maxCacheEntries = maxCacheEntries;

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
  final Map<String, String> _cache = <String, String>{};

  /// Returns an expanded query string, or [query] unchanged if expansion is
  /// skipped, unavailable, times out, or fails.
  Future<String> expand(
    String query, {
    required String? apiKey,
    required String model,
  }) async {
    final trimmed = query.trim();
    final key = apiKey?.trim() ?? '';
    if (trimmed.isEmpty || key.isEmpty || trimmed.length >= 120) {
      return trimmed;
    }

    final cacheKey = '${model.trim()}::${trimmed.toLowerCase()}';
    final cached = _cache[cacheKey];
    if (cached != null) return cached;

    final resolvedModel =
        model.trim().isEmpty ? fallbackModels.first : model.trim();
    final candidates = <String>[
      resolvedModel,
      for (final m in fallbackModels)
        if (m != resolvedModel) m,
    ];

    for (final candidate in candidates) {
      final expanded = await _tryExpand(trimmed, key: key, model: candidate);
      if (expanded != null) {
        _putCache(cacheKey, expanded);
        return expanded;
      }
    }
    return trimmed;
  }

  Future<String?> _tryExpand(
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
      return text.isEmpty ? null : text;
    } catch (_) {
      return null;
    }
  }

  void _putCache(String key, String value) {
    if (_cache.length >= _maxCacheEntries) {
      _cache.remove(_cache.keys.first);
    }
    _cache[key] = value;
  }
}
