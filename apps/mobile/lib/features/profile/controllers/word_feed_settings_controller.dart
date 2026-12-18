import 'package:flutter/foundation.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../../core/services/lockscreen_screensaver_service.dart';
import '../../../core/services/lockscreen_word_feed_service.dart';
import '../../../core/services/user_preference_service.dart';

@immutable
class WordFeedSettingsState {
  final bool supported;
  final bool screensaver;
  final bool notification;
  final int interval;
  final bool busy;
  const WordFeedSettingsState(
    this.supported,
    this.screensaver,
    this.notification,
    this.interval,
    this.busy,
  );
}

class WordFeedSettingsController extends ChangeNotifier {
  final LockScreenWordFeedService feed;
  final LockScreenScreensaverService saver;
  final UserPreferenceService preferences;
  bool _pendingOverlay = false;
  bool _busy = false;
  bool _disposed = false;
  late WordFeedSettingsState _state;
  WordFeedSettingsState get state => _state;

  WordFeedSettingsController({
    LockScreenWordFeedService? feed,
    LockScreenScreensaverService? saver,
    UserPreferenceService? preferences,
  })  : feed = feed ?? LockScreenWordFeedService.instance,
        saver = saver ?? LockScreenScreensaverService.instance,
        preferences = preferences ?? UserPreferenceService.instance {
    _state = _snapshot();
    this.feed.addListener(_changed);
    this.saver.addListener(_changed);
  }

  WordFeedSettingsState _snapshot() => WordFeedSettingsState(
        saver.isSupported,
        saver.isEnabled,
        feed.isEnabled,
        feed.intervalMinutes,
        _busy,
      );

  void _changed() {
    _state = _snapshot();
    if (!_disposed) notifyListeners();
  }

  Future<T> _run<T>(Future<T> Function() action) async {
    _busy = true;
    _changed();
    try {
      return await action();
    } finally {
      _busy = false;
      _changed();
    }
  }

  Future<void> setScreensaver(bool enabled) async {
    if (_busy) return;
    await _run(() async {
      if (enabled && !await saver.canDrawOverlays()) {
        _pendingOverlay = true;
        await saver.requestOverlayPermission();
      } else {
        await saver.setEnabled(enabled);
      }
    });
  }

  Future<void> resumed() async {
    if (!_pendingOverlay || _busy) return;
    _pendingOverlay = false;
    await _run(() async {
      if (await saver.canDrawOverlays()) await saver.setEnabled(true);
    });
  }

  Future<bool> setNotification(bool enabled) async {
    if (_busy) return false;
    return _run(() async {
      if (enabled && !await feed.checkAndRequestPermission()) return false;
      await preferences.savePreferences(
        preferences.preferences.copyWith(
          lockScreenWordFeedEnabled: enabled,
          lockScreenRefreshIntervalMinutes: feed.intervalMinutes,
        ),
      );
      return !enabled || preferences.preferences.lockScreenWordFeedEnabled;
    });
  }

  Future<void> setInterval(int minutes) async {
    if (_busy) return;
    await _run(() async {
      await feed.setIntervalMinutes(minutes);
      await preferences.savePreferences(
        preferences.preferences.copyWith(
          lockScreenRefreshIntervalMinutes: minutes,
        ),
      );
    });
  }

  Future<void> refresh() async {
    if (_busy) return;
    await _run(() => feed.rotateNextWord());
  }

  Future<void> openDreamSettings() => saver.openDreamSettings();
  Future<void> openNotificationSettings() async {
    await openAppSettings();
  }

  @override
  void dispose() {
    _disposed = true;
    feed.removeListener(_changed);
    saver.removeListener(_changed);
    super.dispose();
  }
}
