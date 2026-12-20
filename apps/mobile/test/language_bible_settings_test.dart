import 'package:mobile/shared/ui/channel_selection_indicator.dart';
import 'package:mobile/shared/ui/bible_translation_list.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/profile/controllers/language_bible_controller.dart';
import 'package:mobile/features/profile/screens/bible_settings_screen.dart';
import 'package:mobile/features/profile/screens/language_settings_screen.dart';

class MemoryPreferences extends UserPreferenceService {
  UserPreference _value;
  MemoryPreferences(UserPreference initial)
      : _value = initial,
        super.forTesting(initial: initial);

  @override
  UserPreference get preferences => _value;

  @override
  Future<void> savePreferences(
    UserPreference newPreferences, {
    AuthService? auth,
    bool syncWithBackend = true,
    bool applyRuntime = true,
    bool syncAll = false,
  }) async {
    _value = newPreferences;
    notifyListeners();
  }
}

class FailingPreferences extends UserPreferenceService {
  FailingPreferences() : super.forTesting(initial: const UserPreference());
  @override
  Future<void> savePreferences(
    UserPreference newPreferences, {
    AuthService? auth,
    bool syncWithBackend = true,
    bool applyRuntime = true,
    bool syncAll = false,
  }) async {
    throw StateError('Storage unavailable');
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('canonical groups preserve catalog order', () {
    expect(canonicalBibleLanguage(' TAM '), 'ta');
    expect(canonicalBibleLanguage('mal'), 'ml');
    expect(canonicalBibleLanguage('English'), 'en');
    final groups =
        groupBibleVersions(BibleDownloadManager.catalog, ['ta', 'en']);
    expect(
        groups['ta'],
        orderedEquals(BibleDownloadManager.catalog
            .where((v) => canonicalBibleLanguage(v.languageCode) == 'ta')));
    expect(groups.keys.toSet(), {'en', 'ta'});
  });

  test('guard, persistence and failure', () async {
    final service =
        UserPreferenceService.forTesting(initial: const UserPreference());
    final controller = LanguageBibleController(service);
    expect(await controller.toggleLanguage('en'),
        PreferenceSaveResult.lastLanguage);
    expect(await controller.toggleLanguage('ta'), PreferenceSaveResult.saved);
    expect(service.preferences.languages, ['en', 'ta']);
    expect(await controller.selectBible('KJV'), PreferenceSaveResult.saved);
    expect(service.preferences.primaryBibleVersionId, 'KJV');
    expect(await controller.selectBible('kjv'), PreferenceSaveResult.unchanged);
    controller.dispose();
    service.dispose();
    final failing = FailingPreferences();
    final failed = LanguageBibleController(failing);
    expect(await failed.toggleLanguage('ta'), PreferenceSaveResult.failed);
    expect(failed.state.saving, false);
    expect(failed.state.preferences.languages, ['en']);
    failed.dispose();
    failing.dispose();
  });

  testWidgets('search, guard and cross-group Bible selection', (tester) async {
    final service = MemoryPreferences(const UserPreference(
        languages: ['en', 'ta'], primaryBibleVersionId: 'NASB'));
    addTearDown(service.dispose);
    await tester.pumpWidget(
        MaterialApp(home: LanguageSettingsScreen(preferenceService: service)));
    await tester.tap(find.text('English').first);
    await tester.pumpAndSettle();
    expect(service.preferences.languages, ['ta']);
    await tester.enterText(find.byType(TextField), 'Tamil');
    ScaffoldMessenger.of(tester.element(find.byType(Scaffold)))
        .hideCurrentSnackBar();
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('\u0ba4\u0bae\u0bbf\u0bb4\u0bcd'));
    await tester.tap(find.text('\u0ba4\u0bae\u0bbf\u0bb4\u0bcd'));
    await tester.pumpAndSettle();
    expect(find.text('At least one language is required'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'no matching language');
    await tester.pumpAndSettle();
    expect(find.text('No languages found'), findsOneWidget);

    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();
    final bible = MemoryPreferences(const UserPreference(
        languages: ['en', 'ta'], primaryBibleVersionId: 'NASB'));
    addTearDown(bible.dispose);
    await tester.pumpWidget(
        MaterialApp(home: BibleSettingsScreen(preferenceService: bible)));
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == 'NASB'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Tamil'), 250, scrollable: find.byType(Scrollable).last);
    await tester.ensureVisible(find.text('Tamil').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tamil').first);
    await tester.pumpAndSettle();
    final tamil = BibleDownloadManager.catalog
        .firstWhere((v) => canonicalBibleLanguage(v.languageCode) == 'ta');
    await tester.ensureVisible(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == tamil.id));
    await tester.pumpAndSettle();
    await tester.tap(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == tamil.id));
    await tester.pumpAndSettle();
    expect(bible.preferences.primaryBibleVersionId, tamil.id);
    expect(find.byWidgetPredicate((w) => w is ChannelSelectionIndicator && w.selected), findsOneWidget);
    await tester.ensureVisible(find.text('Tamil').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tamil').first);
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == tamil.id), findsNothing);
    await tester.tap(find.text('Tamil').first);
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == tamil.id), findsOneWidget);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [
      AppTokens.light,
      AppTokens.dark,
      AppTokens.dark.copyWith(
          background: AppTokens.dark.scrim, surface: AppTokens.dark.scrim)
    ]) {
      testWidgets(
          'responsive $width dark=${tokens.isDark} background=${tokens.background}',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final service =
            UserPreferenceService.forTesting(initial: const UserPreference());
        addTearDown(service.dispose);
        final theme = ThemeData(
            brightness: tokens.isDark ? Brightness.dark : Brightness.light,
            extensions: [tokens]);
        Future<void> show(Widget screen) async {
          await tester.pumpWidget(MaterialApp(
              theme: theme,
              builder: (context, child) => MediaQuery(
                    data: MediaQuery.of(context)
                        .copyWith(textScaler: const TextScaler.linear(2)),
                    child: child!,
                  ),
              home: screen));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
        }

        await show(LanguageSettingsScreen(preferenceService: service));
        await show(BibleSettingsScreen(preferenceService: service));
      });
    }
  }

  testWidgets('empty groups retain stored primary', (tester) async {
    final service = UserPreferenceService.forTesting(
        initial: const UserPreference(
            languages: ['unknown'], primaryBibleVersionId: 'NASB'));
    addTearDown(service.dispose);
    await tester.pumpWidget(
        MaterialApp(home: BibleSettingsScreen(preferenceService: service)));
    expect(find.byWidgetPredicate((w) => w is BibleVersionSelectionRow && w.version.id == 'NASB'), findsOneWidget);
    expect(service.preferences.primaryBibleVersionId, 'NASB');
  });
}

