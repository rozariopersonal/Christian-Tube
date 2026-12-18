import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/lockscreen_word_feed_service.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/profile/settings_screen.dart';
import 'package:mobile/features/profile/widgets/settings_content_tab.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockLockScreenWordFeedService extends Mock
    implements LockScreenWordFeedService {}

Widget _buildApp(Widget child, ThemeService themeService) {
  return AnimatedBuilder(
    animation: themeService,
    builder: (context, _) {
      return MaterialApp(
        theme: themeService.lightTheme,
        darkTheme: themeService.darkTheme,
        themeMode: themeService.themeMode,
        home: child,
      );
    },
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('SettingsTab.fromQuery', () {
    test('maps query values to SettingsTab', () {
      expect(SettingsTab.fromQuery('content'), SettingsTab.content);
      expect(SettingsTab.fromQuery('preferences'), SettingsTab.content);
      expect(SettingsTab.fromQuery('app'), SettingsTab.app);
      expect(SettingsTab.fromQuery('system'), SettingsTab.app);
      expect(SettingsTab.fromQuery('appearance'), SettingsTab.appearance);
      expect(SettingsTab.fromQuery(null), SettingsTab.appearance);
      expect(SettingsTab.fromQuery('unknown'), SettingsTab.appearance);
    });
  });

  group('SettingsScreen Appearance Tab', () {
    testWidgets('changes accent color, theme mode, OLED black, and font',
        (tester) async {
      tester.view.physicalSize = const Size(390 * 2, 844 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final themeService = ThemeService();
      final authService =
          AuthService(registerAsShared: false, skipInitialLoad: true);
      final prefService = UserPreferenceService.forTesting();
      final channelService = ChannelService.forTesting();
      addTearDown(() {
        themeService.dispose();
        authService.dispose();
        prefService.dispose();
        channelService.dispose();
      });

      await tester.pumpWidget(
        _buildApp(
          SettingsScreen(
            themeService: themeService,
            authService: authService,
            preferenceService: prefService,
            channelService: channelService,
          ),
          themeService,
        ),
      );
      await tester.pumpAndSettle();

      Future<void> scrollToAndTap(String label) async {
        final target = find.text(label);
        if (target.evaluate().isEmpty) {
          await tester.scrollUntilVisible(
            target,
            200,
            scrollable: find.byType(Scrollable).last,
          );
        }
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        expect(target.hitTestable(), findsOneWidget);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      final targetColor = AppColorTheme.values.last;
      await scrollToAndTap(targetColor.name);
      expect(themeService.colorTheme, targetColor);

      await scrollToAndTap('Dark Mode');
      expect(themeService.themeMode, ThemeMode.dark);
      await scrollToAndTap('Light Mode');
      expect(themeService.themeMode, ThemeMode.light);
      await scrollToAndTap('System Default');
      expect(themeService.themeMode, ThemeMode.system);

      await scrollToAndTap('Pure OLED Black');
      expect(themeService.isAmoled, isTrue);

      await scrollToAndTap('Outfit');
      expect(themeService.fontFamily, 'Outfit');
      expect(tester.takeException(), isNull);
    });

    testWidgets('switches top-level tabs on compact viewport', (tester) async {
      tester.view.physicalSize = const Size(390 * 2, 844 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final themeService = ThemeService();
      final authService =
          AuthService(registerAsShared: false, skipInitialLoad: true);
      final prefService = UserPreferenceService.forTesting();
      final channelService = ChannelService.forTesting();
      addTearDown(() {
        themeService.dispose();
        authService.dispose();
        prefService.dispose();
        channelService.dispose();
      });

      await tester.pumpWidget(
        _buildApp(
          SettingsScreen(
            themeService: themeService,
            authService: authService,
            preferenceService: prefService,
            channelService: channelService,
          ),
          themeService,
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Content'));
      await tester.pumpAndSettle();
      expect(find.text('Library & Audio Languages'), findsOneWidget);

      await tester.tap(find.text('App'));
      await tester.pumpAndSettle();
      expect(find.text('Default Page on Open'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('SettingsScreen Expanded 2-Pane Layout', () {
    testWidgets('navigates all rail categories and sub-items at 1024dp',
        (tester) async {
      tester.view.physicalSize = const Size(1024 * 2, 800 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final themeService = ThemeService();
      final authService =
          AuthService(registerAsShared: false, skipInitialLoad: true);
      final prefService = UserPreferenceService.forTesting();
      final channelService = ChannelService.forTesting();
      addTearDown(() {
        themeService.dispose();
        authService.dispose();
        prefService.dispose();
        channelService.dispose();
      });

      await tester.pumpWidget(
        _buildApp(
          SettingsScreen(
            themeService: themeService,
            authService: authService,
            preferenceService: prefService,
            channelService: channelService,
          ),
          themeService,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('CATEGORIES'), findsOneWidget);
      expect(find.text('Color Theme & Accent'), findsOneWidget);

      await tester.tap(find.text('Content & Feeds'));
      await tester.pumpAndSettle();
      expect(find.text('Library & Audio Languages'), findsOneWidget);

      await tester.tap(find.text('Followed Channels'));
      await tester.pumpAndSettle();
      expect(find.text('No channels found'), findsOneWidget);

      await tester.tap(find.text('Primary Bible'));
      await tester.pumpAndSettle();
      expect(find.text('Primary Bible Version'), findsOneWidget);

      await tester.tap(find.text('Languages'));
      await tester.pumpAndSettle();
      expect(find.text('Library & Audio Languages'), findsOneWidget);

      await tester.tap(find.text('App & System'));
      await tester.pumpAndSettle();
      expect(find.text('Default Page on Open'), findsOneWidget);

      await tester.tap(find.text('Appearance'));
      await tester.pumpAndSettle();
      expect(find.text('Color Theme & Accent'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('App & System updates default page and lock-screen frequency', (tester) async {
      tester.view.physicalSize = const Size(1024 * 2, 800 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final themeService = ThemeService();
      final authService =
          AuthService(registerAsShared: false, skipInitialLoad: true);
      final prefService = UserPreferenceService.forTesting();
      final channelService = ChannelService.forTesting();
      addTearDown(() {
        themeService.dispose();
        authService.dispose();
        prefService.dispose();
        channelService.dispose();
      });

      final originalLockService = LockScreenWordFeedService.instance;
      final lockService = _MockLockScreenWordFeedService();
      var interval = 60;
      when(() => lockService.isEnabled).thenReturn(true);
      when(() => lockService.intervalMinutes).thenAnswer((_) => interval);
      when(() => lockService.setIntervalMinutes(0)).thenAnswer((_) async {
        interval = 0;
      });
      LockScreenWordFeedService.instanceForTesting = lockService;
      addTearDown(() {
        LockScreenWordFeedService.instanceForTesting = originalLockService;
      });

      await tester.pumpWidget(
        _buildApp(
          SettingsScreen(
            themeService: themeService,
            authService: authService,
            preferenceService: prefService,
            channelService: channelService,
            initialTab: SettingsTab.app,
            initialContentSection: ContentSettingsSection.bible,
          ),
          themeService,
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(ChoiceChip, 'Bible'));
      await tester.pumpAndSettle();
      expect(prefService.preferences.defaultPage, 'bible');

      final hourly = find.widgetWithText(ChoiceChip, '1 Hour');
      final manual = find.widgetWithText(ChoiceChip, 'Manual Only');
      await tester.scrollUntilVisible(
        manual,
        160,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.pumpAndSettle();
      expect(tester.widget<ChoiceChip>(hourly).selected, isTrue);
      expect(tester.widget<ChoiceChip>(manual).selected, isFalse);
      await tester.tap(manual.hitTestable());
      await tester.pumpAndSettle();
      verify(() => lockService.setIntervalMinutes(0)).called(1);
      expect(prefService.preferences.lockScreenRefreshIntervalMinutes, 0);
      expect(tester.widget<ChoiceChip>(manual).selected, isTrue);
      expect(tester.widget<ChoiceChip>(hourly).selected, isFalse);

      // Re-pump with updated initialTab to exercise didUpdateWidget.
      await tester.pumpWidget(
        _buildApp(
          SettingsScreen(
            themeService: themeService,
            authService: authService,
            preferenceService: prefService,
            channelService: channelService,
            initialTab: SettingsTab.content,
            initialContentSection: ContentSettingsSection.channels,
          ),
          themeService,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('No channels found'), findsOneWidget);

      // Search channels & languages.
      await tester.enterText(find.byType(TextField).first, 'nonexistent');
      await tester.pumpAndSettle();
      expect(find.text('No channels found'), findsOneWidget);

      await tester.tap(find.text('Languages'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, 'Tamil');
      await tester.pumpAndSettle();
      expect(find.widgetWithText(CheckboxListTile, 'Tamil'), findsOneWidget);

      // Open QR Share dialog from AppBar action.
      await tester.tap(find.byIcon(Icons.qr_code_2_rounded));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });
}
