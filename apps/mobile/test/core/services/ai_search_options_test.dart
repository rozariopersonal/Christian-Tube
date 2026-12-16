import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/services/ai_search_options.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('first Ask AI opens the matching tab and remembers opt-in language and separate depth', (tester) async {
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
        continueToAsk: state.uri.queryParameters['first'] == '1',
      )),
    ]);
    addTearDown(router.dispose);
    await tester.pumpWidget(MaterialApp.router(
      routerConfig: router,
      theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
    ));
    await tester.tap(find.byKey(start));
    await tester.pumpAndSettle();

    expect(find.text('Ask AI settings'), findsOneWidget);
    final tabs = tester.widget<TabBar>(find.byType(TabBar));
    expect(tabs.tabs.map((tab) => (tab as Tab).text), ['Verse', 'Videos', 'Moments']);
    expect(tabs.controller?.index, AskAiTarget.video.index);
    final saveAndAsk = find.widgetWithText(FilledButton, 'Save and ask');
    expect(tester.widget<FilledButton>(saveAndAsk).onPressed, isNull);

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tamil (தமிழ்)').last);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilterChip, 'Quick summary'));
    await tester.pumpAndSettle();
    await tester.tap(saveAndAsk);
    await tester.pumpAndSettle();

    expect(chosen?.responseLanguage, 'Tamil');
    expect(chosen?.detail, AskAiDetail.quickSummary);
    final bible = await AskAiOptions.load(AskAiTarget.bible);
    expect(bible.responseLanguage, 'Tamil');
    expect(bible.detail, AskAiDetail.detailed);

    chosen = null;
    await tester.tap(find.byKey(start));
    await tester.pumpAndSettle();
    expect(find.text('Ask AI settings'), findsNothing);
    expect(chosen?.detail, AskAiDetail.quickSummary);

    await tester.tap(find.byKey(preferences));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Moments'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilterChip, 'Quick summary'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Save settings'));
    await tester.pumpAndSettle();
    expect((await AskAiOptions.load(AskAiTarget.moments)).detail, AskAiDetail.quickSummary);
    expect((await AskAiOptions.load(AskAiTarget.bible)).detail, AskAiDetail.detailed);
    expect(tester.takeException(), isNull);
  });
}
