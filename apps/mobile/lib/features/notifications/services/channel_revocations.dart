import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/config/app_config.dart';

/// Device catalog invalidation is independent of a user's notification read state.
class ChannelRevocations extends ChangeNotifier {
  ChannelRevocations();
  static final instance = ChannelRevocations();

  final _dates = <String, DateTime>{};
  Future<void> _queue = Future.value();
  int revision = 0;
  String? lastChannelId;

  String get _key => 'ct_channel_revocations:${AppConfig.instanceId}';
  bool invalidates(String id, DateTime date) {
    final removed = _dates[id];
    return removed != null && !date.isAfter(removed);
  }

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null) return;
    Object? snapshot;
    try {
      snapshot = jsonDecode(raw);
    } on FormatException {
      return;
    }
    if (snapshot is! Map) return;
    for (final entry in snapshot.entries) {
      final id = entry.key;
      final date = DateTime.tryParse(entry.value.toString());
      if (id is String && date != null && !invalidates(id, date)) {
        _dates[id] = date;
      }
    }
  }

  Future<void> apply(String id, DateTime removedAt) {
    final task = _queue.then((_) async {
      await load();
      if (invalidates(id, removedAt)) return;
      final prefs = await SharedPreferences.getInstance();
      _dates[id] = removedAt;
      lastChannelId = id;
      revision++;
      notifyListeners();
      try {
        for (final key in prefs.getKeys().where((key) =>
            key == 'ct_cached_home_feed' ||
            key.startsWith('ct_cached_community_shorts'))) {
          final raw = prefs.getString(key);
          if (raw == null) continue;
          try {
            final items = jsonDecode(raw);
            if (items is! List) continue;
            final retained = items.where((item) => item is! Map ||
                (item['channelId'] != id && item['channel_id'] != id)).toList();
            if (retained.length != items.length &&
                !await prefs.setString(key, jsonEncode(retained))) {
              throw StateError('Could not save filtered catalog cache');
            }
          } on FormatException {
            // Invalid cache is already ignored by feed loaders.
          }
        }
        if (!await prefs.setString(_key, jsonEncode(
          _dates.map((key, value) => MapEntry(key, value.toUtc().toIso8601String())),
        ))) {
          throw StateError('Could not save processed channel revocations');
        }
      } catch (_) {
        _dates.remove(id);
        rethrow;
      }
    });
    _queue = task.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return task;
  }
}
