import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../../../../core/config/app_config.dart';
import '../../../bible/models/bible_book.dart';

enum OnlineProvider { apiBible, youVersion }

enum OnlineBibleUnavailableReason {
  rateLimited,
  accessUnavailable,
  temporarilyUnavailable,
}

class OnlineBibleAvailabilityState {
  final OnlineBibleUnavailableReason reason;
  final DateTime retryAt;

  const OnlineBibleAvailabilityState({
    required this.reason,
    required this.retryAt,
  });

  String get label => switch (reason) {
        OnlineBibleUnavailableReason.rateLimited => 'Unavailable',
        OnlineBibleUnavailableReason.accessUnavailable => 'Access unavailable',
        OnlineBibleUnavailableReason.temporarilyUnavailable =>
          'Temporarily unavailable',
      };
}

typedef OnlineChapterListener = void Function(
  String versionId,
  int bookNumber,
  int chapter,
  List<Map<String, dynamic>> verses,
);

class OnlineBibleConfig {
  final String versionId;
  final String name;
  final String language;
  final String languageCode;
  final OnlineProvider provider;
  final String apiBibleId;
  final int youVersionId;
  final OnlineProvider? fallbackProvider;

  const OnlineBibleConfig({
    required this.versionId,
    required this.name,
    required this.language,
    required this.languageCode,
    required this.provider,
    this.apiBibleId = '',
    this.youVersionId = 0,
    this.fallbackProvider,
  });
}

class OnlineBibleService {
  static final Map<String, OnlineBibleConfig> _configs = {
    // English Modern
    'NASB': const OnlineBibleConfig(
      versionId: 'NASB',
      name: 'New American Standard Bible (1995)',
      language: 'English',
      languageCode: 'en',
      provider: OnlineProvider.youVersion,
      apiBibleId: 'b8ee27bcd1cae43a-01',
      youVersionId: 100,
      fallbackProvider: OnlineProvider.apiBible,
    ),
    'NLT': const OnlineBibleConfig(
      versionId: 'NLT',
      name: 'New Living Translation',
      language: 'English',
      languageCode: 'en',
      provider: OnlineProvider.apiBible,
      apiBibleId: 'd6e14a625393b4da-01',
    ),
    'MSG': const OnlineBibleConfig(
      versionId: 'MSG',
      name: 'The Message',
      language: 'English',
      languageCode: 'en',
      provider: OnlineProvider.apiBible,
      apiBibleId: '6f11a7de016f942e-01',
    ),
    'NIV': const OnlineBibleConfig(
      versionId: 'NIV',
      name: 'New International Version (2011)',
      language: 'English',
      languageCode: 'en',
      provider: OnlineProvider.youVersion,
      youVersionId: 111,
    ),
    'AMP': const OnlineBibleConfig(
      versionId: 'AMP',
      name: 'Amplified Bible',
      language: 'English',
      languageCode: 'en',
      provider: OnlineProvider.youVersion,
      youVersionId: 1588,
    ),

    // Indian Languages (Contemporary Versions)
    'HIN_HCV': const OnlineBibleConfig(
      versionId: 'HIN_HCV',
      name: 'Hindi Contemporary Version',
      language: 'Hindi',
      languageCode: 'hi',
      provider: OnlineProvider.youVersion,
      apiBibleId: '2133003bb8b5e62b-01',
      youVersionId: 1628,
    ),
    'TAM_TCV': const OnlineBibleConfig(
      versionId: 'TAM_TCV',
      name: 'Tamil Contemporary Version',
      language: 'Tamil',
      languageCode: 'ta',
      provider: OnlineProvider.youVersion,
      apiBibleId: '032ec262506b719f-01',
      youVersionId: 2730,
    ),
    'TEL_TCV': const OnlineBibleConfig(
      versionId: 'TEL_TCV',
      name: 'Telugu Contemporary Version',
      language: 'Telugu',
      languageCode: 'te',
      provider: OnlineProvider.apiBible,
      apiBibleId: '81d6933d39d343f8-03',
    ),
    'MAL_MCV': const OnlineBibleConfig(
      versionId: 'MAL_MCV',
      name: 'Malayalam Contemporary Version',
      language: 'Malayalam',
      languageCode: 'ml',
      provider: OnlineProvider.youVersion,
      apiBibleId: 'de295e9ba65f6d0f-01',
      youVersionId: 2431,
    ),
    'KAN_KCV': const OnlineBibleConfig(
      versionId: 'KAN_KCV',
      name: 'Kannada Contemporary Version',
      language: 'Kannada',
      languageCode: 'kn',
      provider: OnlineProvider.apiBible,
      apiBibleId: '08389f036844c2de-01',
    ),
    'BEN_BCV': const OnlineBibleConfig(
      versionId: 'BEN_BCV',
      name: 'Bengali Contemporary Version',
      language: 'Bengali',
      languageCode: 'bn',
      provider: OnlineProvider.youVersion,
      apiBibleId: 'efd8a351a07d4264-01',
      youVersionId: 2412,
    ),
    'MAR_MCV': const OnlineBibleConfig(
      versionId: 'MAR_MCV',
      name: 'Marathi Contemporary Version',
      language: 'Marathi',
      languageCode: 'mr',
      provider: OnlineProvider.apiBible,
      apiBibleId: '1c825c8591183bb0-01',
    ),
    'PAN_PCV': const OnlineBibleConfig(
      versionId: 'PAN_PCV',
      name: 'Punjabi Contemporary Version',
      language: 'Punjabi',
      languageCode: 'pa',
      provider: OnlineProvider.apiBible,
      apiBibleId: '38de522697cd8943-01',
    ),
    'URD_UCV': const OnlineBibleConfig(
      versionId: 'URD_UCV',
      name: 'Urdu Contemporary Version',
      language: 'Urdu',
      languageCode: 'ur',
      provider: OnlineProvider.apiBible,
      apiBibleId: 'eecbca904435fce9-01',
    ),
    'GUJ_IRV': const OnlineBibleConfig(
      versionId: 'GUJ_IRV',
      name: 'Gujarati IRV',
      language: 'Gujarati',
      languageCode: 'gu',
      provider: OnlineProvider.youVersion,
      apiBibleId: 'a3644a98420c2703-01',
      youVersionId: 1911,
    ),
    'ASM_IRV': const OnlineBibleConfig(
      versionId: 'ASM_IRV',
      name: 'Assamese IRV',
      language: 'Assamese',
      languageCode: 'as',
      provider: OnlineProvider.youVersion,
      apiBibleId: 'd199679f805f5b29-01',
      youVersionId: 1979,
    ),
  };

  static Set<String> get onlineVersionIds => _configs.keys.toSet();

  static bool isOnlineVersion(String versionId) =>
      _configs.containsKey(versionId.toUpperCase());

  static OnlineBibleConfig? getConfig(String versionId) =>
      _configs[versionId.toUpperCase()];

  static final Dio _dio = Dio(BaseOptions(
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 20),
  ));

  @visibleForTesting
  static HttpClientAdapter swapHttpClientAdapter(HttpClientAdapter adapter) {
    final previous = _dio.httpClientAdapter;
    _dio.httpClientAdapter = adapter;
    return previous;
  }

  static final Map<String, List<Map<String, dynamic>>> _memoryCache = {};
  static final Map<String, Future<List<Map<String, dynamic>>>> _inFlight = {};
  static final List<OnlineChapterListener> _chapterListeners = [];
  static final Map<String, OnlineBibleAvailabilityState> _unavailable = {};
  static final Map<OnlineProvider, OnlineBibleAvailabilityState>
      _providerUnavailable = {};
  static final Map<String, Timer> _availabilityTimers = {};
  static final ValueNotifier<int> availabilityRevision = ValueNotifier(0);
  static const Duration rateLimitCooldown = Duration(minutes: 15);
  static const Duration unavailableCooldown = Duration(minutes: 5);
  static const Duration probeCooldown = Duration(minutes: 2);
  static const Duration maxRetryAfterCooldown = Duration(hours: 24);
  static DateTime? _lastProbeAt;
  static Future<void>? _probeInFlight;

  @visibleForTesting
  static DateTime Function() nowProvider = DateTime.now;

  /// Returns true while this online version has a recent provider failure.
  static bool isUnavailable(String versionId) {
    final key = versionId.toUpperCase();
    final state = _unavailable[key];
    if (state == null) return false;
    if (!nowProvider().isBefore(state.retryAt)) {
      _clearUnavailable(key);
      return false;
    }
    return true;
  }

  static String? unavailableLabel(String versionId) {
    if (!isUnavailable(versionId)) return null;
    return _unavailable[versionId.toUpperCase()]?.label;
  }

  /// Returns true when [versionId] recently received HTTP 429 or a quota error.
  static bool isRateLimited(String versionId) {
    if (!isUnavailable(versionId)) return false;
    return _unavailable[versionId.toUpperCase()]?.reason ==
        OnlineBibleUnavailableReason.rateLimited;
  }

  static void _markUnavailable(
    String versionId,
    OnlineBibleUnavailableReason reason, {
    Duration? cooldown,
  }) {
    final key = versionId.toUpperCase();
    final duration = cooldown ??
        (reason == OnlineBibleUnavailableReason.rateLimited
            ? rateLimitCooldown
            : unavailableCooldown);
    _availabilityTimers.remove(key)?.cancel();
    _unavailable[key] = OnlineBibleAvailabilityState(
      reason: reason,
      retryAt: nowProvider().add(duration),
    );
    availabilityRevision.value++;
    if (duration > Duration.zero) {
      _availabilityTimers[key] = Timer(duration, () => _clearUnavailable(key));
    }
  }

  static void _clearUnavailable(String versionId) {
    final key = versionId.toUpperCase();
    _availabilityTimers.remove(key)?.cancel();
    if (_unavailable.remove(key) != null) availabilityRevision.value++;
  }

  static String? _extractErrorMessage(dynamic data) {
    if (data == null) return null;
    if (data is String) return data;
    if (data is Map) {
      for (final key in const ['message', 'error', 'detail']) {
        final value = data[key];
        if (value is String && value.trim().isNotEmpty) return value;
      }
      final fault = data['fault'];
      if (fault is Map && fault['faultstring'] is String) {
        return fault['faultstring'] as String;
      }
    }
    return null;
  }

  static bool _looksLikeQuotaOrRateLimit(String? message) {
    if (message == null || message.isEmpty) return false;
    return RegExp(
      r'rate\s*limit|too\s*many\s*requests|quota\s*(exceeded|exhausted|limit)|limit\s*exceeded',
      caseSensitive: false,
    ).hasMatch(message);
  }

  static Duration? _retryAfterDuration(Object error) {
    if (error is! DioException) return null;
    final raw = error.response?.headers.value('retry-after');
    if (raw == null) return null;
    return parseRetryAfter(raw, nowProvider());
  }

  @visibleForTesting
  static Duration? parseRetryAfter(String raw, DateTime now) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    final seconds = int.tryParse(trimmed);
    if (seconds != null) {
      if (seconds <= 0) return null;
      final clamped = seconds.clamp(1, maxRetryAfterCooldown.inSeconds);
      return Duration(seconds: clamped);
    }
    final parsedDate = _parseHttpDate(trimmed);
    if (parsedDate == null) return null;
    final diff = parsedDate.difference(now);
    if (diff <= Duration.zero) return null;
    return diff > maxRetryAfterCooldown ? maxRetryAfterCooldown : diff;
  }

  static DateTime? _parseHttpDate(String input) {
    final iso = DateTime.tryParse(input);
    if (iso != null) return iso.toUtc();
    // RFC 1123: "Wed, 21 Oct 2015 07:28:00 GMT"
    final match = RegExp(
      r'^(?:[A-Za-z]{3},\s+)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\s+(?:GMT|UTC)$',
    ).firstMatch(input);
    if (match == null) return null;
    const months = {
      'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
      'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12,
    };
    final day = int.tryParse(match.group(1)!);
    final month = months[match.group(2)!.toLowerCase()];
    final year = int.tryParse(match.group(3)!);
    final hour = int.tryParse(match.group(4)!);
    final minute = int.tryParse(match.group(5)!);
    final second = int.tryParse(match.group(6)!);
    if (day == null || month == null || year == null || hour == null || minute == null || second == null) {
      return null;
    }
    return DateTime.utc(year, month, day, hour, minute, second);
  }

  static OnlineBibleUnavailableReason _reasonForError(Object error) {
    if (error is DioException) {
      final code = error.response?.statusCode;
      final msg = _extractErrorMessage(error.response?.data);
      if (code == 429 || _looksLikeQuotaOrRateLimit(msg)) {
        return OnlineBibleUnavailableReason.rateLimited;
      }
      if (code == 401 || code == 403) {
        return OnlineBibleUnavailableReason.accessUnavailable;
      }
    }
    return OnlineBibleUnavailableReason.temporarilyUnavailable;
  }

  @visibleForTesting
  static void markRateLimitedForTest(String versionId, [Duration? duration]) {
    final key = versionId.toUpperCase();
    _availabilityTimers.remove(key)?.cancel();
    final cooldown = duration ?? rateLimitCooldown;
    _unavailable[key] = OnlineBibleAvailabilityState(
      reason: OnlineBibleUnavailableReason.rateLimited,
      retryAt: nowProvider().add(cooldown),
    );
    availabilityRevision.value++;
  }

  @visibleForTesting
  static void markUnavailableForTest(
    String versionId, {
    OnlineBibleUnavailableReason reason =
        OnlineBibleUnavailableReason.temporarilyUnavailable,
    Duration? duration,
  }) {
    final key = versionId.toUpperCase();
    _availabilityTimers.remove(key)?.cancel();
    final cooldown = duration ?? unavailableCooldown;
    _unavailable[key] = OnlineBibleAvailabilityState(
      reason: reason,
      retryAt: nowProvider().add(cooldown),
    );
    availabilityRevision.value++;
  }

  @visibleForTesting
  static void clearRateLimitStateForTest() {
    for (final timer in _availabilityTimers.values) {
      timer.cancel();
    }
    _availabilityTimers.clear();
    _unavailable.clear();
    _providerUnavailable.clear();
    _lastProbeAt = null;
    _probeInFlight = null;
    nowProvider = DateTime.now;
    availabilityRevision.value++;
  }

  /// Proactively checks backend `/api/bible/online/status` once per cooldown
  /// window so rate-limited online versions are disabled before selection.
  static Future<void> ensureAvailabilityChecked({bool force = false}) {
    if (!force && Zone.current[const Symbol('test.invoker')] != null) {
      return Future<void>.value();
    }
    if (_probeInFlight != null) return _probeInFlight!;
    final now = nowProvider();
    if (!force &&
        _lastProbeAt != null &&
        now.difference(_lastProbeAt!) < probeCooldown) {
      return Future<void>.value();
    }
    _lastProbeAt = now;
    final future = _fetchOnlineStatus().whenComplete(() {
      _probeInFlight = null;
    });
    _probeInFlight = future;
    return future;
  }

  static Future<void> _fetchOnlineStatus() async {
    final baseUrl = AppConfig.apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
    try {
      final res = await _dio.get<dynamic>(
        '$baseUrl/api/bible/online/status',
        options: Options(
          responseType: ResponseType.json,
          sendTimeout: const Duration(seconds: 5),
          receiveTimeout: const Duration(seconds: 5),
        ),
      );
      if (res.statusCode != 200 || res.data == null) return;
      final dynamic raw = res.data;
      final Map<String, dynamic> data = raw is String
          ? jsonDecode(raw) as Map<String, dynamic>
          : Map<String, dynamic>.from(raw as Map);
      final providers = data['providers'];
      if (providers is! Map) return;
      _applyBackendProviderStatus(
        OnlineProvider.apiBible,
        providers['apibible'],
      );
      _applyBackendProviderStatus(
        OnlineProvider.youVersion,
        providers['youversion'],
      );
    } catch (_) {
      // Non-fatal: offline or unreachable backend should not disable cached versions.
    }
  }

  static void _applyBackendProviderStatus(
    OnlineProvider provider,
    dynamic rawStatus,
  ) {
    if (rawStatus is! Map) return;
    final configured = rawStatus['configured'] != false;
    final inCooldown = rawStatus['inCooldown'] == true;
    final reasonStr = rawStatus['reason']?.toString();
    final retryAfterSec = (rawStatus['retryAfterSec'] as num?)?.toInt() ?? 0;

    if (!configured) {
      _markProviderUnavailable(
        provider,
        OnlineBibleUnavailableReason.accessUnavailable,
      );
      return;
    }
    if (inCooldown) {
      final reason = reasonStr == 'rateLimited'
          ? OnlineBibleUnavailableReason.rateLimited
          : reasonStr == 'accessUnavailable'
              ? OnlineBibleUnavailableReason.accessUnavailable
              : OnlineBibleUnavailableReason.temporarilyUnavailable;
      final cooldown = retryAfterSec > 0
          ? Duration(seconds: retryAfterSec)
          : (reason == OnlineBibleUnavailableReason.rateLimited
              ? rateLimitCooldown
              : unavailableCooldown);
      _markProviderUnavailable(provider, reason, cooldown: cooldown);
      return;
    }
    _clearProviderUnavailable(provider);
  }

  static void _markProviderUnavailable(
    OnlineProvider provider,
    OnlineBibleUnavailableReason reason, {
    Duration? cooldown,
  }) {
    final duration = cooldown ??
        (reason == OnlineBibleUnavailableReason.rateLimited
            ? rateLimitCooldown
            : unavailableCooldown);
    _providerUnavailable[provider] = OnlineBibleAvailabilityState(
      reason: reason,
      retryAt: nowProvider().add(duration),
    );
    _syncProviderFailuresToVersions();
  }

  static void _clearProviderUnavailable(OnlineProvider provider) {
    if (_providerUnavailable.remove(provider) == null) return;
    final now = nowProvider();
    for (final config in _configs.values) {
      final providers = <OnlineProvider>[
        config.provider,
        if (config.fallbackProvider != null) config.fallbackProvider!,
      ];
      if (!providers.contains(provider)) continue;
      final hasHealthy = providers.any((p) {
        final state = _providerUnavailable[p];
        return state == null || !now.isBefore(state.retryAt);
      });
      if (hasHealthy) {
        _clearUnavailable(config.versionId);
      }
    }
  }

  static void _syncProviderFailuresToVersions() {
    final now = nowProvider();
    for (final config in _configs.values) {
      final providers = <OnlineProvider>[
        config.provider,
        if (config.fallbackProvider != null) config.fallbackProvider!,
      ];
      final activeStates = <OnlineBibleAvailabilityState>[];
      for (final p in providers) {
        final state = _providerUnavailable[p];
        if (state != null && now.isBefore(state.retryAt)) {
          activeStates.add(state);
        }
      }
      if (activeStates.length != providers.length) continue;

      var combinedReason = OnlineBibleUnavailableReason.temporarilyUnavailable;
      var minRetryAt = activeStates.first.retryAt;
      for (final state in activeStates) {
        if (state.retryAt.isBefore(minRetryAt)) minRetryAt = state.retryAt;
        if (state.reason == OnlineBibleUnavailableReason.rateLimited ||
            (state.reason == OnlineBibleUnavailableReason.accessUnavailable &&
                combinedReason ==
                    OnlineBibleUnavailableReason.temporarilyUnavailable)) {
          combinedReason = state.reason;
        }
      }
      final remaining = minRetryAt.difference(now);
      _markUnavailable(
        config.versionId,
        combinedReason,
        cooldown: remaining.inSeconds > 0 ? remaining : const Duration(seconds: 1),
      );
    }
  }

  static final List<({String versionId, int bookNumber, int chapter})> _prefetchQueue = [];
  static final Set<String> _queuedKeys = {};
  static bool _isPrefetching = false;

  /// Registers a listener called whenever an online chapter finishes fetching.
  static void addChapterListener(OnlineChapterListener listener) {
    if (!_chapterListeners.contains(listener)) {
      _chapterListeners.add(listener);
    }
  }

  /// Removes a previously registered online chapter listener.
  static void removeChapterListener(OnlineChapterListener listener) {
    _chapterListeners.remove(listener);
  }

  static void _notifyChapterLoaded(
    String versionId,
    int bookNumber,
    int chapter,
    List<Map<String, dynamic>> verses,
  ) {
    for (final listener in List.of(_chapterListeners)) {
      try {
        listener(versionId, bookNumber, chapter, verses);
      } catch (e) {
        debugPrint('Error in OnlineChapterListener: $e');
      }
    }
  }

  /// Fetches a chapter from the live online provider (API.Bible or YouVersion).
  ///
  /// Deduplicates concurrent in-flight requests for the exact same chapter, caches
  /// results in memory, and notifies registered listeners on arrival.
  static Future<List<Map<String, dynamic>>> fetchLiveChapter(
    String versionId,
    int bookNumber,
    int chapter,
  ) async {
    final config = getConfig(versionId);
    if (config == null) return const [];

    final cacheKey = '${versionId.toUpperCase()}_${bookNumber}_$chapter';
    if (_memoryCache.containsKey(cacheKey)) {
      return _memoryCache[cacheKey]!;
    }

    final pending = _inFlight[cacheKey];
    if (pending != null) return pending;

    final future = _doFetchLiveChapter(config, bookNumber, chapter);
    _inFlight[cacheKey] = future;

    try {
      final results = await future;
      if (results.isNotEmpty) {
        _memoryCache[cacheKey] = results;
        _notifyChapterLoaded(versionId, bookNumber, chapter, results);
      }
      return results;
    } finally {
      _inFlight.remove(cacheKey);
    }
  }

  static Future<List<Map<String, dynamic>>> _doFetchLiveChapter(
    OnlineBibleConfig config,
    int bookNumber,
    int chapter,
  ) async {
    if (isUnavailable(config.versionId)) return const [];

    final baseUrl = AppConfig.apiBaseUrl.replaceAll(RegExp(r'/+$'), '');
    final url = '$baseUrl/api/bible/online/${config.versionId}/$bookNumber/$chapter';

    try {
      final res = await _dio.get<dynamic>(
        url,
        options: Options(responseType: ResponseType.json),
      );
      if (res.statusCode == 200 && res.data != null) {
        final dynamic rawData = res.data;
        final Map<String, dynamic> data = rawData is String
            ? jsonDecode(rawData) as Map<String, dynamic>
            : (rawData as Map<String, dynamic>);
        final rawVerses = data['verses'];
        if (rawVerses is List) {
          final verses = rawVerses
              .whereType<Map>()
              .map((v) => Map<String, dynamic>.from(v))
              .toList();
          if (verses.isNotEmpty) {
            _clearUnavailable(config.versionId);
            return verses;
          }
        }
      }
      // A single absent or empty chapter does not disable the translation.
    } catch (error) {
      final reason = _reasonForError(error);
      final retryAfter = _retryAfterDuration(error);
      if (reason != OnlineBibleUnavailableReason.temporarilyUnavailable ||
          retryAfter != null) {
        _markUnavailable(config.versionId, reason, cooldown: retryAfter);
      }
      if (config.fallbackProvider == null &&
          reason == OnlineBibleUnavailableReason.rateLimited) {
        _markProviderUnavailable(config.provider, reason, cooldown: retryAfter);
      }
      debugPrint('OnlineBibleService backend fetch failed for ${config.versionId}: $error');
    }
    return const [];
  }

  /// Asynchronously prefetches adjacent chapters before and after the anchor
  /// chapter in the background so that reading navigation is instantaneous.
  static void prefetchAdjacentChapters(
    String versionId,
    int bookNumber,
    int chapter, {
    int radius = 1,
    Future<bool> Function(int book, int ch)? isCachedLocally,
  }) {
    if (!isOnlineVersion(versionId) || isUnavailable(versionId)) return;

    // Next chapters (+1, +2, ...)
    var next = nextBibleChapter(bookNumber, chapter);
    for (int i = 0; i < radius && next != null; i++) {
      _enqueuePrefetch(versionId, next.$1, next.$2, isCachedLocally);
      next = nextBibleChapter(next.$1, next.$2);
    }

    // Previous chapters (-1, -2, ...)
    var prev = prevBibleChapter(bookNumber, chapter);
    for (int i = 0; i < radius && prev != null; i++) {
      _enqueuePrefetch(versionId, prev.$1, prev.$2, isCachedLocally);
      prev = prevBibleChapter(prev.$1, prev.$2);
    }
  }

  static void _enqueuePrefetch(
    String versionId,
    int bookNumber,
    int chapter,
    Future<bool> Function(int book, int ch)? isCachedLocally,
  ) {
    final key = '${versionId.toUpperCase()}_${bookNumber}_$chapter';
    if (_memoryCache.containsKey(key) ||
        _queuedKeys.contains(key) ||
        _inFlight.containsKey(key)) {
      return;
    }

    _queuedKeys.add(key);
    _prefetchQueue.add((versionId: versionId, bookNumber: bookNumber, chapter: chapter));
    _drainPrefetchQueue(isCachedLocally);
  }

  static Future<void> _drainPrefetchQueue(
    Future<bool> Function(int book, int ch)? isCachedLocally,
  ) async {
    if (_isPrefetching) return;
    _isPrefetching = true;

    try {
      while (_prefetchQueue.isNotEmpty) {
        final task = _prefetchQueue.removeAt(0);
        final key = '${task.versionId.toUpperCase()}_${task.bookNumber}_${task.chapter}';
        _queuedKeys.remove(key);

        if (_memoryCache.containsKey(key) || isUnavailable(task.versionId)) continue;

        if (isCachedLocally != null) {
          try {
            final alreadyCached = await isCachedLocally(task.bookNumber, task.chapter);
            if (alreadyCached) continue;
          } catch (_) {}
        }

        try {
          await fetchLiveChapter(task.versionId, task.bookNumber, task.chapter);
        } catch (_) {}

        // Courteous throttle between background prefetch requests so API limits are respected
        await Future<void>.delayed(const Duration(milliseconds: 300));
      }
    } finally {
      _isPrefetching = false;
    }
  }
}
