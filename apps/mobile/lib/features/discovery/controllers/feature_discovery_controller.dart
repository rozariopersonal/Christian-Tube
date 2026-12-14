import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/analytics/analytics_service.dart';
import '../models/feature_recommendation.dart';
import '../services/feature_discovery_service.dart';

/// Immutable UI state exposed by [FeatureDiscoveryController].
@immutable
class FeatureDiscoveryState {
  final bool isLoading;
  final FeatureRecommendation? recommendation;
  final bool dismissed;

  const FeatureDiscoveryState({
    this.isLoading = false,
    this.recommendation,
    this.dismissed = false,
  });
}

/// Manages loading, local 14-day per-feature and 3-day global dismissal
/// cooldowns, deduplicated impression reporting, and conversion tracking for a
/// single discovery surface.
class FeatureDiscoveryController extends ChangeNotifier {
  static const String dismissedPrefPrefix = 'ct_dismissed_nudge_';
  static const String globalDismissKey = 'ct_global_nudge_dismissed_at';
  static const Duration cooldownDuration = Duration(days: 14);
  static const Duration globalDismissCooldown = Duration(days: 3);

  final FeatureDiscoveryService _service;
  final AnalyticsService _analyticsService;
  final DateTime Function() _clock;
  final Set<String> _shownNudgeIds = <String>{};

  FeatureDiscoveryState _state = const FeatureDiscoveryState();
  bool _disposed = false;

  FeatureDiscoveryController({
    FeatureDiscoveryService? service,
    AnalyticsService? analyticsService,
    DateTime Function()? clock,
  })  : _service = service ?? FeatureDiscoveryService(),
        _analyticsService = analyticsService ?? AnalyticsService.instance,
        _clock = clock ?? DateTime.now;

  FeatureDiscoveryState get state => _state;

  bool _isGloballyDismissed(SharedPreferences? prefs) {
    if (prefs == null) return false;
    final dismissedAtMs = prefs.getInt(globalDismissKey);
    if (dismissedAtMs == null) return false;
    final nowMs = _clock().millisecondsSinceEpoch;
    return nowMs - dismissedAtMs < globalDismissCooldown.inMilliseconds;
  }

  Future<bool> _isLocallyDismissed(
    SharedPreferences? prefs,
    String featureKey,
  ) async {
    if (prefs == null || featureKey.isEmpty) return false;
    final storedMs = prefs.getInt('$dismissedPrefPrefix$featureKey');
    if (storedMs == null) return false;
    return storedMs > _clock().millisecondsSinceEpoch;
  }

  void _emitState(FeatureDiscoveryState next) {
    if (_disposed) return;
    _state = next;
    notifyListeners();
  }

  /// Loads recommendations for [surface], filters out locally dismissed
  /// features, selects the first eligible recommendation, and emits `shown`
  /// at most once per `nudgeId`.
  Future<void> load(String surface) async {
    _emitState(
      FeatureDiscoveryState(
        isLoading: true,
        recommendation: _state.recommendation,
        dismissed: _state.dismissed,
      ),
    );

    final result = await _service.fetchRecommendations(surface: surface);
    if (_disposed) return;

    SharedPreferences? prefs;
    try {
      prefs = await SharedPreferences.getInstance();
    } catch (_) {}
    if (_disposed) return;

    FeatureRecommendation? picked;
    if (!_isGloballyDismissed(prefs)) {
      for (final rec in result.recommendations) {
        if (await _isLocallyDismissed(prefs, rec.featureKey)) {
          continue;
        }
        picked = rec;
        break;
      }
    }
    if (_disposed) return;

    _emitState(
      FeatureDiscoveryState(
        isLoading: false,
        recommendation: picked,
        dismissed: false,
      ),
    );

    if (picked != null && _shownNudgeIds.add(picked.nudgeId)) {
      _analyticsService.trackNudgeEvent(
        'nudge_shown',
        picked.featureKey,
        nudgeId: picked.nudgeId,
        cohort: picked.cohort,
        triggerReason: picked.triggerReason,
      );
      await _service.sendFeedback(recommendation: picked, action: 'shown');
    }
  }

  /// Records click telemetry, clears the card, and navigates to the target
  /// route via [navigate].
  Future<void> accept(void Function(String route) navigate) async {
    final rec = _state.recommendation;
    if (rec == null || _state.dismissed) return;

    _emitState(const FeatureDiscoveryState(
      isLoading: false,
      recommendation: null,
      dismissed: false,
    ));

    _analyticsService.trackNudgeEvent(
      'nudge_clicked',
      rec.featureKey,
      nudgeId: rec.nudgeId,
      cohort: rec.cohort,
      triggerReason: rec.triggerReason,
    );

    navigate(rec.targetRoute);

    await _service.sendFeedback(recommendation: rec, action: 'clicked');
  }

  /// Immediately hides the card, persists 14-day per-feature and 3-day global
  /// local cooldowns in `SharedPreferences`, and reports dismissal telemetry.
  Future<void> dismiss() async {
    final rec = _state.recommendation;
    if (rec == null || _state.dismissed) return;

    _emitState(const FeatureDiscoveryState(
      isLoading: false,
      recommendation: null,
      dismissed: true,
    ));

    try {
      final prefs = await SharedPreferences.getInstance();
      final now = _clock();
      final nowMs = now.millisecondsSinceEpoch;
      final dismissedUntilMs =
          now.add(cooldownDuration).millisecondsSinceEpoch;
      await prefs.setInt(
        '$dismissedPrefPrefix${rec.featureKey}',
        dismissedUntilMs,
      );
      await prefs.setInt(globalDismissKey, nowMs);
    } catch (_) {}

    _analyticsService.trackNudgeEvent(
      'nudge_dismissed',
      rec.featureKey,
      nudgeId: rec.nudgeId,
      cohort: rec.cohort,
      triggerReason: rec.triggerReason,
    );

    await _service.sendFeedback(recommendation: rec, action: 'dismissed');
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
