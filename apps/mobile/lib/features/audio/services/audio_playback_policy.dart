import 'package:flutter/foundation.dart';
import '../../../core/services/audio_video_focus_registry.dart';
import '../models/playback_state.dart';

enum AudioNavigationPlayback { keepPlaying, pause }

/// Immutable snapshot of the single-authority playback policy state.
@immutable
class AudioPolicyState {
  final bool wantsPlayback;
  final int commandRevision;
  final int sourceGeneration;
  final Map<String, AudioFocusOwner> blockers;
  final bool isForeground;
  final bool isSessionDismissed;
  final VideoAudioHandoffState? videoHandoffState;

  const AudioPolicyState({
    this.wantsPlayback = false,
    this.commandRevision = 0,
    this.sourceGeneration = 0,
    this.blockers = const {},
    this.isForeground = true,
    this.isSessionDismissed = false,
    this.videoHandoffState,
  });

  /// Engine playback is permitted if and only if user intent is playing,
  /// no focus blockers remain, and the session has not been dismissed.
  bool get mayPlay => wantsPlayback && blockers.isEmpty && !isSessionDismissed;
}

/// Sole decision point for playback intent, pause-during-load invalidation,
/// composable focus blockers, navigation playback policy, and video handoff.
///
/// Engine commands stay in `AudioPlayerController`; this policy is pure and
/// synchronously testable.
class AudioPlaybackPolicy extends ChangeNotifier {
  AudioPolicyState _state = const AudioPolicyState();
  AudioPolicyState get state => _state;

  AudioNavigationPlayback _navigation = AudioNavigationPlayback.keepPlaying;
  AudioNavigationPlayback get navigation => _navigation;

  String? _lastPath;
  final Map<String, int> _resumeRevisions = <String, int>{};
  final Map<String, int> _acquiredRevisions = <String, int>{};
  int _lastExplicitPlayRevision = -1;

  void _emit({
    bool? wants,
    bool? foreground,
    bool? dismissed,
    bool command = false,
    bool source = false,
    Map<String, AudioFocusOwner>? blockers,
    VideoAudioHandoffState? videoHandoffState,
    bool clearVideoHandoffState = false,
  }) {
    _state = AudioPolicyState(
      wantsPlayback: wants ?? _state.wantsPlayback,
      commandRevision: _state.commandRevision + (command ? 1 : 0),
      sourceGeneration: _state.sourceGeneration + (source ? 1 : 0),
      blockers: Map.unmodifiable(blockers ?? _state.blockers),
      isForeground: foreground ?? _state.isForeground,
      isSessionDismissed: dismissed ?? _state.isSessionDismissed,
      videoHandoffState: clearVideoHandoffState
          ? null
          : (videoHandoffState ?? _state.videoHandoffState),
    );
    notifyListeners();
  }

  void setNavigation(AudioNavigationPlayback value) {
    if (_navigation == value) return;
    _navigation = value;
    if (_state.blockers.values.contains(AudioFocusOwner.shorts)) {
      pause();
    }
  }

  /// Records a committed route path. If leaving an Audio route while
  /// [navigation] is [AudioNavigationPlayback.pause], pauses playback cleanly.
  ///
  /// Returns `true` if the transition triggered a pause.
  bool commitRoute(String path) {
    final previous = _lastPath;
    _lastPath = path;
    if (previous == null || previous == path) return false;
    if (isAudioRoute(previous) &&
        !isAudioRoute(path) &&
        _navigation == AudioNavigationPlayback.pause) {
      pause();
      return true;
    }
    return false;
  }

  static bool isAudioRoute(String path) =>
      path == '/audio' || path.startsWith('/audio/');

  /// Records explicit user play intent and returns the authorized
  /// `sourceGeneration` token.
  int play({bool newSource = false}) {
    _resumeRevisions.clear();
    final blockers = Map<String, AudioFocusOwner>.from(_state.blockers)
      ..removeWhere((_, owner) => owner == AudioFocusOwner.output);
    _emit(
      wants: true,
      dismissed: false,
      command: true,
      source: newSource,
      blockers: blockers,
    );
    _lastExplicitPlayRevision = _state.commandRevision;
    return _state.sourceGeneration;
  }

  /// Records explicit or policy-driven pause intent.
  ///
  /// Always increments `sourceGeneration` so any in-flight track load is
  /// invalidated and will never call `engine.play()` once it resolves.
  void pause() {
    _resumeRevisions.clear();
    _emit(wants: false, command: true, source: true);
  }

  /// Stops and dismisses the current audio session.
  void dismissSession() {
    _resumeRevisions.clear();
    _emit(
      wants: false,
      dismissed: true,
      command: true,
      source: true,
      clearVideoHandoffState: true,
    );
  }

  void invalidateAutomaticResume() {
    _resumeRevisions.clear();
    _emit(command: true);
  }

  /// Acquires a focus blocker lease.
  ///
  /// `video` and `output` blockers pause audio permanently (never auto-resume).
  /// `shorts` and `system` blockers suspend playback and may resume only if
  /// no newer command invalidated them and platform rules permit.
  void acquire(String token, AudioFocusOwner owner) {
    if (_state.blockers.containsKey(token)) return;
    _acquiredRevisions[token] = _state.commandRevision;
    if (owner == AudioFocusOwner.video || owner == AudioFocusOwner.output) {
      pause();
    } else if (_state.wantsPlayback) {
      _resumeRevisions[token] = _state.commandRevision;
    }
    _emit(blockers: {..._state.blockers, token: owner});
  }

  /// Releases a focus blocker lease.
  void release(String token, {bool systemAllowsResume = true}) {
    final owner = _state.blockers[token];
    if (owner == null) return;
    final revision = _resumeRevisions.remove(token);
    final eligible = revision != null &&
        revision == _state.commandRevision &&
        (owner != AudioFocusOwner.shorts ||
            (_navigation == AudioNavigationPlayback.keepPlaying &&
                _state.isForeground)) &&
        (owner != AudioFocusOwner.system || systemAllowsResume);
    // A newer explicit Play after acquire keeps its own intent.
    final newerIntent = _lastExplicitPlayRevision >
        (_acquiredRevisions.remove(token) ?? _state.commandRevision);
    _emit(
      wants: (eligible || newerIntent) ? _state.wantsPlayback : false,
      blockers: Map<String, AudioFocusOwner>.of(_state.blockers)..remove(token),
    );
  }

  void setForeground(bool value) {
    if (!value && _state.blockers.values.contains(AudioFocusOwner.shorts)) {
      pause();
    }
    _emit(foreground: value);
  }

  /// Begins a Screen-Off Video -> Audio handoff atomically, clearing any
  /// stale `video` blockers and returning the authorized `sourceGeneration`.
  int beginVideoHandoff(VideoAudioHandoffState handoff) {
    _resumeRevisions.clear();
    final blockers = Map<String, AudioFocusOwner>.from(_state.blockers)
      ..removeWhere(
        (_, owner) =>
            owner == AudioFocusOwner.video || owner == AudioFocusOwner.output,
      );
    _emit(
      wants: true,
      dismissed: false,
      command: true,
      source: true,
      blockers: blockers,
      videoHandoffState: handoff,
    );
    _lastExplicitPlayRevision = _state.commandRevision;
    return _state.sourceGeneration;
  }

  void markHandoffPausedOnLockScreen() {
    final current = _state.videoHandoffState;
    if (current == null || current.pausedOnLockScreen) return;
    _emit(
      videoHandoffState: current.copyWith(pausedOnLockScreen: true),
    );
  }

  void markHandoffTrackChanged() {
    final current = _state.videoHandoffState;
    if (current == null || current.trackChangedDuringBackground) return;
    _emit(
      videoHandoffState: current.copyWith(trackChangedDuringBackground: true),
    );
  }

  void markHandoffInvalidatedBySleepTimer() {
    final current = _state.videoHandoffState;
    if (current == null || current.invalidatedBySleepTimer) return;
    _emit(
      videoHandoffState: current.copyWith(invalidatedBySleepTimer: true),
    );
  }

  void clearVideoHandoff() {
    if (_state.videoHandoffState == null) return;
    _emit(clearVideoHandoffState: true);
  }

  /// Returns `true` iff [generation] is still the latest authorized load and
  /// all playback invariants currently hold.
  bool permitsGeneration(int generation) =>
      _state.mayPlay && generation == _state.sourceGeneration;
}
