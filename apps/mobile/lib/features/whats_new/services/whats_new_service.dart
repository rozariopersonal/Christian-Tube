import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/api/github_data_service.dart';
import '../../../core/utils/app_version.dart';
import '../models/whats_new_models.dart';
import 'whats_new_range.dart';

/// Fetches and caches `whats_new.json` from the releases repository.
class WhatsNewService {
  static const String _cacheKey = 'whats_new_cached_json';

  final SharedPreferences _prefs;
  final http.Client _client;
  final Future<String> Function() _loadBundled;

  WhatsNewService(
    this._prefs, {
    http.Client? client,
    Future<String> Function()? loadBundled,
  })  : _client = client ?? http.Client(),
        _loadBundled = loadBundled ??
            (() => rootBundle.loadString('assets/whats_new_history.json'));

  List<WhatsNewRelease> _parse(String? raw) {
    if (raw == null || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic> || decoded['releases'] is! List) {
        return const [];
      }
      return (decoded['releases'] as List)
          .whereType<Map<String, dynamic>>()
          .map(WhatsNewRelease.fromJson)
          .toList(growable: false);
    } catch (_) {
      return const [];
    }
  }

  Future<List<WhatsNewRelease>> _releases() async {
    try {
      final bundled = _parse(await _loadBundled());
      if (bundled.isNotEmpty) return bundled;
    } catch (_) {
      // Older builds may not have bundled history.
    }
    String? raw = await _fetchRemote();
    if (_parse(raw).isNotEmpty && raw != null) {
      await _prefs.setString(_cacheKey, raw);
    } else {
      raw = _prefs.getString(_cacheKey);
    }
    return _parse(raw);
  }

  /// Returns the exact version, or the most recent entry when no version is given.
  Future<WhatsNewRelease?> fetchRelease({String? version}) async {
    final releases = await _releases();
    if (version == null) return releases.isEmpty ? null : releases.first;
    final target = AppVersion.parse(version);
    if (target == null) return null;
    for (final release in releases) {
      if (AppVersion.parse(release.version)?.compareTo(target) == 0) {
        return release;
      }
    }
    return null;
  }

  Future<WhatsNewRelease?> fetchUpdates({
    required String previousVersion,
    required String currentVersion,
  }) async =>
      whatsNewRange(
        await _releases(),
        previousVersion: previousVersion,
        currentVersion: currentVersion,
      );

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
