import 'package:flutter/foundation.dart';
import '../models/admin_analytics_models.dart';
import '../services/admin_analytics_service.dart';

/// Immutable UI state for [AdminAnalyticsScreen].
@immutable
class AdminAnalyticsState {
  final bool isLoading;
  final bool isRollingUp;
  final String? errorMessage;
  final int days;
  final String platform;
  final AdminTimeMode timeMode;
  final String? activityFeatureKey;
  final HeatmapReport? heatmap;
  final SettingsHeatmapReport? settings;
  final ActivityGridReport? activityGrid;
  final HiddenGemsReport? hiddenGems;
  final AiSearchQualityReport? aiSearchQuality;
  final UsageTrendsData? usageTrends;

  const AdminAnalyticsState({
    this.isLoading = false,
    this.isRollingUp = false,
    this.errorMessage,
    this.days = 30,
    this.platform = 'android',
    this.timeMode = AdminTimeMode.ops,
    this.activityFeatureKey,
    this.heatmap,
    this.settings,
    this.activityGrid,
    this.hiddenGems,
    this.aiSearchQuality,
    this.usageTrends,
  });

  AdminAnalyticsState copyWith({
    bool? isLoading,
    bool? isRollingUp,
    String? errorMessage,
    bool clearError = false,
    int? days,
    String? platform,
    AdminTimeMode? timeMode,
    String? activityFeatureKey,
    bool clearActivityFeatureKey = false,
    HeatmapReport? heatmap,
    SettingsHeatmapReport? settings,
    ActivityGridReport? activityGrid,
    HiddenGemsReport? hiddenGems,
    AiSearchQualityReport? aiSearchQuality,
    bool clearAiSearchQuality = false,
    UsageTrendsData? usageTrends,
    bool clearUsageTrends = false,
  }) {
    return AdminAnalyticsState(
      isLoading: isLoading ?? this.isLoading,
      isRollingUp: isRollingUp ?? this.isRollingUp,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      days: days ?? this.days,
      platform: platform ?? this.platform,
      timeMode: timeMode ?? this.timeMode,
      activityFeatureKey: clearActivityFeatureKey
          ? null
          : (activityFeatureKey ?? this.activityFeatureKey),
      heatmap: heatmap ?? this.heatmap,
      settings: settings ?? this.settings,
      activityGrid: activityGrid ?? this.activityGrid,
      hiddenGems: hiddenGems ?? this.hiddenGems,
      aiSearchQuality: clearAiSearchQuality
          ? null
          : (aiSearchQuality ?? this.aiSearchQuality),
      usageTrends:
          clearUsageTrends ? null : (usageTrends ?? this.usageTrends),
    );
  }
}

/// Manages filter state, loading, and rollup execution for the admin analytics screen.
class AdminAnalyticsController extends ChangeNotifier {
  final AdminAnalyticsService _service;
  final int Function()? _localTzOffsetProvider;
  AdminAnalyticsState _state;
  bool _disposed = false;

  AdminAnalyticsController({
    AdminAnalyticsService? service,
    AdminAnalyticsState? initialState,
    int Function()? localTzOffsetProvider,
  })  : _service = service ?? AdminAnalyticsService(),
        _localTzOffsetProvider = localTzOffsetProvider,
        _state = initialState ?? const AdminAnalyticsState();

  AdminAnalyticsState get state => _state;

  /// Admin's clamped local timezone offset in minutes (`-720..840`).
  int get localTzOffsetMinutes {
    final raw = _localTzOffsetProvider?.call() ??
        DateTime.now().timeZoneOffset.inMinutes;
    return raw.clamp(-720, 840);
  }

  /// Effective `tzOffsetMinutes` sent to the API for the active [AdminTimeMode].
  int get effectiveTzOffsetMinutes =>
      _state.timeMode.resolveOffsetMinutes(localTzOffsetMinutes);

  void _emit(AdminAnalyticsState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  Future<AiSearchQualityReport?> _tryFetchAiSearchQuality(
    int days,
    String platform,
  ) async {
    try {
      return await _service.fetchAiSearchQuality(
        days: days,
        platform: platform,
      );
    } catch (_) {
      return null;
    }
  }

  Future<UsageTrendsData?> _tryFetchUsageTrends(
    int days,
    String platform,
    int tzOffsetMinutes,
    String timeBasis,
  ) async {
    try {
      return await _service.fetchUsageTrends(
        days: days,
        platform: platform,
        tzOffsetMinutes: tzOffsetMinutes,
        timeBasis: timeBasis,
      );
    } catch (_) {
      return null;
    }
  }

  /// Fetches heatmap, settings, activity grid, hidden gems, AI quality, and usage trends.
  Future<void> load() async {
    final targetDays = _state.days;
    final targetPlatform = _state.platform;
    final targetTimeMode = _state.timeMode;
    final targetFeatureKey = _state.activityFeatureKey;
    final tzOffset = targetTimeMode.resolveOffsetMinutes(localTzOffsetMinutes);
    final timeBasis = targetTimeMode.apiTimeBasis;
    _emit(_state.copyWith(isLoading: true, clearError: true));

    try {
      final results = await Future.wait<dynamic>([
        _service.getHeatmap(days: targetDays, platform: targetPlatform),
        _service.getSettings(days: targetDays, platform: targetPlatform),
        _service.getActivityGrid(
          days: targetDays,
          platform: targetPlatform,
          tzOffsetMinutes: tzOffset,
          timeBasis: timeBasis,
          featureKey: targetFeatureKey,
        ),
        _service.getHiddenGems(days: targetDays, platform: targetPlatform),
        _tryFetchAiSearchQuality(targetDays, targetPlatform),
        _tryFetchUsageTrends(targetDays, targetPlatform, tzOffset, timeBasis),
      ]);

      // Ignore stale responses if filters changed mid-flight.
      if (_disposed ||
          _state.days != targetDays ||
          _state.platform != targetPlatform ||
          _state.timeMode != targetTimeMode ||
          _state.activityFeatureKey != targetFeatureKey) {
        return;
      }

      final aiQuality = results[4] as AiSearchQualityReport?;
      final usageTrends = results[5] as UsageTrendsData?;
      _emit(
        _state.copyWith(
          isLoading: false,
          clearError: true,
          heatmap: results[0] as HeatmapReport,
          settings: results[1] as SettingsHeatmapReport,
          activityGrid: results[2] as ActivityGridReport,
          hiddenGems: results[3] as HiddenGemsReport,
          aiSearchQuality: aiQuality,
          clearAiSearchQuality: aiQuality == null,
          usageTrends: usageTrends,
          clearUsageTrends: usageTrends == null,
        ),
      );
    } catch (e) {
      if (_disposed) return;
      _emit(
        _state.copyWith(
          isLoading: false,
          errorMessage: 'Failed to load analytics: $e',
        ),
      );
    }
  }

  /// Updates the lookback window (`7`, `30`, or `90` days) and reloads data.
  Future<void> setDays(int days) async {
    if (_state.days == days) return;
    _emit(_state.copyWith(days: days, clearError: true));
    await load();
  }

  /// Keeps the analytics scope pinned to the Android app.
  Future<void> setPlatform(String platform) async {
    if (platform != 'android' || _state.platform == 'android') return;
    _emit(_state.copyWith(platform: 'android', clearError: true));
    await load();
  }

  /// Switches the timezone basis (`ops`, `utc`, `userLocal`) and refreshes time-scoped reports.
  Future<void> setTimeMode(AdminTimeMode mode) async {
    if (_state.timeMode == mode) return;
    if (_state.heatmap == null) {
      _emit(_state.copyWith(timeMode: mode, clearError: true));
      await load();
      return;
    }

    final targetDays = _state.days;
    final targetPlatform = _state.platform;
    final targetFeatureKey = _state.activityFeatureKey;
    final tzOffset = mode.resolveOffsetMinutes(localTzOffsetMinutes);
    final timeBasis = mode.apiTimeBasis;
    _emit(_state.copyWith(timeMode: mode, isLoading: true, clearError: true));

    try {
      final results = await Future.wait<dynamic>([
        _tryFetchUsageTrends(targetDays, targetPlatform, tzOffset, timeBasis),
        _service.getActivityGrid(
          days: targetDays,
          platform: targetPlatform,
          tzOffsetMinutes: tzOffset,
          timeBasis: timeBasis,
          featureKey: targetFeatureKey,
        ),
      ]);

      if (_disposed ||
          _state.days != targetDays ||
          _state.platform != targetPlatform ||
          _state.timeMode != mode ||
          _state.activityFeatureKey != targetFeatureKey) {
        return;
      }

      final usageTrends = results[0] as UsageTrendsData?;
      _emit(
        _state.copyWith(
          isLoading: false,
          clearError: true,
          usageTrends: usageTrends,
          clearUsageTrends: usageTrends == null,
          activityGrid: results[1] as ActivityGridReport,
        ),
      );
    } catch (e) {
      if (_disposed) return;
      _emit(
        _state.copyWith(
          isLoading: false,
          errorMessage: 'Failed to update timezone view: $e',
        ),
      );
    }
  }

  /// Filters the 7x24 activity grid to a specific feature key (`null` or `'all'` resets).
  Future<void> setActivityFeatureKey(String? key) async {
    final trimmed = key?.trim();
    final normalized =
        (trimmed == null || trimmed.isEmpty || trimmed == 'all') ? null : trimmed;
    if (_state.activityFeatureKey == normalized) return;

    if (_state.heatmap == null) {
      _emit(
        _state.copyWith(
          activityFeatureKey: normalized,
          clearActivityFeatureKey: normalized == null,
          clearError: true,
        ),
      );
      await load();
      return;
    }

    final targetDays = _state.days;
    final targetPlatform = _state.platform;
    final targetTimeMode = _state.timeMode;
    final tzOffset = targetTimeMode.resolveOffsetMinutes(localTzOffsetMinutes);
    final timeBasis = targetTimeMode.apiTimeBasis;
    _emit(
      _state.copyWith(
        activityFeatureKey: normalized,
        clearActivityFeatureKey: normalized == null,
        isLoading: true,
        clearError: true,
      ),
    );

    try {
      final grid = await _service.getActivityGrid(
        days: targetDays,
        platform: targetPlatform,
        tzOffsetMinutes: tzOffset,
        timeBasis: timeBasis,
        featureKey: normalized,
      );

      if (_disposed ||
          _state.days != targetDays ||
          _state.platform != targetPlatform ||
          _state.timeMode != targetTimeMode ||
          _state.activityFeatureKey != normalized) {
        return;
      }

      _emit(
        _state.copyWith(
          isLoading: false,
          clearError: true,
          activityGrid: grid,
        ),
      );
    } catch (e) {
      if (_disposed) return;
      _emit(
        _state.copyWith(
          isLoading: false,
          errorMessage: 'Failed to filter activity grid: $e',
        ),
      );
    }
  }

  /// Triggers a backend daily rollup for the active lookback window and reloads data.
  Future<RollupResult?> runRollup() async {
    if (_state.isRollingUp) return null;
    _emit(_state.copyWith(isRollingUp: true, clearError: true));

    try {
      final result = await _service.runRollup(days: _state.days);
      if (_disposed) return result;
      _emit(_state.copyWith(isRollingUp: false));
      await load();
      return result;
    } catch (e) {
      if (_disposed) return null;
      _emit(
        _state.copyWith(
          isRollingUp: false,
          errorMessage: 'Rollup failed: $e',
        ),
      );
      return null;
    }
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
