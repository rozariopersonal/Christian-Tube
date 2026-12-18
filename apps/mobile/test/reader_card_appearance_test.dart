import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/appearance_panel.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/engines/scripture/models/scripture_card.dart';
import 'package:mobile/features/engines/scripture/models/scripture_filter_state.dart';
import 'package:mobile/features/micro_feed/engines/wftw/models/wftw_filter_state.dart';

void main() {
  ScriptureCard card(String id) => ScriptureCard(
    id: id, bookNumber: 43, bookName: 'John', chapter: 3,
    startVerse: 16, endVerse: 16, referenceLabel: 'John 3:16',
  );

  test('card overrides isolate every appearance field from defaults and other cards', () {
    final first = card('a');
    final second = card('b');
    const defaults = ScriptureFilterState();
    first.appearanceOverrides.addAll({
      'size': 1.25, 'font': 'Lora', 'color': '#112233',
      'bold': true, 'italic': true, 'align': 'left', 'background': 'paper',
    });
    final style = first.effectiveAppearance(defaults);
    expect(style.fontSizeScale, 1.25);
    expect(style.activeFontFamily, 'Lora');
    expect(style.textColorHex, '#112233');
    expect(style.isBold, isTrue);
    expect(style.isItalic, isTrue);
    expect(style.textAlign, 'left');
    expect(style.backgroundPreset, 'paper');
    expect(second.effectiveAppearance(defaults), defaults);
    first.appearanceOverrides.remove('size');
    final updated = defaults.copyWith(fontSizeScale: 1.1);
    expect(first.effectiveAppearance(updated).fontSizeScale, 1.1);
    expect(first.effectiveAppearance(updated).isBold, isTrue);
    expect(second.effectiveAppearance(updated), updated);
  });

  test('article appearance changes preserve the feed query', () {
    const state = WftwFilterState();
    expect(state.hasSameFeedQuery(state.copyWith(fontSizeScale: 1.3,
      textAlign: 'left', backgroundPreset: 'paper')), isTrue);
    expect(state.hasSameFeedQuery(state.copyWith(yearFilter: 2025)), isFalse);
    expect(state.hasSameFeedQuery(state.copyWith(bookFilter: 2)), isFalse);
    expect(state.hasSameFeedQuery(state.copyWith(sortBy: 'book')), isFalse);
    expect(state.hasSameFeedQuery(state.copyWith(activeVersionId: 'KJV')), isFalse);
  });
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [AppTokens.light, AppTokens.dark, AppTokens.dark.copyWith(background: Colors.black, surface: Colors.black)]) {
      testWidgets('appearance panel at $width with ${tokens.background}', (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        await tester.pumpWidget(MaterialApp(
          theme: ThemeData(extensions: [tokens]),
          home: Builder(builder: (context) => Scaffold(
            body: TextButton(onPressed: () => showAppearancePanel<void>(
              context: context,
              builder: (_) => const SingleChildScrollView(child: Text('Appearance controls')),
            ), child: const Text('Open')),
          )),
        ));
        await tester.tap(find.text('Open'));
        await tester.pumpAndSettle();
        expect(find.text('Appearance controls'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }

}
