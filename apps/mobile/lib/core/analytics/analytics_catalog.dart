import 'dart:convert';
import 'package:flutter/material.dart';

/// Canonical set of 21 product feature keys tracked by analytics.
const Set<String> kCanonicalFeatureKeys = {
  'video_feed',
  'video_player',
  'shorts',
  'bible_search',
  'bible_reader',
  'bible_study',
  'books',
  'articles',
  'audio_sermons',
  'songs',
  'words_feed',
  'sermon_rag',
  'video_search',
  'watch_plans',
  'playlists',
  'channels',
  'downloads',
  'saved_scriptures',
  'history',
  'settings',
  'help',
};

/// Canonical default values (stringified) for the 16 tracked user settings.
const Map<String, String> kSettingDefaults = {
  'themeMode': 'system',
  'isAmoled': 'false',
  'accentColor': 'blue',
  'appFont': 'Inter',
  'defaultPage': 'feed',
  'primaryBibleVersionId': 'NLT',
  'languages': '["en"]',
  'dailyReminderEnabled': 'false',
  'lockScreenWordFeedEnabled': 'false',
  'lockScreenRefreshIntervalMinutes': '60',
  'videoBackgroundAudioHandoff': 'true',
  'readerFontSize': '17.0',
  'readerFontFamily': 'Playfair',
  'readerLineHeight': '1.65',
  'readerUseSerif': 'true',
  'autoplayEnabled': 'true',
};

/// Route-to-feature mapping and setting value normalization helpers.
class AnalyticsCatalog {
  AnalyticsCatalog._();

  static const List<MapEntry<String, String>> _routeFeaturePrefixes = [
    MapEntry('/bible/search', 'bible_search'),
    MapEntry('/bible', 'bible_reader'),
    MapEntry('/feed', 'video_feed'),
    MapEntry('/watch-plans', 'watch_plans'),
    MapEntry('/watch-later', 'playlists'),
    MapEntry('/watch', 'video_player'),
    MapEntry('/shorts', 'shorts'),
    MapEntry('/books', 'books'),
    MapEntry('/articles', 'articles'),
    MapEntry('/article', 'articles'),
    MapEntry('/audio', 'audio_sermons'),
    MapEntry('/songs', 'songs'),
    MapEntry('/song', 'songs'),
    MapEntry('/words', 'words_feed'),
    MapEntry('/sermon-chat', 'sermon_rag'),
    MapEntry('/sermon-moments', 'sermon_rag'),
    MapEntry('/search', 'video_search'),
    MapEntry('/playlists', 'playlists'),
    MapEntry('/channels', 'channels'),
    MapEntry('/subscriptions', 'channels'),
    MapEntry('/downloads', 'downloads'),
    MapEntry('/saved-scriptures', 'saved_scriptures'),
    MapEntry('/history', 'history'),
    MapEntry('/settings', 'settings'),
    MapEntry('/preferences', 'settings'),
    MapEntry('/help', 'help'),
  ];

  /// Extracts a normalized route path (without query string or fragment).
  static String normalizePath(String route) {
    final trimmed = route.trim();
    if (trimmed.isEmpty) return '/';
    final parsed = Uri.tryParse(trimmed);
    var path = (parsed?.path.isNotEmpty ?? false) ? parsed!.path : trimmed;
    if (!path.startsWith('/')) path = '/$path';
    if (path.length > 1 && path.endsWith('/')) {
      path = path.substring(0, path.length - 1);
    }
    return path.toLowerCase();
  }

  /// Resolves a GoRouter location to its canonical `featureKey`, or `null` for
  /// shell/utility routes without a mapped feature key.
  static String? featureKeyForRoute(String route) {
    final path = normalizePath(route);
    for (final entry in _routeFeaturePrefixes) {
      if (path == entry.key || path.startsWith('${entry.key}/')) {
        return entry.value;
      }
    }
    return null;
  }

  /// Returns a stable screen name for a route (canonical feature key when
  /// available, otherwise the leading path segment).
  static String screenNameForRoute(String route) {
    final featureKey = featureKeyForRoute(route);
    if (featureKey != null) return featureKey;
    final path = normalizePath(route);
    if (path == '/') return 'root';
    final segment = path.substring(1).split('/').first;
    return segment.isEmpty ? 'root' : segment.replaceAll('-', '_');
  }

  /// Serializes any setting value into the canonical string representation
  /// used for comparisons against [kSettingDefaults] and analytics payloads.
  static String serializeSettingValue(Object? value) {
    if (value == null) return '';
    if (value is bool) return value ? 'true' : 'false';
    if (value is ThemeMode) return value.name;
    if (value is List) {
      return jsonEncode(
        value
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty)
            .toList(growable: false),
      );
    }
    return value.toString();
  }
}
