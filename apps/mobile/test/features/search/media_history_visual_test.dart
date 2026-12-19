import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/search/widgets/media_search_heading.dart';
import 'package:mobile/features/sermon_moments/widgets/search_history_list.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';

class _Harness extends StatefulWidget {
  const _Harness({this.shorts = false});
  final bool shorts;

  @override
  State<_Harness> createState() => _HarnessState();
}

class _HarnessState extends State<_Harness> {
  final field = TextEditingController();
  final focus = FocusNode();
  final items = [
    'faith and obedience',
    'prayer life',
    'the book of psalms',
    'hope in difficult times',
  ];
  bool moments = false;

  @override
  void dispose() {
    field.dispose();
    focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Scaffold(
      backgroundColor: tokens.background,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: Column(
                children: [
                  MediaSearchHeading(
                    shorts: widget.shorts,
                    momentsSelected: moments,
                    onMomentsChanged: (value) =>
                        setState(() => moments = value),
                  ),
                  const SizedBox(height: 4),
                  PillSearchField(
                    controller: field,
                    focusNode: focus,
                    autofocus: true,
                    hintText: widget.shorts
                        ? 'Search shorts'
                        : 'Search videos or moments',
                    onChanged: (_) => setState(() {}),
                    onClear: () => setState(() {}),
                    inlineSubmit: true,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: SearchHistoryList(
                title: 'Recent searches',
                minimal: true,
                items: items
                    .where(
                      (s) => s.toLowerCase().startsWith(
                            field.text.trim().toLowerCase(),
                          ),
                    )
                    .toList(),
                prefix: field.text,
                onSelect: (_) {},
                onFill: (s) {
                  field.text = s;
                  focus.requestFocus();
                  setState(() {});
                },
                onRemove: (s) => setState(() => items.remove(s)),
                onClearAll: () => setState(items.clear),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Widget _app(AppTokens tokens, {double scale = 1, bool shorts = false}) =>
    MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        fontFamily: 'Roboto',
        brightness: tokens.isDark ? Brightness.dark : Brightness.light,
        extensions: [tokens],
        colorScheme: ColorScheme.fromSeed(
          seedColor: tokens.accent,
          brightness: tokens.isDark ? Brightness.dark : Brightness.light,
        ),
      ),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: _Harness(shorts: shorts),
    );

final amoled = AppTokens.dark.copyWith(
  background: AppTokens.dark.scrim,
  surface: AppTokens.dark.scrim,
  surfaceVariant: AppTokens.dark.scrim,
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    final root = Platform.environment['FLUTTER_ROOT'] ??
        File(Platform.resolvedExecutable)
            .parent
            .parent
            .parent
            .parent
            .parent
            .path;
    final roboto = FontLoader('Roboto');
    for (final name in ['regular', 'medium', 'bold']) {
      final file =
          File('$root/bin/cache/artifacts/material_fonts/roboto-$name.ttf');
      roboto.addFont(file.readAsBytes().then(ByteData.sublistView));
    }
    await roboto.load();
    final icons = FontLoader('MaterialIcons')
      ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf'));
    await icons.load();
  });
  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    for (final tokens in [AppTokens.light, AppTokens.dark, amoled]) {
      for (final scale in [1.0, 2.0]) {
        testWidgets(
          'media history at $width dark=${tokens.isDark} bg=${tokens.background} scale=$scale',
          (tester) async {
            tester.view.physicalSize = Size(width, 800);
            tester.view.devicePixelRatio = 1;
            addTearDown(tester.view.resetPhysicalSize);
            addTearDown(tester.view.resetDevicePixelRatio);
            await tester.pumpWidget(_app(tokens, scale: scale));
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull);
            expect(find.text('Search Videos'), findsOneWidget);
            expect(find.text('Recent searches'), findsOneWidget);
            if (scale == 1) {
              expect(
                tester.getTopRight(find.text('Moments')).dx,
                greaterThan(tester.getTopRight(find.text('Search Videos')).dx),
              );
            }
            await tester.tap(find.text('Moments'));
            await tester.pumpAndSettle();
            expect(
              tester.widget<FilterChip>(find.byType(FilterChip)).selected,
              isTrue,
            );
            await tester.enterText(find.byType(TextField), 'faith');
            await tester.pumpAndSettle();
            expect(find.text('Clear all'), findsNothing);
            expect(find.byTooltip('Remove from history'), findsNothing);
            expect(find.text('faith and obedience'), findsOneWidget);
            expect(tester.takeException(), isNull);
            await tester.enterText(find.byType(TextField), 'unknown');
            await tester.pumpAndSettle();
            expect(find.text('Recent searches'), findsNothing);
            await tester.enterText(find.byType(TextField), '');
            await tester.pumpAndSettle();
            await tester
                .ensureVisible(find.byTooltip('Remove from history').first);
            await tester.pumpAndSettle();
            await tester.tap(find.byTooltip('Remove from history').first);
            await tester.pumpAndSettle();
            expect(find.text('faith and obedience'), findsNothing);
            await tester.ensureVisible(find.text('Clear all'));
            await tester.pumpAndSettle();
            await tester.tap(find.text('Clear all'));
            await tester.pumpAndSettle();
            expect(
              find.text('Your recent searches will appear here.'),
              findsOneWidget,
            );
            expect(tester.takeException(), isNull);
          },
        );
      }
    }
  }

  testWidgets('shorts has no filter and fill focuses the field', (
    tester,
  ) async {
    await tester.pumpWidget(_app(AppTokens.light, shorts: true));
    await tester.pumpAndSettle();
    expect(find.text('Search Shorts'), findsOneWidget);
    expect(find.byType(FilterChip), findsNothing);
    await tester.tap(find.byTooltip('Fill search').first);
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      'faith and obedience',
    );
    expect(
      tester.widget<TextField>(find.byType(TextField)).focusNode!.hasFocus,
      isTrue,
    );
  });

  for (final entry in [
    ('light', AppTokens.light),
    ('dark', AppTokens.dark),
    ('amoled', amoled),
  ]) {
    testWidgets('media history golden ${entry.$1}', (tester) async {
      tester.view.physicalSize = const Size(390, 440);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(_app(entry.$2));
      await tester.pumpAndSettle();
      await expectLater(
        find.byType(Scaffold),
        matchesGoldenFile('goldens/media_history_${entry.$1}.png'),
      );
    });
  }
}
