import 'package:flutter/foundation.dart';

import '../../../core/analytics/analytics_service.dart';
import '../models/tour_models.dart';
import '../services/help_preferences_service.dart';

/// Immutable snapshot of guided tour, contextual tip, and Help Hub language
/// state exposed by [HelpTourController].
@immutable
class HelpTourState {
  static const Object _unset = Object();

  final TourId? activeTour;
  final int stepIndex;
  final bool isInitialized;
  final Set<ContextualTipId> dismissedTips;
  final String? langOverride;

  const HelpTourState({
    this.activeTour,
    this.stepIndex = 0,
    this.isInitialized = false,
    this.dismissedTips = const <ContextualTipId>{},
    this.langOverride,
  });

  bool get isTourActive => activeTour != null;

  List<TourStepSpec> get activeSteps =>
      activeTour == null ? const <TourStepSpec>[] : tourStepsFor(activeTour!);

  TourStepSpec? get currentStep {
    final steps = activeSteps;
    if (stepIndex < 0 || stepIndex >= steps.length) return null;
    return steps[stepIndex];
  }

  HelpTourState copyWith({
    Object? activeTour = _unset,
    int? stepIndex,
    bool? isInitialized,
    Set<ContextualTipId>? dismissedTips,
    Object? langOverride = _unset,
  }) {
    return HelpTourState(
      activeTour: identical(activeTour, _unset)
          ? this.activeTour
          : activeTour as TourId?,
      stepIndex: stepIndex ?? this.stepIndex,
      isInitialized: isInitialized ?? this.isInitialized,
      dismissedTips: dismissedTips ?? this.dismissedTips,
      langOverride: identical(langOverride, _unset)
          ? this.langOverride
          : langOverride as String?,
    );
  }
}

/// Manages guided tour playback, contextual tip visibility, first-run handoff,
/// and Help Hub language override persistence.
class HelpTourController extends ChangeNotifier {
  static final HelpTourController instance = HelpTourController();

  final HelpPreferencesService _preferences;
  final AnalyticsService _analytics;

  HelpTourState _state = const HelpTourState();

  HelpTourController({
    HelpPreferencesService? preferences,
    AnalyticsService? analytics,
  })  : _preferences = preferences ?? HelpPreferencesService(),
        _analytics = analytics ?? AnalyticsService.instance;

  HelpTourState get state => _state;

  /// Loads persisted dismissed tips and language override. Idempotent unless
  /// [force] is true.
  Future<void> initialize({bool force = false}) async {
    if (_state.isInitialized && !force) return;
    final dismissed = await _preferences.loadDismissedTips();
    final langOverride = await _preferences.getLangOverride();
    _state = _state.copyWith(
      isInitialized: true,
      dismissedTips: Set<ContextualTipId>.unmodifiable(dismissed),
      langOverride: langOverride,
    );
    notifyListeners();
  }

  /// Marks the first-run app overview tour as pending if it has not already
  /// been completed.
  Future<void> markFirstRunTourPending() async {
    final completed = await _preferences.isTourCompleted(TourId.appOverview);
    if (!completed) {
      await _preferences.setFirstRunTourPending(true);
    }
  }

  /// Starts [TourId.appOverview] if a first-run tour is pending and not yet
  /// completed, clearing the pending flag either way.
  Future<bool> maybeStartPendingFirstRunTour() async {
    final pending = await _preferences.isFirstRunTourPending();
    if (!pending) return false;
    final completed = await _preferences.isTourCompleted(TourId.appOverview);
    await _preferences.setFirstRunTourPending(false);
    if (completed) return false;
    startTour(TourId.appOverview);
    return true;
  }

  /// Begins the guided tour [id] from step 0.
  void startTour(TourId id) {
    _state = _state.copyWith(
      activeTour: id,
      stepIndex: 0,
    );
    notifyListeners();
    _analytics.trackFeatureAction(
      'help',
      'tour_started',
      metadata: <String, dynamic>{'tour_id': id.storageKey},
    );
  }

  /// Advances to the next step or completes the active tour if on the last
  /// step.
  Future<void> nextStep() async {
    final tour = _state.activeTour;
    if (tour == null) return;
    final steps = tourStepsFor(tour);
    if (_state.stepIndex + 1 < steps.length) {
      _state = _state.copyWith(stepIndex: _state.stepIndex + 1);
      notifyListeners();
      return;
    }

    _state = _state.copyWith(
      activeTour: null,
      stepIndex: 0,
    );
    notifyListeners();
    await _preferences.setTourCompleted(tour, true);
    _analytics.trackFeatureAction(
      'help',
      'tour_completed',
      metadata: <String, dynamic>{'tour_id': tour.storageKey},
    );
  }

  /// Moves back one step when possible.
  void previousStep() {
    if (_state.activeTour == null || _state.stepIndex <= 0) return;
    _state = _state.copyWith(stepIndex: _state.stepIndex - 1);
    notifyListeners();
  }

  /// Dismisses the active tour, marks it completed so it does not auto-replay,
  /// and records analytics with [reason].
  Future<void> dismissActiveTour({String reason = 'skipped'}) async {
    final tour = _state.activeTour;
    if (tour == null) return;
    final step = _state.stepIndex;
    _state = _state.copyWith(
      activeTour: null,
      stepIndex: 0,
    );
    notifyListeners();
    await _preferences.setTourCompleted(tour, true);
    _analytics.trackFeatureAction(
      'help',
      'tour_skipped',
      metadata: <String, dynamic>{
        'tour_id': tour.storageKey,
        'step_index': step,
        'reason': reason,
      },
    );
  }

  /// Permanently dismisses contextual tip [id].
  Future<void> dismissTip(ContextualTipId id) async {
    if (!_state.dismissedTips.contains(id)) {
      final updated = Set<ContextualTipId>.unmodifiable(
        <ContextualTipId>{..._state.dismissedTips, id},
      );
      _state = _state.copyWith(dismissedTips: updated);
      notifyListeners();
    }
    await _preferences.setTipDismissed(id, true);
    _analytics.trackFeatureAction(
      'help',
      'tip_dismissed',
      metadata: <String, dynamic>{'tip_id': id.storageKey},
    );
  }

  /// Returns whether contextual tip [id] should currently be displayed.
  bool isTipVisible(ContextualTipId id) {
    return _state.isInitialized && !_state.dismissedTips.contains(id);
  }

  /// Updates the Help Hub language override (`null` or empty resets to auto).
  Future<void> setLangOverride(String? code) async {
    final trimmed = code?.trim();
    final normalized = (trimmed == null || trimmed.isEmpty) ? null : trimmed;
    _state = _state.copyWith(langOverride: normalized);
    notifyListeners();
    await _preferences.setLangOverride(normalized);
    _analytics.trackFeatureAction(
      'help',
      'help_lang_changed',
      metadata: <String, dynamic>{'lang': normalized ?? 'auto'},
    );
  }

  /// Resets all tour completions and tip dismissals (preserving language
  /// override).
  Future<void> resetAll() async {
    await _preferences.resetToursAndTips();
    _state = _state.copyWith(
      activeTour: null,
      stepIndex: 0,
      dismissedTips: const <ContextualTipId>{},
    );
    notifyListeners();
    _analytics.trackFeatureAction('help', 'tours_reset');
  }
}
