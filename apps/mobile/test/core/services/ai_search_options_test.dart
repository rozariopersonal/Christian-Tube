import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/services/ai_search_options.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets(
      'first Ask AI opens a context-only popup, allows cancel, and remembers the selected language',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    AskAiOptions? chosen;
    const start = Key('start-ask-ai');
    const preferences = Key('open-ask-ai-settings');
    final router = GoRouter(routes: [
      GoRoute(
          path: '/',
          builder: (context, state) => Scaffold(
                  body: Column(
                children: [
                  TextButton(
                      key: start,
                      onPressed: () async {
                        chosen = await AskAiOptions.choose(
                            context, AskAiTarget.video);
                      },
                      child: const Text('Start')),
                  TextButton(
                      key: preferences,
                      onPressed: () => context.push(AskAiOptions.path),
                      child: const Text('Preferences')),
                ],
              ))),
      GoRoute(
          path: AskAiOptions.path,
          builder: (context, state) => AskAiSettingsPage(
                initialTab:
                    AskAiTarget.fromQuery(state.uri.queryParameters['tab']),
              )),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(
      routerConfig: router,
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
    ));
    await tester.tap(find.byKey(start));
    await tester.pumpAndSettle();

    expect(find.text('Ask AI · Videos'), findsOneWidget);
    expect(find.byType(TabBar), findsNothing);
    final askButton = find.widgetWithText(FilledButton, 'Ask AI');
    expect(tester.widget<FilledButton>(askButton).onPressed, isNull);
    await tester.ensureVisible(find.text('Cancel'));
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(chosen, isNull);
    expect((await AskAiOptions.load(AskAiTarget.bible)).languageCode, isNull);

    await tester.tap(find.byKey(start));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byKey(const ValueKey('ask-language-search')), 'தமிழ்');
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('read-language-Tamil')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(askButton);
    await tester.tap(askButton);
    await tester.pumpAndSettle();

    expect(chosen?.responseLanguage, 'Tamil');
    expect(chosen?.detail, AskAiDetail.detailed);
    final bible = await AskAiOptions.load(AskAiTarget.bible);
    expect(bible.responseLanguage, 'Tamil');
    expect(bible.detail, AskAiDetail.detailed);

    chosen = null;
    await tester.tap(find.byKey(start));
    await tester.pumpAndSettle();
    expect(find.text('Ask AI settings'), findsNothing);
    expect(chosen?.detail, AskAiDetail.detailed);

    await tester.tap(find.byKey(preferences));
    await tester.pumpAndSettle();
    expect(find.byType(AskAiSettingsPage), findsOneWidget);
    expect(find.byType(TabBar), findsNothing);
    expect(find.text('Save settings'), findsNothing);
    expect(find.text('Videos'), findsNothing);
  });

  testWidgets('video asks for action on every invocation', (tester) async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
    VideoAskAiChoice? choice;
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
      home: Builder(
          builder: (context) => Scaffold(
                  body: TextButton(
                onPressed: () async {
                  choice = await AskAiOptions.chooseVideo(context);
                },
                child: const Text('Video'),
              ))),
    ));
    for (final action in ['Read full message', 'Give me detailed analysis']) {
      await tester.tap(find.text('Video'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text(action));
      await tester.tap(find.text(action));
      await tester.pumpAndSettle();
      expect(choice?.article, action == 'Read full message');
      expect(choice?.detail, AskAiDetail.detailed);
      expect(choice?.language, 'English');
    }
  });

  testWidgets('settings save independently and follow ordered global languages',
      (tester) async {
    SharedPreferences.setMockInitialValues(
        {'ask_ai_language_v1': 'name:Custom'});
    final prefs = UserPreferenceService.forTesting(
      initial: const UserPreference(languages: ['ta', 'en', 'ta']),
    );
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
      home: AskAiSettingsPage(preferences: prefs),
    ));
    await tester.pumpAndSettle();
    for (var i = 0; i < 5; i++) {
      await tester.pump();
    }
    expect((await AskAiOptions.load(AskAiTarget.bible)).languageCode, 'ta');
    await tester.tap(find.widgetWithText(AppChoiceChip, 'English'));
    await tester.pumpAndSettle();
    final moments = find.byType(AskAiSettingsCard).last;
    final quick = find.descendant(
        of: moments,
        matching: find.widgetWithText(AppChoiceChip, 'Quick summary'));
    await tester.ensureVisible(quick);
    await tester.pumpAndSettle();
    await tester.tap(quick);
    await tester.pumpAndSettle();
    expect((await AskAiOptions.load(AskAiTarget.moments)).detail,
        AskAiDetail.quickSummary);
    expect((await AskAiOptions.load(AskAiTarget.bible)).detail,
        AskAiDetail.detailed);
    await prefs.savePreferences(const UserPreference(languages: ['hi']),
        syncWithBackend: false, applyRuntime: false);
    await tester.pumpAndSettle();
    expect(find.widgetWithText(AppChoiceChip, 'English'), findsNothing);
    expect((await AskAiOptions.load(AskAiTarget.bible)).languageCode, 'hi');
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
      home: AskAiSettingsPage(preferences: prefs),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Hindi'), findsOneWidget);
    expect((await AskAiOptions.load(AskAiTarget.moments)).detail,
        AskAiDetail.quickSummary);
  });
  test('failed writes can be retried without losing the selected detail',
      () async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
    var fail = true;
    final controller = AskAiSettingsController(
      UserPreferenceService.forTesting(),
      writePreference: (key, value) async => !fail,
    );
    addTearDown(controller.dispose);
    await Future<void>.delayed(Duration.zero);
    await controller.selectDetail(AskAiTarget.bible, AskAiDetail.quickSummary);
    expect(controller.state.error, isNotNull);
    expect(controller.state.verse, AskAiDetail.quickSummary);
    fail = false;
    await controller.retry();
    expect(controller.state.error, isNull);
    expect(controller.state.saving, isFalse);
  });

  testWidgets('cards fit supported widths and themes at increased text scale',
      (tester) async {
    SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'en'});
    final prefs = UserPreferenceService.forTesting(
      initial: const UserPreference(languages: ['en', 'ta', 'hi']),
    );
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      tester.view.physicalSize = Size(width, 900);
      for (final tokens in [
        AppTokens.light,
        AppTokens.dark,
        AppTokens.dark.copyWith(
            background: AppTokens.dark.scrim, surface: AppTokens.dark.scrim)
      ]) {
        await tester.pumpWidget(MaterialApp(
          theme: (tokens.isDark ? ThemeData.dark() : ThemeData.light())
              .copyWith(extensions: [tokens]),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(2)),
            child: child!,
          ),
          home: AskAiSettingsPage(preferences: prefs),
        ));
        await tester.pumpAndSettle();
        await tester.scrollUntilVisible(find.text('Moments'), 250,
            scrollable: find.byType(Scrollable));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
      }
    }
  });
}
