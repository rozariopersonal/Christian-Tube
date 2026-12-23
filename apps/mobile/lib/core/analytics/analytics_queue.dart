import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'analytics_event.dart';

/// Offline-first `SharedPreferences`-backed JSON ring buffer for analytics events.
class AnalyticsQueue {
  static const String storageKey = 'ct_analytics_queue_v1';
  static const int maxEvents = 500;

  final SharedPreferences? _prefsOverride;
  final List<AnalyticsEvent> _events = <AnalyticsEvent>[];
  bool _loaded = false;
  Future<void> _opChain = Future<void>.value();

  AnalyticsQueue({SharedPreferences? prefsOverride})
      : _prefsOverride = prefsOverride;

  int get length => _events.length;

  Future<SharedPreferences> _getPrefs() async {
    return _prefsOverride ?? await SharedPreferences.getInstance();
  }

  Future<T> _serialized<T>(Future<T> Function() action) {
    final next = _opChain.then((_) => action());
    _opChain = next.then((_) {}, onError: (_) {});
    return next;
  }

  Future<void> load() {
    return _serialized(_loadInternal);
  }

  Future<void> _loadInternal() async {
    if (_loaded) return;
    _loaded = true;
    try {
      final prefs = await _getPrefs();
      final raw = prefs.getString(storageKey);
      if (raw == null || raw.isEmpty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! List) return;
      final loaded = <AnalyticsEvent>[];
      for (final item in decoded) {
        if (item is Map) {
          loaded.add(
            AnalyticsEvent.fromJson(Map<String, dynamic>.from(item)),
          );
        }
      }
      if (_events.isNotEmpty) {
        loaded.addAll(_events);
      }
      _events
        ..clear()
        ..addAll(loaded);
      if (_events.length > maxEvents) {
        _events.removeRange(0, _events.length - maxEvents);
      }
    } catch (e) {
      debugPrint('AnalyticsQueue load error: $e');
    }
  }

  Future<void> enqueue(AnalyticsEvent event) {
    _events.add(event);
    if (_events.length > maxEvents) {
      _events.removeRange(0, _events.length - maxEvents);
    }
    return _serialized(() async {
      await _loadInternal();
      await _persist();
    });
  }

  List<AnalyticsEvent> peekBatch(int maxCount) {
    if (maxCount <= 0 || _events.isEmpty) return const <AnalyticsEvent>[];
    final takeCount = maxCount < _events.length ? maxCount : _events.length;
    return List<AnalyticsEvent>.unmodifiable(_events.take(takeCount));
  }

  Future<void> acknowledge(int count) {
    if (count > 0 && _events.isNotEmpty) {
      final removeCount = count.clamp(0, _events.length);
      _events.removeRange(0, removeCount);
    }
    return _serialized(() async {
      await _loadInternal();
      await _persist();
    });
  }

  /// Removes only the events that were actually sent, even if the ring buffer
  /// evicted older events while the request was in flight.
  Future<void> acknowledgeEvents(List<AnalyticsEvent> events) {
    final sent = Set<AnalyticsEvent>.identity()..addAll(events);
    _events.removeWhere(sent.contains);
    return _serialized(() async {
      await _loadInternal();
      await _persist();
    });
  }

  Future<void> clear() {
    return _serialized(() async {
      _loaded = true;
      _events.clear();
      try {
        final prefs = await _getPrefs();
        await prefs.remove(storageKey);
      } catch (e) {
        debugPrint('AnalyticsQueue clear error: $e');
      }
    });
  }

  Future<void> _persist() async {
    try {
      final prefs = await _getPrefs();
      if (_events.isEmpty) {
        await prefs.remove(storageKey);
      } else {
        final encoded = jsonEncode(
          _events.map((e) => e.toJson()).toList(growable: false),
        );
        await prefs.setString(storageKey, encoded);
      }
    } catch (e) {
      debugPrint('AnalyticsQueue persist error: $e');
    }
  }
}
