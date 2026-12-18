import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/lockscreen_screensaver_service.dart';
import 'package:mobile/core/services/lockscreen_word_feed_service.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/profile/controllers/word_feed_settings_controller.dart';
import 'package:mobile/features/profile/screens/word_feed_settings_screen.dart';

class TestFeed extends Fake
    with ChangeNotifier
    implements LockScreenWordFeedService {
  @override
  bool isEnabled = false;
  @override
  int intervalMinutes = 60;
  bool permission = true;
  int rotations = 0;
  @override
  Future<bool> checkAndRequestPermission() async => permission;
  @override
  Future<void> setIntervalMinutes(int minutes) async {
    intervalMinutes = minutes;
    notifyListeners();
  }

  @override
  Future<void> rotateNextWord([dynamic filterOverride]) async {
    rotations++;
  }
}

class TestSaver extends Fake
    with ChangeNotifier
    implements LockScreenScreensaverService {
  @override
  bool isSupported = true;
  @override
  bool isEnabled = false;
  bool permitted = false;
  int requests = 0;
  int opens = 0;
  @override
  Future<bool> canDrawOverlays() async => permitted;
  @override
  Future<void> requestOverlayPermission() async {
    requests++;
  }

  @override
  Future<bool> setEnabled(bool enabled) async {
    isEnabled = enabled;
    notifyListeners();
    return true;
  }

  @override
  Future<void> openDreamSettings() async {
    opens++;
  }
}

class TestPreferences extends Fake implements UserPreferenceService {
  @override
  UserPreference preferences = const UserPreference();
  final TestFeed feed;
  TestPreferences(this.feed);
  @override
  Future<void> savePreferences(
    UserPreference next, {
    AuthService? auth,
    bool syncWithBackend = true,
    bool applyRuntime = true,
    bool syncAll = false,
  }) async {
    preferences = next;
    feed.isEnabled = next.lockScreenWordFeedEnabled;
    feed.notifyListeners();
  }
}

void main() {
  late TestFeed feed;
  late TestSaver saver;
  late TestPreferences prefs;
  late WordFeedSettingsController controller;
  setUp(() {
    feed = TestFeed();
    saver = TestSaver();
    prefs = TestPreferences(feed);
    controller = WordFeedSettingsController(
        feed: feed, saver: saver, preferences: prefs);
  });
  tearDown(() => controller.dispose());

  test('overlay permission resumes only when granted', () async {
    await controller.setScreensaver(true);
    expect(saver.requests, 1);
    await controller.resumed();
    expect(controller.state.screensaver, false);
    await controller.setScreensaver(true);
    saver.permitted = true;
    await controller.resumed();
    expect(controller.state.screensaver, true);
    await controller.openDreamSettings();
    expect(saver.opens, 1);
    await controller.setScreensaver(false);
    expect(controller.state.screensaver, false);
  });

  test('notification permission, intervals and refresh remain independent',
      () async {
    feed.permission = false;
    expect(await controller.setNotification(true), false);
    expect(prefs.preferences.lockScreenWordFeedEnabled, false);
    feed.permission = true;
    expect(await controller.setNotification(true), true);
    for (final minutes in [15, 30, 60, 120, 240, 0]) {
      await controller.setInterval(minutes);
      expect(controller.state.interval, minutes);
      expect(prefs.preferences.lockScreenRefreshIntervalMinutes, minutes);
    }
    await controller.refresh();
    expect(feed.rotations, 1);
    expect(saver.isEnabled, false);
    await controller.setNotification(false);
    expect(controller.state.notification, false);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [
      AppTokens.light,
      AppTokens.dark,
      AppTokens.dark.copyWith(
          background: AppTokens.dark.scrim, surface: AppTokens.dark.scrim)
    ]) {
      testWidgets('word settings at $width with surface ${tokens.surface}',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        feed.isEnabled = true;
        feed.notifyListeners();
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(1.5)),
            child: child!,
          ),
          home: WordFeedSettingsScreen(controller: controller),
        ));
        await tester.pumpAndSettle();
        expect(find.text('Display on Lock Screen'), findsOneWidget);
        await tester.ensureVisible(find.text('Manual Only'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Manual Only'));
        await tester.pumpAndSettle();
        expect(controller.state.interval, 0);
        expect(tester.takeException(), isNull);
        saver.isSupported = false;
        saver.notifyListeners();
        await tester.pumpAndSettle();
        expect(find.text('Fullscreen Lock-Screen Screensaver'), findsNothing);
      });
    }
  }
}
