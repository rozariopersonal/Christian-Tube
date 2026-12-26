import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'tutorial_clip.dart';

/// Lifecycle states for the contextual Pop-Up Help FAB.
enum TutorialPromptMode {
  hidden,
  expanded,
  mini,
  dismissed,
}

typedef SharedPrefsLoader = Future<SharedPreferences> Function();

/// Manages the lifecycle and persistence of a screen's Pop-Up Help FAB.
///
/// Unless previously dismissed, waits [expandDelay] after screen entry, reveals
/// the pill FAB, and auto-collapses to the compact `?` FAB after [collapseDelay].
class TutorialPromptController extends ChangeNotifier {
  TutorialPromptController({
    required this.clip,
    SharedPrefsLoader? prefsLoader,
    this.expandDelay = const Duration(milliseconds: 650),
    this.collapseDelay = const Duration(milliseconds: 5350),
  }) : _prefsLoader = prefsLoader ?? SharedPreferences.getInstance;

  final TutorialClip clip;
  final SharedPrefsLoader _prefsLoader;
  final Duration expandDelay;
  final Duration collapseDelay;

  TutorialPromptMode _mode = TutorialPromptMode.hidden;
  Timer? _expandTimer;
  Timer? _collapseTimer;
  bool _disposed = false;

  TutorialPromptMode get mode => _mode;

  /// Loads persistence and starts the timed reveal/collapse sequence.
  Future<void> initialize() async {
    bool isDismissed = false;
    try {
      final prefs = await _prefsLoader();
      isDismissed = prefs.getBool(clip.prefKey) ?? false;
    } catch (_) {
      // Non-fatal: fall back to showing the prompt if prefs cannot be read.
    }
    if (_disposed) return;

    if (isDismissed) {
      _setMode(TutorialPromptMode.dismissed);
      return;
    }

    _scheduleSequence();
  }

  void _scheduleSequence() {
    _cancelTimers();
    _setMode(TutorialPromptMode.hidden);
    _expandTimer = Timer(expandDelay, () {
      if (_disposed || _mode == TutorialPromptMode.dismissed) return;
      _setMode(TutorialPromptMode.expanded);
      _collapseTimer = Timer(collapseDelay, () {
        if (_disposed || _mode != TutorialPromptMode.expanded) return;
        _setMode(TutorialPromptMode.mini);
      });
    });
  }

  /// Marks the prompt as permanently dismissed on this feature screen.
  Future<void> dismiss() async {
    _cancelTimers();
    _setMode(TutorialPromptMode.dismissed);
    try {
      final prefs = await _prefsLoader();
      await prefs.setBool(clip.prefKey, true);
    } catch (_) {
      // Ignore persistence write failures; UI state already reflects dismissal.
    }
  }

  /// Collapses an expanded pill to the compact `?` button once opened.
  void markOpened() {
    _collapseTimer?.cancel();
    _collapseTimer = null;
    if (_mode == TutorialPromptMode.expanded) {
      _setMode(TutorialPromptMode.mini);
    }
  }

  void _setMode(TutorialPromptMode next) {
    if (_disposed || _mode == next) return;
    _mode = next;
    notifyListeners();
  }

  void _cancelTimers() {
    _expandTimer?.cancel();
    _expandTimer = null;
    _collapseTimer?.cancel();
    _collapseTimer = null;
  }

  @override
  void dispose() {
    _disposed = true;
    _cancelTimers();
    super.dispose();
  }
}
