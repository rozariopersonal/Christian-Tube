import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';
import '../../features/auth/services/auth_token_store.dart';
import '../api/api_client.dart';
import '../config/app_config.dart';
import 'analytics_catalog.dart';
import 'analytics_event.dart';
import 'analytics_queue.dart';

typedef AnalyticsPayloadSender = Future<void> Function(
  Map<String, dynamic> payload,
);

/// Offline-first, batched telemetry service that buffers events locally and
/// flushes them periodically and on lifecycle pauses.
class AnalyticsService {
  static const int _maxDwellMs = 14400000; // 4 hours
  static const int _batchSize = 50;
  static const Duration _defaultFlushInterval = Duration(seconds: 30);

  static final AnalyticsService instance = AnalyticsService._internal();

  final AnalyticsQueue _queue;
  final AnalyticsPayloadSender? _sender;
  final DateTime Function() _clock;
  final Future<String> Function()? _deviceIdProvider;
  final String? _platformOverride;
  final String? _appVersionOverride;
  final bool _enableTimer;
  final Duration _flushInterval;

  final Uuid _uuid = const Uuid();
  String? _sessionId;
  String? _cachedDeviceId;
  String? _activeRoute;
  DateTime? _activeRouteStartedAt;
  Timer? _flushTimer;
  bool _initialized = false;
  Future<void>? _initFuture;
  bool _isFlushing = false;
  ApiClient? _apiClient;

  AnalyticsService._internal()
      : _queue = AnalyticsQueue(),
        _sender = null,
        _clock = _defaultClock,
        _deviceIdProvider = null,
        _platformOverride = null,
        _appVersionOverride = null,
        _enableTimer = true,
        _flushInterval = _defaultFlushInterval;

  @visibleForTesting
  AnalyticsService.forTesting({
    AnalyticsQueue? queue,
    AnalyticsPayloadSender? sender,
    DateTime Function()? clock,
    Future<String> Function()? deviceIdProvider,
    String? platformOverride,
    String? appVersionOverride,
    bool enableTimer = false,
    Duration flushInterval = _defaultFlushInterval,
  })  : _queue = queue ?? AnalyticsQueue(),
        _sender = sender,
        _clock = clock ?? _defaultClock,
        _deviceIdProvider = deviceIdProvider,
        _platformOverride = platformOverride,
        _appVersionOverride = appVersionOverride,
        _enableTimer = enableTimer,
        _flushInterval = flushInterval;

  static DateTime _defaultClock() => DateTime.now();

  String get sessionId => _ensureSessionId();
  int get queuedCount => _queue.length;

  String _ensureSessionId() {
    return _sessionId ??= _uuid.v4();
  }

  /// Loads the persisted queue, initializes the session ID, and starts the
  /// periodic flush timer when enabled.
  Future<void> initialize() {
    if (_initialized) return Future<void>.value();
    return _initFuture ??= _initializeInternal();
  }

  Future<void> _initializeInternal() async {
    try {
      _ensureSessionId();
      await _queue.load();
      _initialized = true;
      if (_enableTimer) {
        _startTimer();
      }
    } catch (e) {
      debugPrint('AnalyticsService initialize error: $e');
    } finally {
      _initFuture = null;
    }
  }

  void _startTimer() {
    _flushTimer?.cancel();
    _flushTimer = Timer.periodic(_flushInterval, (_) {
      unawaited(flush());
    });
  }

  void _stopTimer() {
    _flushTimer?.cancel();
    _flushTimer = null;
  }

  /// Records a route transition and emits a `screen_view` dwell-time event for
  /// the previously active route.
  void onRouteChanged(String route) {
    final trimmed = route.trim();
    if (trimmed.isEmpty || trimmed == _activeRoute) return;

    final now = _clock();
    if (_activeRoute != null && _activeRouteStartedAt != null) {
      _enqueueScreenView(_activeRoute!, _activeRouteStartedAt!, now);
    }

    _activeRoute = trimmed;
    _activeRouteStartedAt = now;
  }

  /// Emits dwell time for the active screen, pauses the flush timer, and
  /// flushes queued events to the backend.
  void onAppPaused() {
    final now = _clock();
    if (_activeRoute != null && _activeRouteStartedAt != null) {
      _enqueueScreenView(_activeRoute!, _activeRouteStartedAt!, now);
      _activeRouteStartedAt = null;
    }
    _stopTimer();
    unawaited(flush());
  }

  /// Resets the dwell timer for the active screen and resumes periodic flushing.
  void onAppResumed() {
    if (_activeRoute != null) {
      _activeRouteStartedAt = _clock();
    }
    if (_enableTimer && _initialized) {
      _startTimer();
    }
  }

  /// Tracks a discrete user action inside a feature.
  void trackFeatureAction(
    String featureKey,
    String actionName, {
    Map<String, dynamic>? metadata,
  }) {
    final now = _clock();
    _enqueueSafely(
      AnalyticsEvent(
        eventType: 'feature_action',
        featureKey: featureKey,
        actionName: actionName,
        screenName: _activeRoute != null
            ? AnalyticsCatalog.screenNameForRoute(_activeRoute!)
            : null,
        route: _activeRoute,
        sessionId: _ensureSessionId(),
        metadata: metadata,
        clientTimestamp: now.toUtc().toIso8601String(),
      ),
    );
  }

  /// Tracks a setting mutation; no-ops if [oldValue] and [newValue] serialize
  /// identically.
  void trackSettingChange(
    String settingKey,
    Object? oldValue,
    Object? newValue,
  ) {
    final oldStr = AnalyticsCatalog.serializeSettingValue(oldValue);
    final newStr = AnalyticsCatalog.serializeSettingValue(newValue);
    if (oldStr == newStr) return;

    final now = _clock();
    final isDefault = kSettingDefaults[settingKey] == newStr;
    _enqueueSafely(
      AnalyticsEvent(
        eventType: 'setting_change',
        featureKey: 'settings',
        settingKey: settingKey,
        settingValue: newStr,
        previousValue: oldStr,
        isDefaultValue: isDefault,
        route: _activeRoute,
        sessionId: _ensureSessionId(),
        clientTimestamp: now.toUtc().toIso8601String(),
      ),
    );
  }

  /// Tracks lifecycle events for feature discovery nudges.
  void trackNudgeEvent(
    String eventType,
    String featureKey, {
    required String nudgeId,
    required String cohort,
    required String triggerReason,
  }) {
    final now = _clock();
    _enqueueSafely(
      AnalyticsEvent(
        eventType: eventType,
        featureKey: featureKey,
        route: _activeRoute,
        sessionId: _ensureSessionId(),
        metadata: <String, dynamic>{
          'nudgeId': nudgeId,
          'cohort': cohort,
          'triggerReason': triggerReason,
        },
        clientTimestamp: now.toUtc().toIso8601String(),
      ),
    );
  }

  void _enqueueScreenView(String route, DateTime startedAt, DateTime endedAt) {
    final durationMs = endedAt
        .difference(startedAt)
        .inMilliseconds
        .clamp(0, _maxDwellMs);
    _enqueueSafely(
      AnalyticsEvent(
        eventType: 'screen_view',
        featureKey: AnalyticsCatalog.featureKeyForRoute(route) ?? 'other',
        screenName: AnalyticsCatalog.screenNameForRoute(route),
        route: route,
        durationMs: durationMs,
        sessionId: _ensureSessionId(),
        clientTimestamp: endedAt.toUtc().toIso8601String(),
      ),
    );
  }

  void _enqueueSafely(AnalyticsEvent event) {
    unawaited(
      _queue.enqueue(event).catchError((Object e) {
        debugPrint('AnalyticsService enqueue error: $e');
      }),
    );
  }

  /// Flushes queued events in batches of up to 50. Safe to call repeatedly and
  /// never throws on network or storage failures.
  Future<void> flush() async {
    if (_isFlushing) return;
    _isFlushing = true;
    try {
      await _queue.load();
      while (_queue.length > 0) {
        final batch = _queue.peekBatch(_batchSize);
        if (batch.isEmpty) break;
        final deviceId = await _resolveDeviceId();
        final payload = <String, dynamic>{
          'deviceId': deviceId,
          'platform': _resolvePlatform(),
          'appVersion': _appVersionOverride ??
              (AppConfig.version.isNotEmpty ? AppConfig.version : '2.0.0'),
          'events': batch.map((e) => e.toJson()).toList(growable: false),
        };
        final sender = _sender;
        await (sender != null ? sender(payload) : _defaultSender(payload));
        await _queue.acknowledge(batch.length);
      }
    } catch (e) {
      debugPrint('AnalyticsService flush warning: $e');
    } finally {
      _isFlushing = false;
    }
  }

  Future<String> _resolveDeviceId() async {
    if (_cachedDeviceId != null && _cachedDeviceId!.isNotEmpty) {
      return _cachedDeviceId!;
    }
    try {
      final provider = _deviceIdProvider;
      final id = await (provider != null
          ? provider()
          : AuthTokenStore.instance.getOrCreateDeviceId());
      if (id.isNotEmpty) {
        _cachedDeviceId = id;
        return id;
      }
    } catch (_) {}
    _cachedDeviceId = _uuid.v4();
    return _cachedDeviceId!;
  }

  String _resolvePlatform() {
    final platform = _platformOverride;
    if (platform != null) return platform;
    if (kIsWeb) return 'web';
    return defaultTargetPlatform.name.toLowerCase();
  }

  Future<void> _defaultSender(Map<String, dynamic> payload) async {
    _apiClient ??= ApiClient();
    await _apiClient!.dio.post('/api/analytics/events', data: payload);
  }

  @visibleForTesting
  void dispose() {
    _stopTimer();
  }
}
