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
  final HeatmapReport? heatmap;
  final SettingsHeatmapReport? settings;
  final ActivityGridReport? activityGrid;
  final HiddenGemsReport? hiddenGems;
  final AiSearchQualityReport? aiSearchQuality;

  const AdminAnalyticsState({
    this.isLoading = false,
    this.isRollingUp = false,
    this.errorMessage,
    this.days = 30,
    this.platform = 'all',
    this.heatmap,
    this.settings,
    this.activityGrid,
    this.hiddenGems,
    this.aiSearchQuality,
  });

  AdminAnalyticsState copyWith({
    bool? isLoading,
    bool? isRollingUp,
    String? errorMessage,
    bool clearError = false,
    int? days,
    String? platform,
    HeatmapReport? heatmap,
    SettingsHeatmapReport? settings,
    ActivityGridReport? activityGrid,
    HiddenGemsReport? hiddenGems,
    AiSearchQualityReport? aiSearchQuality,
    bool clearAiSearchQuality = false,
  }) {
    return AdminAnalyticsState(
      isLoading: isLoading ?? this.isLoading,
      isRollingUp: isRollingUp ?? this.isRollingUp,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      days: days ?? this.days,
      platform: platform ?? this.platform,
      heatmap: heatmap ?? this.heatmap,
      settings: settings ?? this.settings,
      activityGrid: activityGrid ?? this.activityGrid,
      hiddenGems: hiddenGems ?? this.hiddenGems,
      aiSearchQuality: clearAiSearchQuality
          ? null
          : (aiSearchQuality ?? this.aiSearchQuality),
    );
  }
}

/// Manages filter state, loading, and rollup execution for the admin analytics screen.
class AdminAnalyticsController extends ChangeNotifier {
  final AdminAnalyticsService _service;
  AdminAnalyticsState _state;
  bool _disposed = false;

  AdminAnalyticsController({
    AdminAnalyticsService? service,
    AdminAnalyticsState? initialState,
  })  : _service = service ?? AdminAnalyticsService(),
        _state = initialState ?? const AdminAnalyticsState();

  AdminAnalyticsState get state => _state;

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

  /// Fetches heatmap, settings, activity grid, hidden gems, and AI quality for active filters.
  Future<void> load() async {
    final targetDays = _state.days;
    final targetPlatform = _state.platform;
    _emit(_state.copyWith(isLoading: true, clearError: true));

    try {
      final results = await Future.wait<dynamic>([
        _service.getHeatmap(days: targetDays, platform: targetPlatform),
        _service.getSettings(days: targetDays, platform: targetPlatform),
        _service.getActivityGrid(days: targetDays, platform: targetPlatform),
        _service.getHiddenGems(days: targetDays, platform: targetPlatform),
        _tryFetchAiSearchQuality(targetDays, targetPlatform),
      ]);

      // Ignore stale responses if filters changed mid-flight.
      if (_disposed ||
          _state.days != targetDays ||
          _state.platform != targetPlatform) {
        return;
      }

      final aiQuality = results[4] as AiSearchQualityReport?;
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

  /// Updates the platform filter (`all`, `android`, `ios`, `web`) and reloads data.
  Future<void> setPlatform(String platform) async {
    if (_state.platform == platform) return;
    _emit(_state.copyWith(platform: platform, clearError: true));
    await load();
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
