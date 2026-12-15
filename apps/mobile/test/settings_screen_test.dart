import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/profile/settings_screen.dart';
import 'package:mobile/features/profile/widgets/settings_content_tab.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

      // Accent color selection.
      final targetColor = AppColorTheme.values.last;
      await tester.tap(find.text(targetColor.name));
      await tester.pumpAndSettle();
      expect(themeService.colorTheme, targetColor);

      // Theme mode selection + Pure OLED Black.
      await tester.scrollUntilVisible(
        find.text('Pure OLED Black'),
        200,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.tap(find.text('Dark Mode'));
      await tester.pumpAndSettle();
      expect(themeService.themeMode, ThemeMode.dark);

      await tester.tap(find.text('Light Mode'));
      await tester.pumpAndSettle();
      expect(themeService.themeMode, ThemeMode.light);

      await tester.tap(find.text('System Default'));
      await tester.pumpAndSettle();
      expect(themeService.themeMode, ThemeMode.system);

      await tester.tap(find.text('Pure OLED Black'));
      await tester.pumpAndSettle();
      expect(themeService.isAmoled, isTrue);

      // Font family selection.
      await tester.scrollUntilVisible(
        find.text('Outfit'),
        200,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.tap(find.text('Outfit'));
      await tester.pumpAndSettle();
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

    testWidgets('App & System tab updates default page', (tester) async {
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
