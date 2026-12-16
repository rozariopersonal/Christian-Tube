import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/video.dart';

/// The Android action callback and the visible app can run in separate Dart
/// engines. Separate keys avoid concurrent read/modify/write of one big list.
class NotificationWatchLaterStore {
  static String _prefix(String instanceId, String accountId) =>
      'pending_watch_later_notification_v1_${Uri.encodeComponent(instanceId)}:${Uri.encodeComponent(accountId)}:';

  Future<void> enqueue({
    required String instanceId,
    required String accountId,
    required Video video,
    int? notificationId,
  }) async {
    if (instanceId.isEmpty || accountId.isEmpty || video.id.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final key = '${_prefix(instanceId, accountId)}${Uri.encodeComponent(video.id)}';
    final raw = jsonEncode({'video': video.toJson(), 'notificationId': notificationId});
    if (!await prefs.setString(key, raw)) {
      throw StateError('Could not save pending Watch Later action');
    }
  }

  Future<void> replay({
    required String instanceId,
    required String accountId,
    required bool Function() isCurrentAccount,
    required Future<bool> Function(Video) save,
    required Future<bool> Function(String) markRead,
    required Future<void> Function(int) dismiss,
  }) async {
    if (instanceId.isEmpty || accountId.isEmpty || !isCurrentAccount()) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final prefix = _prefix(instanceId, accountId);
    final keys = prefs.getKeys().where((key) => key.startsWith(prefix)).toList();

    for (final key in keys) {
      if (!isCurrentAccount()) return;
      final raw = prefs.getString(key);
      if (raw == null) continue;
      final Video video;
      final int? notificationId;
      try {
        final data = jsonDecode(raw) as Map<String, dynamic>;
        video = Video.fromJson(data['video'] as Map<String, dynamic>);
        notificationId = (data['notificationId'] as num?)?.toInt();
      } on Object {
        await prefs.remove(key);
        continue;
      }
      if (video.id.isEmpty) {
        await prefs.remove(key);
        continue;
      }
      if (!await save(video)) continue;
      if (!isCurrentAccount()) return;
      if (!await markRead(video.id)) continue;
      if (!isCurrentAccount()) return;
      if (notificationId != null) await dismiss(notificationId);
      // Do not drop a newer tap that was persisted during this replay.
      await prefs.reload();
      if (prefs.getString(key) == raw) await prefs.remove(key);
    }
  }
}
