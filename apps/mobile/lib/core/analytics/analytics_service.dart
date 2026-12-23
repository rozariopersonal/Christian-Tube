import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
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

const String _bibleBooksPattern =
    r'(?:genesis|gen|exodus|exod|exo|ex|leviticus|lev|numbers|num|'
    r'deuteronomy|deut|deu|dt|joshua|josh|jos|judges|judg|jdg|ruth|rut|'
    r'samuel|sam|sa|kings|kgs|ki|chronicles|chron|chr|ch|ezra|ezr|'
    r'nehemiah|neh|esther|esth|est|job|psalms|psalm|pss|psa|ps|'
    r'proverbs|prov|pro|prv|ecclesiastes|eccles|eccl|ecc|'
    r'song\s+of\s+solomon|song\s+of\s+songs|song|canticles|sos|sng|'
    r'isaiah|isa|jeremiah|jer|lamentations|lam|ezekiel|ezek|ezk|'
    r'daniel|dan|dn|hosea|hos|joel|jol|amos|obadiah|obad|oba|jonah|jon|'
    r'micah|mic|nahum|nah|nam|habakkuk|hab|zephaniah|zeph|zep|haggai|hag|'
    r'zechariah|zech|zec|malachi|mal|matthew|matt|mat|mt|mark|mrk|mk|'
    r'luke|luk|lk|john|jhn|jn|acts|act|romans|roman|rom|'
    r'corinthians|cor|co|galatians|gal|ephesians|eph|'
    r'philippians|phil|php|colossians|col|thessalonians|thess|thes|th|'
    r'timothy|tim|ti|titus|tit|philemon|phlm|phm|hebrews|heb|james|jas|'
    r'peter|pet|pe|jude|revelations|revelation|rev)';

final RegExp _verseRefRegex = RegExp(
  '^'
  r'(?:[1-3]\s*)?'
  '$_bibleBooksPattern'
  r'\.?\s+\d+(?::\d+(?:\s*[-–,]\s*\d+)*)?'
  r'$',
  caseSensitive: false,
);

final RegExp _questionStartRegex = RegExp(
  r'^(?:who|what|where|when|why|how)\b',
  caseSensitive: false,
);

/// Classifies a search query into `'verse_ref' | 'short_keyword' | 'question' | 'phrase'`
/// without retaining any raw query text.
String classifyQueryType(String query) => _classifyQueryType(query);

String _classifyQueryType(String query) {
  final trimmed = query.trim();
  if (trimmed.isEmpty) return 'short_keyword';
  if (_verseRefRegex.hasMatch(trimmed)) return 'verse_ref';
  if (trimmed.endsWith('?') || _questionStartRegex.hasMatch(trimmed)) {
    return 'question';
  }
  final wordCount =
      trimmed.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).length;
  return wordCount <= 2 ? 'short_keyword' : 'phrase';
}

class AnalyticsSyncBatch {
  final List<AnalyticsEvent> events;
  final Map<String, dynamic> payload;
  final int remaining;

  const AnalyticsSyncBatch(this.events, this.payload, [this.remaining = 0]);
}

/// Offline-first, batched telemetry service that buffers events locally and
/// flushes them periodically and on lifecycle pauses.
class AnalyticsService {
  static const int _maxDwellMs = 14400000; // 4 hours
  static const int _batchSize = 50;
  static const Duration _defaultFlushInterval = Duration(hours: 24);
  static const String _lastSyncKey = 'ct_analytics_last_sync_v1';

  static final AnalyticsService instance = AnalyticsService._internal();

  final AnalyticsQueue _queue;
  final AnalyticsPayloadSender? _sender;
  final DateTime Function() _clock;
  final int Function() _tzOffsetProvider;
  final Future<String> Function()? _deviceIdProvider;
  final String? _platformOverride;
  final String? _appVersionOverride;
  final bool _enableTimer;
  final Duration _flushInterval;

  final Uuid _uuid = const Uuid();
  String? _sessionId;
  String? _cachedDeviceId;
  String? _cachedPackageVersion;
  String? _activeRoute;
  DateTime? _activeRouteStartedAt;
  Timer? _flushTimer;
  bool _foreground = true;
  bool _initialized = false;
  Future<void>? _initFuture;
  bool _isFlushing = false;
  Future<void> Function()? _syncPreferences;
  DateTime? _lastSyncAt;
  bool _syncTimeLoaded = false;
  ApiClient? _apiClient;

  AnalyticsService._internal()
      : _queue = AnalyticsQueue(),
        _sender = null,
        _clock = _defaultClock,
        _tzOffsetProvider = _defaultTzOffsetMinutes,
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
    int Function()? tzOffsetProvider,
    Future<String> Function()? deviceIdProvider,
    String? platformOverride,
    String? appVersionOverride,
    bool enableTimer = false,
    Duration flushInterval = _defaultFlushInterval,
  })  : _queue = queue ?? AnalyticsQueue(),
        _sender = sender,
        _clock = clock ?? _defaultClock,
        _tzOffsetProvider = tzOffsetProvider ?? _defaultTzOffsetMinutes,
        _deviceIdProvider = deviceIdProvider,
        _platformOverride = platformOverride,
        _appVersionOverride = appVersionOverride,
        _enableTimer = enableTimer,
        _flushInterval = flushInterval;

  static DateTime _defaultClock() => DateTime.now();
  static int _defaultTzOffsetMinutes() =>
      DateTime.now().timeZoneOffset.inMinutes;

  /// Classifies a search query into `'verse_ref' | 'short_keyword' | 'question' | 'phrase'`
  /// without retaining any raw query text.
  static String classifyQueryType(String query) => _classifyQueryType(query);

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
      await _loadSyncTime();
      await _warmPackageVersion();
      _initialized = true;
      if (_enableTimer) {
        _startTimer();
        if (_lastSyncAt != null && _syncDue && _queue.length > 0) {
          unawaited(_flushWithPreferences());
        }
      }
    } catch (e) {
      debugPrint('AnalyticsService initialize error: $e');
    } finally {
      _initFuture = null;
    }
  }

  Future<void> _warmPackageVersion() async {
    if ((_appVersionOverride != null && _appVersionOverride.isNotEmpty) ||
        (_cachedPackageVersion != null && _cachedPackageVersion!.isNotEmpty)) {
      return;
    }
    try {
      final info = await PackageInfo.fromPlatform();
      if (info.version.isNotEmpty) {
        _cachedPackageVersion = info.version;
      }
    } catch (_) {}
  }

  /// Allows the periodic flush to include pending account preferences.
  void setPreferenceSync(Future<void> Function() sync) {
    _syncPreferences = sync;
  }

  Future<void> _flushWithPreferences() async {
    await _loadSyncTime();
    if (!_syncDue || _queue.length == 0) return;
    try {
      await _syncPreferences?.call();
    } catch (e) {
      debugPrint('Analytics preference sync warning: $e');
    }
    await flush();
  }

  void _startTimer() {
    _flushTimer?.cancel();
    final elapsed = _lastSyncAt == null
        ? Duration.zero
        : _clock().difference(_lastSyncAt!);
    final delay = _lastSyncAt != null &&
            !elapsed.isNegative && elapsed < _flushInterval
        ? _flushInterval - elapsed
        : _flushInterval;
    _flushTimer = Timer(delay, () {
      _flushTimer = null;
      unawaited(_flushWithPreferences().whenComplete(() {
        if (_foreground && _initialized && _flushTimer == null) _startTimer();
      }));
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
  void onAppPaused({bool deferFlush = false}) {
    _foreground = false;
    final now = _clock();
    if (_activeRoute != null && _activeRouteStartedAt != null) {
      _enqueueScreenView(_activeRoute!, _activeRouteStartedAt!, now);
      _activeRouteStartedAt = null;
    }
    _stopTimer();
    if (!deferFlush) unawaited(flush());
  }

  /// Resets the dwell timer for the active screen and resumes periodic flushing.
  void onAppResumed() {
    _foreground = true;
    if (_activeRoute != null) {
      _activeRouteStartedAt = _clock();
    }
    if (_enableTimer && _initialized) {
      _startTimer();
      unawaited(_flushWithPreferences());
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
        eventType: AnalyticsEventType.featureAction.value,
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

  /// Tracks a privacy-safe vector search execution event (never logs raw query text).
  void trackVectorSearch({
    required String featureKey,
    required String source,
    required String namespace,
    required String queryMode,
    required String status,
    required int resultCount,
    double? topScore,
    double? avgScore,
    required int latencyMs,
    required int queryLength,
    required int wordCount,
    required String queryType,
    bool cacheHit = false,
    bool degraded = false,
    bool isExpandedQuery = false,
    bool isReformulation = false,
  }) {
    final now = _clock();
    final safeLatencyMs = latencyMs.clamp(0, _maxDwellMs);
    _enqueueSafely(
      AnalyticsEvent(
        eventType: AnalyticsEventType.vectorSearch.value,
        featureKey: featureKey,
        actionName: status,
        screenName: _activeRoute != null
            ? AnalyticsCatalog.screenNameForRoute(_activeRoute!)
            : null,
        route: _activeRoute,
        durationMs: safeLatencyMs,
        sessionId: _ensureSessionId(),
        metadata: <String, dynamic>{
          'source': source,
          'namespace': namespace,
          'queryMode': queryMode,
          'status': status,
          'resultCount': resultCount,
          if (topScore != null) 'topScore': topScore,
          if (avgScore != null) 'avgScore': avgScore,
          'latencyMs': safeLatencyMs,
          'queryLength': queryLength,
          'wordCount': wordCount,
          'queryType': queryType,
          'cacheHit': cacheHit,
          'degraded': degraded,
          'isExpandedQuery': isExpandedQuery,
          'isReformulation': isReformulation,
        },
        clientTimestamp: now.toUtc().toIso8601String(),
      ),
    );
  }

  /// Tracks a privacy-safe LLM call telemetry event (never logs raw query or response text).
  void trackLlmCall({
    required String featureKey,
    required String provider,
    required String model,
    required String operation,
    required String status,
    required int latencyMs,
    int fallbackAttempts = 0,
    int? promptTokens,
    int? completionTokens,
    int? totalTokens,
    required int inputLength,
    required int outputLength,
    required bool changedQuery,
    String? errorCode,
  }) {
    final now = _clock();
    final safeLatencyMs = latencyMs.clamp(0, _maxDwellMs);
    final isErrorStatus =
        status == 'error' || status == 'timeout' || status == 'rate_limited';
    _enqueueSafely(
      AnalyticsEvent(
        eventType: AnalyticsEventType.llmCall.value,
        featureKey: featureKey,
        actionName: status,
        screenName: _activeRoute != null
            ? AnalyticsCatalog.screenNameForRoute(_activeRoute!)
            : null,
        route: _activeRoute,
        durationMs: safeLatencyMs,
        sessionId: _ensureSessionId(),
        metadata: <String, dynamic>{
          'provider': provider,
          'model': model,
          'operation': operation,
          'status': status,
          'latencyMs': safeLatencyMs,
          'fallbackAttempts': fallbackAttempts,
          if (fallbackAttempts > 0 && !isErrorStatus && status != 'cache_hit')
            'fallback': true,
          if (status == 'cache_hit') 'cacheHit': true,
          if (isErrorStatus) 'error': true,
          if (promptTokens != null) 'promptTokens': promptTokens,
          if (completionTokens != null) 'completionTokens': completionTokens,
          if (totalTokens != null) 'totalTokens': totalTokens,
          'inputLength': inputLength,
          'outputLength': outputLength,
          'changedQuery': changedQuery,
          'queryChanged': changedQuery,
          if (errorCode != null && errorCode.isNotEmpty) 'errorCode': errorCode,
        },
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
        eventType: AnalyticsEventType.settingChange.value,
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
        eventType: AnalyticsEventType.screenView.value,
        featureKey: AnalyticsCatalog.featureKeyForRoute(route) ?? 'other',
        screenName: AnalyticsCatalog.screenNameForRoute(route),
        route: route,
        durationMs: durationMs,
        sessionId: _ensureSessionId(),
        clientTimestamp: endedAt.toUtc().toIso8601String(),
      ),
    );
  }

  Map<String, dynamic> _enrichMetadata(Map<String, dynamic>? metadata) {
    final cloned = metadata != null
        ? Map<String, dynamic>.from(metadata)
        : <String, dynamic>{};
    if (!cloned.containsKey('tzOffsetMinutes') ||
        cloned['tzOffsetMinutes'] == null) {
      cloned['tzOffsetMinutes'] = _tzOffsetProvider();
    }
    return cloned;
  }

  AnalyticsEvent _withEnrichedMetadata(
    AnalyticsEvent event, {
    String? captureAppVersion,
  }) {
    return AnalyticsEvent(
      eventType: event.eventType,
      featureKey: event.featureKey,
      actionName: event.actionName,
      screenName: event.screenName,
      route: event.route,
      settingKey: event.settingKey,
      settingValue: event.settingValue,
      previousValue: event.previousValue,
      isDefaultValue: event.isDefaultValue,
      durationMs: event.durationMs,
      sessionId: event.sessionId,
      appVersion: event.appVersion ?? captureAppVersion,
      metadata: _enrichMetadata(event.metadata),
      clientTimestamp: event.clientTimestamp,
    );
  }

  void _enqueueSafely(AnalyticsEvent event) {
    final enriched = _withEnrichedMetadata(
      event,
      captureAppVersion: _resolveAppVersion(),
    );
    unawaited(
      _queue.enqueue(enriched).catchError((Object e) {
        debugPrint('AnalyticsService enqueue error: $e');
      }),
    );
  }

  Future<void> _loadSyncTime() async {
    if (_syncTimeLoaded) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final millis = prefs.getInt(_lastSyncKey);
      if (millis != null) _lastSyncAt = DateTime.fromMillisecondsSinceEpoch(millis);
    } catch (e) {
      debugPrint('Analytics sync time load warning: $e');
    }
    _syncTimeLoaded = true;
  }

  bool get _syncDue =>
      _lastSyncAt == null || _clock().difference(_lastSyncAt!) >= _defaultFlushInterval;

  Future<void> _recordSync() async {
    _lastSyncAt = _clock();
    if (_flushTimer != null) _startTimer();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt(_lastSyncKey, _lastSyncAt!.millisecondsSinceEpoch);
    } catch (e) {
      debugPrint('Analytics sync time save warning: $e');
    }
  }

  Future<AnalyticsSyncBatch?> _makeBatch([int maxCount = _batchSize]) async {
    final events = _queue.peekBatch(maxCount < _batchSize ? maxCount : _batchSize);
    if (events.isEmpty) return null;
    final deviceId = await _resolveDeviceId();
    return AnalyticsSyncBatch(events, <String, dynamic>{
      'deviceId': deviceId,
      'platform': _resolvePlatform(),
      'appVersion': _resolveAppVersion(),
      'events': events.map((e) => _withEnrichedMetadata(e).toJson()).toList(growable: false),
    }, _queue.length - events.length);
  }

  /// Reserves one batch for the next preference request. The caller must
  /// always finish the reservation, including when the request fails.
  Future<AnalyticsSyncBatch?> reserveForPreferenceSync() async {
    if (_isFlushing) return null;
    _isFlushing = true;
    try {
      await _loadSyncTime();
      if (!_syncDue) {
        _isFlushing = false;
        return null;
      }
      await _queue.load();
      final batch = await _makeBatch();
      if (batch != null) return batch;
    } catch (e) {
      debugPrint('AnalyticsService reservation warning: $e');
    }
    _isFlushing = false;
    return null;
  }

  Future<void> finishPreferenceSync(AnalyticsSyncBatch batch,
      {required bool accepted}) async {
    try {
      if (accepted) {
        await _recordSync();
        await _queue.acknowledgeEvents(batch.events);
      }
    } finally {
      _isFlushing = false;
    }
    if (accepted && batch.remaining > 0) {
      unawaited(_drainRemaining(batch.remaining));
    }
  }

  Future<void> _drainRemaining(int remaining) async {
    if (_isFlushing) return;
    _isFlushing = true;
    try {
      while (remaining > 0) {
        final batch = await _makeBatch(remaining);
        if (batch == null) break;
        final sender = _sender;
        await (sender != null ? sender(batch.payload) : _defaultSender(batch.payload));
        await _recordSync();
        await _queue.acknowledgeEvents(batch.events);
        remaining -= batch.events.length;
      }
    } catch (e) {
      debugPrint('AnalyticsService flush warning: $e');
    } finally {
      _isFlushing = false;
    }
  }

  /// Starts at most one successful sync per 24 hours. A sync drains the
  /// current snapshot in server-sized batches.
  Future<void> flush() async {
    if (_isFlushing) return;
    _isFlushing = true;
    try {
      await _loadSyncTime();
      if (!_syncDue) return;
      await _queue.load();
      var remaining = _queue.length;
      while (remaining > 0) {
        final batch = await _makeBatch(remaining);
        if (batch == null) break;
        final sender = _sender;
        await (sender != null ? sender(batch.payload) : _defaultSender(batch.payload));
        await _recordSync();
        await _queue.acknowledgeEvents(batch.events);
        remaining -= batch.events.length;
      }
    } catch (e) {
      debugPrint('AnalyticsService flush warning: $e');
    } finally {
      _isFlushing = false;
    }
  }

  String _resolveAppVersion() {
    final override = _appVersionOverride;
    if (override != null && override.isNotEmpty) {
      return override;
    }
    final pkgVersion = _cachedPackageVersion;
    if (pkgVersion != null && pkgVersion.isNotEmpty) {
      return pkgVersion;
    }
    return AppConfig.version.isNotEmpty ? AppConfig.version : '2.0.0';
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
