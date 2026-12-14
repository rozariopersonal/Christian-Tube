import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/api/github_data_service.dart';
import '../models/whats_new_models.dart';

/// Fetches and caches `whats_new.json` from the releases repository.
class WhatsNewService {
  static const String _cacheKey = 'whats_new_cached_json';

  final SharedPreferences _prefs;
  final http.Client _client;

  WhatsNewService(this._prefs, {http.Client? client})
      : _client = client ?? http.Client();

  /// Returns the [WhatsNewRelease] matching [version], or the latest entry if
  /// [version] is null. Falls back to the cached payload when offline.
  Future<WhatsNewRelease?> fetchRelease({String? version}) async {
    String? raw = await _fetchRemote();
    if (raw != null) {
      await _prefs.setString(_cacheKey, raw);
    } else {
      raw = _prefs.getString(_cacheKey);
    }
    if (raw == null || raw.isEmpty) return null;

    final decoded = jsonDecode(raw);
    if (decoded is! Map<String, dynamic>) return null;
    final releases = decoded['releases'];
    if (releases is! List || releases.isEmpty) return null;

    final parsed = releases
        .whereType<Map<String, dynamic>>()
        .map(WhatsNewRelease.fromJson)
        .toList(growable: false);
    if (parsed.isEmpty) return null;

    if (version != null && version.trim().isNotEmpty) {
      final normalized = _normalizeVersion(version);
      for (final r in parsed) {
        if (_normalizeVersion(r.version) == normalized) return r;
      }
    }
    return parsed.first;
  }

  static String _normalizeVersion(String raw) =>
      raw.trim().replaceFirst(RegExp(r'^v', caseSensitive: false), '');

  Future<String?> _fetchRemote() async {
    for (final url in GitHubDataService.whatsNewUrls()) {
      try {
        final response = await _client
            .get(Uri.parse(url))
            .timeout(const Duration(seconds: 6));
        if (response.statusCode == 200 && response.body.isNotEmpty) {
          return response.body;
        }
      } catch (_) {
        // Try next CDN/raw fallback URL.
      }
    }
    return null;
  }
}
