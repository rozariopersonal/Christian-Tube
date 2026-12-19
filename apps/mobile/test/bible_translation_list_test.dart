import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/engines/scripture/models/bible_version_meta.dart';
import 'package:mobile/shared/ui/bible_translation_list.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';

const catalog = [
  BibleVersionMeta(
      id: 'KJV',
      name: 'King James Version',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '',
      description: ''),
  BibleVersionMeta(
      id: 'WEB',
      name: 'World English Bible',
      language: 'English',
      languageCode: 'en',
      sizeDisplay: '',
      description: ''),
  BibleVersionMeta(
      id: 'TA',
      name: 'Tamil Bible',
      language: 'Tamil',
      languageCode: 'ta',
      sizeDisplay: '',
      description: ''),
  BibleVersionMeta(
      id: 'ES',
      name: 'Spanish Bible',
      language: 'Spanish',
      languageCode: 'es',
      sizeDisplay: '',
      description: ''),
];

void main() {
  testWidgets('search groups expose and toggle expansion semantics',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
        home: Scaffold(
      body: BibleTranslationList(
          catalog: catalog,
          languages: const ['en'],
          activeId: 'KJV',
          onSelect: (_) {}),
    )));
    await tester.enterText(find.byType(TextField), 'English');
    await tester.pumpAndSettle();
    bool expanded() => tester
        .widget<Semantics>(find
            .ancestor(
              of: find
                  .byWidgetPredicate((w) => w is Text && w.data == 'English'),
              matching: find.byWidgetPredicate(
                  (w) => w is Semantics && w.properties.expanded != null),
            )
            .first)
        .properties
        .expanded!;
    expect(expanded(), isTrue);
    await tester
        .tap(find.descendant(of: find.byWidgetPredicate((w) => w is Semantics && w.properties.expanded != null), matching: find.text('English')));
    await tester.pumpAndSettle();
    expect(expanded(), isFalse);
    expect(find.text('King James Version'), findsNothing);
    await tester
        .tap(find.descendant(of: find.byWidgetPredicate((w) => w is Semantics && w.properties.expanded != null), matching: find.text('English')));
    await tester.pumpAndSettle();
    expect(expanded(), isTrue);
    expect(find.text('King James Version'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'KJV');
    await tester.pumpAndSettle();
    expect(expanded(), isTrue);
  });

  testWidgets('frequent versions scroll and respect availability',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 800);
    addTearDown(tester.view.reset);
    String? selected;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: BibleTranslationList(
          catalog: catalog,
          languages: const ['en', 'ta'],
          activeId: 'KJV',
          frequentIds: const ['KJV', 'WEB', 'TA'],
          enabled: (id) => id != 'WEB',
          onSelect: (id) => selected = id,
        ),
      ),
    ));
    await tester.pumpAndSettle();
    final kjv = find.widgetWithText(AppChoiceChip, 'KJV');
    final web = find.widgetWithText(AppChoiceChip, 'WEB');
    final ta = find.widgetWithText(AppChoiceChip, 'TA');
    expect(tester.widget<AppChoiceChip>(kjv).selected, isTrue);
    expect(tester.widget<AppChoiceChip>(web).onSelected, isNull);
    await tester.ensureVisible(ta);
    await tester.pumpAndSettle();
    await tester.tap(ta);
    expect(selected, 'TA');
  });

  test('filters languages, retains active, deduplicates and searches', () {
    final visible = BibleTranslationCatalog.visible(
        [...catalog, catalog.first], ['eng'], 'ta');
    expect(visible.map((v) => v.id), ['KJV', 'WEB', 'TA']);
    expect(
        BibleTranslationCatalog.matches(catalog.first, 'king james'), isTrue);
    expect(BibleTranslationCatalog.matches(catalog.first, 'EN'), isTrue);
    expect(BibleTranslationCatalog.matches(catalog.first, 'kjv'), isTrue);
    expect(BibleTranslationCatalog.matches(catalog.first, 'spanish'), isFalse);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final brightness in Brightness.values) {
      testWidgets('selection and search at $width $brightness', (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = Size(width, 900);
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        String? selected;
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(brightness: brightness),
          home: Scaffold(
              body: BibleTranslationList(
            catalog: catalog,
            languages: const ['en'],
            activeId: 'TA',
            frequentIds: const ['WEB', 'ES', 'WEB'],
            onSelect: (id) => selected = id,
          )),
        ));
        await tester.pumpAndSettle();
        expect(find.text('Frequently used'), findsOneWidget);
        expect(find.text('Tamil Bible'), findsOneWidget);
        expect(find.text('Spanish'), findsNothing);
        await tester.enterText(find.byType(TextField), 'king james');
        await tester.pumpAndSettle();
        expect(find.text('Frequently used'), findsNothing);
        expect(find.text('King James Version'), findsOneWidget);
        await tester.tap(find.text('King James Version'));
        expect(selected, 'KJV');
        await tester.enterText(find.byType(TextField), 'no match');
        await tester.pumpAndSettle();
        expect(find.text('No matching translations'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
