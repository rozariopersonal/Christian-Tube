import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'content_notice.dart';

/// Separate storage keys avoid shared read/modify/write between FCM and UI isolates.
class PendingContentNotices {
  static final _prefs = SharedPreferencesAsync();
  static String _prefix(String scope) => 'content_notice:${Uri.encodeComponent(scope)}:';

  static Future<void> write(String scope, ContentNotice notice, {bool read = false}) =>
      _prefs.setString(
        '${_prefix(scope)}${Uri.encodeComponent(notice.id)}:${read ? 'read' : 'delivery'}',
        jsonEncode(notice.toJson()),
      );

  static Future<void> drain(
    String scope,
    Future<bool> Function(ContentNotice notice, bool read) consume,
  ) async {
    final prefix = _prefix(scope);
    for (final key in (await _prefs.getKeys()).where((key) => key.startsWith(prefix))) {
      final raw = await _prefs.getString(key);
      if (raw == null) continue;
      ContentNotice? notice;
      try {
        final data = jsonDecode(raw);
        if (data is Map<String, dynamic>) notice = ContentNotice.parse(data);
      } on FormatException {
        // Ignore unusable local data.
      }
      if (notice == null || await consume(notice, key.endsWith(':read'))) {
        await _prefs.remove(key);
      }
    }
  }
}
