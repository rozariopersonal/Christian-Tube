import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/services/ai_search_options.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('first Ask AI opens a context-only popup, allows cancel, and remembers the selected language', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    AskAiOptions? chosen;
    const start = Key('start-ask-ai');
    const preferences = Key('open-ask-ai-settings');
    final router = GoRouter(routes: [
      GoRoute(path: '/', builder: (context, state) => Scaffold(body: Column(
        children: [
          TextButton(key: start, onPressed: () async {
            chosen = await AskAiOptions.choose(context, AskAiTarget.video);
          }, child: const Text('Start')),
          TextButton(key: preferences, onPressed: () => context.push(AskAiOptions.path),
            child: const Text('Preferences')),
        ],
      ))),
      GoRoute(path: AskAiOptions.path, builder: (context, state) => AskAiSettingsPage(
        initialTab: AskAiTarget.fromQuery(state.uri.queryParameters['tab']),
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
    await tester.enterText(find.byKey(const ValueKey('ask-language-search')), 'தமிழ்');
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
    await tester.tap(find.widgetWithText(OutlinedButton, 'Tamil'));
    await tester.pumpAndSettle();
    expect(find.text('Recent languages'), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('ask-language-search')), 'Lushootseed');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Use “Lushootseed”'));
    await tester.pumpAndSettle();
    final useLanguage = find.widgetWithText(FilledButton, 'Use language');
    await tester.ensureVisible(useLanguage);
    await tester.tap(useLanguage);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(Tab, 'Moments'));
    await tester.pumpAndSettle();
    final momentsOptions = find.byKey(const ValueKey('ask-ai-options-moments'));
    expect(momentsOptions, findsOneWidget);
    final quick = find.byKey(const ValueKey('ask-ai-moments-quickSummary'));
    await tester.scrollUntilVisible(
      quick,
      80,
      scrollable: find.descendant(
        of: momentsOptions,
        matching: find.byType(Scrollable),
      ),
    );
    expect(quick.hitTestable(), findsOneWidget);
    await tester.tap(quick);
    await tester.pumpAndSettle();
    expect(tester.widget<FilterChip>(quick).selected, isTrue);
    await tester.tap(find.widgetWithText(FilledButton, 'Save settings'));
    await tester.pumpAndSettle();
    expect((await AskAiOptions.load(AskAiTarget.moments)).detail, AskAiDetail.quickSummary);
    expect((await AskAiOptions.load(AskAiTarget.bible)).detail, AskAiDetail.detailed);
    expect((await AskAiOptions.load(AskAiTarget.bible)).responseLanguage, 'Lushootseed');
    expect((await SharedPreferences.getInstance()).getStringList('read_video_languages_v1'), isNull);
    expect(tester.takeException(), isNull);
  });
}
