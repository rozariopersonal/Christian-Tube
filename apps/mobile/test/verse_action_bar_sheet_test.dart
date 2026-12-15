import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/widgets/verse_action_bar.dart';
import 'package:mobile/shared/services/highlight_usage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Widget bar({
  VoidCallback? onClear,
  VoidCallback? onStudy,
  VoidCallback? onCopy,
  VoidCallback? onShare,
  VoidCallback? onBookmark,
  VoidCallback? onNote,
  ValueChanged<String>? onSaveNote,
  VoidCallback? onOpenCrossRefs,
  ValueChanged<int>? onColor,
  VoidCallback? onRemove,
  int selectedCount = 1,
  String? verseReferenceLabel,
  String? initialNoteText,
  int? currentColorIndex,
  bool hasHighlight = false,
  bool isBookmarked = false,
}) {
  return VerseActionBar(
    selectedCount: selectedCount,
    verseReferenceLabel: verseReferenceLabel,
    initialNoteText: initialNoteText,
    onCopy: onCopy ?? () {},
    onShare: onShare ?? () {},
    onBookmark: onBookmark ?? () {},
    onNote: onNote ?? () {},
    onSaveNote: onSaveNote,
    onOpenCrossRefs: onOpenCrossRefs,
    onClear: onClear ?? () {},
    onStudy: onStudy ?? () {},
    onHighlightColor: onColor ?? (_) {},
    onRemoveHighlight: onRemove,
    currentColorIndex: currentColorIndex,
    hasHighlight: hasHighlight,
    isBookmarked: isBookmarked,
  );
}

Future<void> mount(
  WidgetTester tester,
  Widget child, {
  Size size = const Size(360, 800),
  double textScale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(() {
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
  await tester.pumpWidget(MaterialApp(
    theme: ThemeData(extensions: const [AppTokens.light]),
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(context)
          .copyWith(textScaler: TextScaler.linear(textScale)),
      child: child!,
    ),
    home: Scaffold(
      body: Align(alignment: Alignment.bottomCenter, child: child),
    ),
  ));
  await tester.pumpAndSettle();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    HighlightUsageService.instance.resetForTest();
  });

  testWidgets('renders verse reference header, color row, and action cards',
      (tester) async {
    final calls = <String>[];
    await mount(
      tester,
      bar(
        verseReferenceLabel: 'Isaiah 49:10',
        onBookmark: () => calls.add('bookmark'),
        onCopy: () => calls.add('copy'),
        onShare: () => calls.add('share'),
        onStudy: () => calls.add('study'),
      ),
    );

    expect(find.text('Isaiah 49:10'), findsOneWidget);
    expect(find.byKey(VerseActionBar.expandPaletteKey), findsOneWidget);
    await tester.tap(find.byKey(VerseActionBar.bookmarkKey));
    await tester.tap(find.byKey(VerseActionBar.copyKey));
    await tester.tap(find.byKey(VerseActionBar.shareKey));
    await tester.ensureVisible(find.byKey(VerseActionBar.studyKey));
    await tester.tap(find.byKey(VerseActionBar.studyKey));
    expect(calls, ['bookmark', 'copy', 'share', 'study']);
  });

  testWidgets('mini-dots expand full palette with sticky close button',
      (tester) async {
    await mount(tester, bar());
    expect(find.byKey(VerseActionBar.expandPaletteKey), findsOneWidget);
    expect(find.byKey(VerseActionBar.closePaletteKey), findsNothing);

    await tester.tap(find.byKey(VerseActionBar.expandPaletteKey));
    await tester.pumpAndSettle();
    expect(find.byKey(VerseActionBar.closePaletteKey), findsOneWidget);

    await tester.tap(find.byKey(VerseActionBar.closePaletteKey));
    await tester.pumpAndSettle();
    expect(find.byKey(VerseActionBar.expandPaletteKey), findsOneWidget);
  });

  testWidgets('tapping Note expands sheet to Saved tab, focuses note, and Related tab shows study links',
      (tester) async {
    String? savedNote;
    await mount(
      tester,
      bar(
        verseReferenceLabel: 'Isaiah 49:10',
        initialNoteText: 'Existing note',
        onSaveNote: (text) => savedNote = text,
        onOpenCrossRefs: () {},
      ),
    );

    expect(find.byKey(VerseActionBar.swipeUpHintKey), findsOneWidget);
    await tester.tap(find.byKey(VerseActionBar.noteKey));
    await tester.pumpAndSettle();

    expect(find.byKey(VerseActionBar.expandPaletteKey), findsOneWidget);
    expect(find.byKey(VerseActionBar.bookmarkKey), findsOneWidget);
    expect(find.text('Swipe down'), findsOneWidget);
    expect(find.byKey(VerseActionBar.relatedTabKey), findsOneWidget);
    expect(find.byKey(VerseActionBar.savedTabKey), findsOneWidget);
    expect(find.text('YOUR NOTE'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'Updated note');
    await tester.tap(find.text('Save Note'));
    await tester.pumpAndSettle();
    expect(savedNote, 'Updated note');

    await tester.tap(find.byKey(VerseActionBar.relatedTabKey));
    await tester.pumpAndSettle();
    expect(find.text('VERSE STUDY LINKS'), findsOneWidget);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('renders without overflow at ${width.toInt()}px with 2x text',
        (tester) async {
      await mount(
        tester,
        bar(
          verseReferenceLabel: 'Genesis 1:1',
          hasHighlight: true,
          onRemove: () {},
          onSaveNote: (_) {},
        ),
        size: Size(width, 800),
        textScale: 2.0,
      );
      expect(tester.takeException(), isNull);
    });
  }
}
