import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/dimens.dart';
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
    expect(find.byKey(VerseActionBar.colorScrollKey), findsOneWidget);
    await tester.tap(find.byKey(VerseActionBar.bookmarkKey));
    await tester.tap(find.byKey(VerseActionBar.copyKey));
    await tester.tap(find.byKey(VerseActionBar.shareKey));
    await tester.ensureVisible(find.byKey(VerseActionBar.studyKey));
    await tester.tap(find.byKey(VerseActionBar.studyKey));
    expect(calls, ['bookmark', 'copy', 'share', 'study']);
  });

  testWidgets(
      'color swatches scroll horizontally by default and auto-scroll to selected swatch',
      (tester) async {
    await mount(
      tester,
      bar(
        hasHighlight: true,
        currentColorIndex: 20,
        onRemove: () {},
      ),
    );

    final scrollFinder = find.byKey(VerseActionBar.colorScrollKey);
    expect(scrollFinder, findsOneWidget);
    final scrollView = tester.widget<SingleChildScrollView>(scrollFinder);
    expect(scrollView.controller?.offset ?? 0, greaterThan(0));
    expect(find.byKey(VerseActionBar.colorDotKey(20)), findsOneWidget);
  });

  testWidgets('tapping Note replaces sheet content with note editor and saves back to actions',
      (tester) async {
    String? savedNote;
    await mount(
      tester,
      bar(
        verseReferenceLabel: 'Isaiah 49:10',
        initialNoteText: 'Existing note',
        onSaveNote: (text) => savedNote = text,
      ),
    );

    expect(find.text('Swipe up for more'), findsNothing);
    await tester.tap(find.byKey(VerseActionBar.noteKey));
    await tester.pumpAndSettle();

    expect(find.byKey(VerseActionBar.colorScrollKey), findsNothing);
    expect(find.byKey(VerseActionBar.bookmarkKey), findsNothing);
    expect(find.text('YOUR NOTE'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget);
    expect(find.byKey(VerseActionBar.cancelNoteKey), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'Updated note');
    await tester.tap(find.byKey(VerseActionBar.saveNoteKey));
    await tester.pumpAndSettle();
    expect(savedNote, 'Updated note');
    expect(find.byKey(VerseActionBar.colorScrollKey), findsOneWidget);
    expect(find.byKey(VerseActionBar.bookmarkKey), findsOneWidget);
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

  testWidgets('uses radiusLg (16dp) instead of capsule radiusPill',
      (tester) async {
    await mount(
      tester,
      bar(verseReferenceLabel: 'Psalm 23:1'),
    );

    final sheet = tester
        .widgetList<Material>(
          find.descendant(
            of: find.byType(VerseActionBar),
            matching: find.byType(Material),
          ),
        )
        .firstWhere((m) => m.shape is RoundedRectangleBorder);
    final shape = sheet.shape! as RoundedRectangleBorder;
    expect(shape.borderRadius, BorderRadius.circular(AppDimens.radiusLg));
  });
}
