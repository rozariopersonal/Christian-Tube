import 'dart:async';
import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';
import '../../../core/models/user_preference.dart';
import '../../../core/services/user_preference_service.dart';
import '../services/audio_playback_policy.dart';
import 'audio_player_controller.dart';

/// Bridges [UserPreference.audioNavigationPlayback] (`keepPlaying` | `pause`),
/// route transitions, and app lifecycle foreground state to
/// [AudioPlayerController] / [AudioPlaybackPolicy].
class AudioNavigationPlaybackController extends ChangeNotifier
    with WidgetsBindingObserver {
  static final AudioNavigationPlaybackController instance =
      AudioNavigationPlaybackController();

  final AudioPlayerController _playerController;
  final UserPreferenceService _preferenceService;

  GoRouter? _attachedRouter;
  bool _observingLifecycle = false;
  bool _disposed = false;

  AudioNavigationPlaybackController({
    AudioPlayerController? playerController,
    UserPreferenceService? preferenceService,
    bool observeLifecycle = false,
  })  : _playerController = playerController ?? AudioPlayerController.instance,
        _preferenceService =
            preferenceService ?? UserPreferenceService.instance {
    _syncPreferenceToPolicy();
    _preferenceService.addListener(_onPreferenceChanged);
    if (observeLifecycle) {
      startObservingLifecycle();
    }
  }

  /// Current navigation playback mode (`keepPlaying` or `pause`).
  AudioNavigationPlayback get mode => _playerController.policy.navigation;

  bool get shouldPauseOnNavigation => mode == AudioNavigationPlayback.pause;

  /// Attaches to a [GoRouter] to automatically commit route changes.
  void attachRouter(GoRouter router) {
    if (identical(_attachedRouter, router)) return;
    detachRouter();
    _attachedRouter = router;
    router.routerDelegate.addListener(_onRouterChanged);
    final initialPath = router.routeInformationProvider.value.uri.path;
    if (initialPath.isNotEmpty) {
      onRouteChanged(initialPath);
    }
  }

  /// Detaches from any previously attached [GoRouter].
  void detachRouter() {
    final router = _attachedRouter;
    if (router != null) {
      router.routerDelegate.removeListener(_onRouterChanged);
      _attachedRouter = null;
    }
  }

  /// Registers this controller with [WidgetsBinding] to track foreground state.
  void startObservingLifecycle() {
    if (_observingLifecycle) return;
    WidgetsBinding.instance.addObserver(this);
    _observingLifecycle = true;
  }

  /// Stops observing [WidgetsBinding] lifecycle events.
  void stopObservingLifecycle() {
    if (!_observingLifecycle) return;
    WidgetsBinding.instance.removeObserver(this);
    _observingLifecycle = false;
  }

  /// Updates the user's `audioNavigationPlayback` preference and applies it
  /// immediately to [AudioPlaybackPolicy].
  Future<void> setMode(AudioNavigationPlayback nextMode) async {
    final prefValue = nextMode == AudioNavigationPlayback.pause
        ? UserPreference.audioNavPause
        : UserPreference.audioNavKeepPlaying;
    await _preferenceService.setAudioNavigationPlayback(prefValue);
    _syncPreferenceToPolicy();
  }

  /// Commits a route [path] transition.
  ///
  /// When leaving an `/audio` route while [mode] is
  /// [AudioNavigationPlayback.pause], pauses the playback engine cleanly and
  /// returns `true`.
  bool onRouteChanged(String path) {
    final triggeredPause = _playerController.policy.commitRoute(path);
    if (triggeredPause) {
      unawaited(_playerController.pause());
    }
    return triggeredPause;
  }

  /// Updates the policy foreground flag from [AppLifecycleState].
  void onAppLifecycleStateChanged(AppLifecycleState state) {
    final isForeground = state == AppLifecycleState.resumed ||
        state == AppLifecycleState.inactive;
    _playerController.policy.setForeground(isForeground);
    if (!_playerController.policy.state.mayPlay &&
        (_playerController.state.isPlaying ||
            _playerController.state.isLoading)) {
      unawaited(_playerController.pause());
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    onAppLifecycleStateChanged(state);
  }

  void _onRouterChanged() {
    final router = _attachedRouter;
    if (router == null) return;
    final path = router.routeInformationProvider.value.uri.path;
    if (path.isNotEmpty) {
      onRouteChanged(path);
    }
  }

  void _onPreferenceChanged() {
    _syncPreferenceToPolicy();
  }

  void _syncPreferenceToPolicy() {
    final prefMode = _preferenceService.preferences.audioNavigationPlayback;
    final resolved = prefMode == UserPreference.audioNavPause
        ? AudioNavigationPlayback.pause
        : AudioNavigationPlayback.keepPlaying;
    final changed = _playerController.policy.navigation != resolved;
    _playerController.policy.setNavigation(resolved);
    if (!_playerController.policy.state.mayPlay &&
        (_playerController.state.isPlaying ||
            _playerController.state.isLoading)) {
      unawaited(_playerController.pause());
    }
    if (changed && !_disposed) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    detachRouter();
    stopObservingLifecycle();
    _preferenceService.removeListener(_onPreferenceChanged);
    super.dispose();
  }
}
