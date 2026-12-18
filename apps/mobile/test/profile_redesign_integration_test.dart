import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/ai_search_options.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/admin/services/admin_pending_requests_service.dart';
import 'package:mobile/features/profile/screens/bible_settings_screen.dart';
import 'package:mobile/features/profile/screens/language_settings_screen.dart';
import 'package:mobile/features/profile/services/profile_settings_navigation.dart';
import 'package:mobile/features/profile/widgets/profile_settings_links.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('video custom language stays separate across settings reopen',
      (tester) async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'ta'});
    final preferences = UserPreferenceService.forTesting(
      initial: const UserPreference(languages: ['ta', 'en']),
    );
    VideoAskAiChoice? video;
    final router = GoRouter(routes: [
      GoRoute(
          path: '/',
          builder: (context, state) => Scaffold(
                body: Column(children: [
                  TextButton(
                      onPressed: () async {
                        video = await AskAiOptions.chooseVideo(context);
                      },
                      child: const Text('Video')),
                  TextButton(
                      onPressed: () => context.push(AskAiOptions.path),
                      child: const Text('Settings')),
                ]),
              )),
      GoRoute(
          path: AskAiOptions.path,
          builder: (_, __) => AskAiSettingsPage(preferences: preferences)),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.tap(find.text('Video'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('video-ai-language-dropdown')));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byKey(const ValueKey('ask-language-search')), 'Lushootseed');
    await tester.pumpAndSettle();
    final custom = find.text('Use “Lushootseed”');
    await tester.ensureVisible(custom);
    await tester.tap(custom);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Give me detailed analysis'));
    await tester.pumpAndSettle();
    expect(video?.language, 'Lushootseed');
    for (final target in [AskAiTarget.bible, AskAiTarget.moments]) {
      expect((await AskAiOptions.load(target)).languageCode, 'ta');
    }
    await tester.tap(find.text('Settings'));
    await tester.pumpAndSettle();
    expect(find.text('Tamil'), findsOneWidget);
    expect((await AskAiOptions.load(AskAiTarget.bible)).languageCode, 'ta');
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Video'));
    await tester.pumpAndSettle();
    expect(find.text('Lushootseed'), findsOneWidget);
    await tester.tap(find.byTooltip('Close Ask AI'));
    await tester.pumpAndSettle();
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Profile routes return and share global language preferences',
      (tester) async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
    final preferences = UserPreferenceService.forTesting(
      initial: const UserPreference(languages: ['en', 'ta']),
    );
    final router = GoRouter(routes: [
      GoRoute(
          path: '/',
          builder: (_, __) => Scaffold(
                body: SingleChildScrollView(
                    child: ProfileSettingsLinks(
                  isAdmin: false,
                  pendingRequests: AdminPendingRequestsService.instance,
                )),
              )),
      GoRoute(
          path: '/profile/settings/language',
          builder: (_, __) =>
              LanguageSettingsScreen(preferenceService: preferences)),
      GoRoute(
          path: '/profile/settings/bible',
          builder: (_, __) =>
              BibleSettingsScreen(preferenceService: preferences)),
      GoRoute(
          path: AskAiOptions.path,
          builder: (_, __) => AskAiSettingsPage(preferences: preferences)),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(
      routerConfig: router,
      theme: ThemeService().lightTheme,
    ));
    for (final entry in [
      ('Language', LanguageSettingsScreen),
      ('Bible settings', BibleSettingsScreen),
      ('Ask AI settings', AskAiSettingsPage),
    ]) {
      final link = find.widgetWithText(ProfileLinkTile, entry.$1);
      await tester.ensureVisible(link);
      await tester.tap(link);
      await tester.pumpAndSettle();
      expect(find.byType(entry.$2), findsOneWidget);
      if (entry.$1 == 'Ask AI settings') {
        expect(find.widgetWithText(AppChoiceChip, 'Tamil'), findsOneWidget);
      }
      router.pop();
      await tester.pumpAndSettle();
      expect(router.routeInformationProvider.value.uri.path, '/');
    }
    expect(
        legacyProfileSettingsLocation(
            Uri.parse('/settings?tab=content&section=bible')),
        '/profile/settings/bible');
    await tester.pumpWidget(const SizedBox());
  });
}
