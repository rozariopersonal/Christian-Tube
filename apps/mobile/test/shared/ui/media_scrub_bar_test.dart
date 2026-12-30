import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/media_scrub_bar.dart';

void _setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData _theme(AppTokens tokens, Brightness brightness) => ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: ColorScheme.fromSeed(
        seedColor: tokens.accent,
        brightness: brightness,
      ),
      extensions: [tokens],
    );

void main() {
  group('MediaScrubBar', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders cleanly at ${width.toInt()}dp with 1.8x text scale',
          (tester) async {
        _setSurfaceSize(tester, width, 400);
        for (final entry in [
          ('light', _theme(AppTokens.light, Brightness.light), false),
          ('dark', _theme(AppTokens.dark, Brightness.dark), false),
          (
            'amoled',
            _theme(
              AppTokens.dark.copyWith(background: AppTokens.dark.scrim),
              Brightness.dark,
            ),
            false,
          ),
          ('immersive', _theme(AppTokens.dark, Brightness.dark), true),
        ]) {
          await tester.pumpWidget(
            MaterialApp(
              theme: entry.$2,
              home: MediaQuery(
                data: const MediaQueryData(
                  textScaler: TextScaler.linear(1.8),
                ),
                child: Scaffold(
                  body: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    child: MediaScrubBar(
                      positionSeconds: 754,
                      durationSeconds: 3930,
                      immersive: entry.$3,
                      onScrubEnd: (_) {},
                    ),
                  ),
                ),
              ),
            ),
          );
          await tester.pump();

          expect(find.text('12:34'), findsOneWidget, reason: entry.$1);
          expect(find.text('1:05:30'), findsOneWidget, reason: entry.$1);
          expect(tester.takeException(), isNull, reason: entry.$1);
        }
      });
    }

    testWidgets('horizontal drag previews floating bubble and commits seek',
        (tester) async {
      _setSurfaceSize(tester, 400, 300);
      double? started;
      double? updated;
      double? committed;

      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.light, Brightness.light),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 300,
                child: MediaScrubBar(
                  positionSeconds: 60,
                  durationSeconds: 600,
                  onScrubStart: (s) => started = s,
                  onScrubUpdate: (u) => updated = u,
                  onScrubEnd: (e) => committed = e,
                ),
              ),
            ),
          ),
        ),
      );

      final rect = tester.getRect(find.byType(GestureDetector));
      final gesture = await tester.startGesture(
        Offset(rect.left + 60, rect.center.dy),
      );
      await gesture.moveBy(const Offset(30, 0));
      await gesture.moveBy(const Offset(60, 0));
      await tester.pump();

      expect(started, isNotNull);
      expect(updated, closeTo(300, 15));
      // Floating live seek bubble is visible during drag alongside timestamp.
      expect(find.text('5:00'), findsNWidgets(2));

      await gesture.up();
      await tester.pump();

      expect(committed, closeTo(300, 15));
      expect(find.text('5:00'), findsNothing); // controlled parent stayed at 60s
      expect(tester.takeException(), isNull);
    });

    testWidgets('tap jumps directly to tapped position', (tester) async {
      _setSurfaceSize(tester, 400, 300);
      double? committed;

      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.dark, Brightness.dark),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 300,
                child: MediaScrubBar(
                  positionSeconds: 0,
                  durationSeconds: 100,
                  onScrubEnd: (e) => committed = e,
                ),
              ),
            ),
          ),
        ),
      );

      final rect = tester.getRect(find.byType(GestureDetector));
      await tester.tapAt(Offset(rect.left + rect.width * 0.75, rect.center.dy));
      await tester.pump();

      expect(committed, closeTo(75, 1));
    });

    testWidgets('horizontal drag cancel commits last drag position',
        (tester) async {
      _setSurfaceSize(tester, 400, 300);
      double? committed;

      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.light, Brightness.light),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 300,
                child: MediaScrubBar(
                  positionSeconds: 0,
                  durationSeconds: 100,
                  onScrubEnd: (e) => committed = e,
                ),
              ),
            ),
          ),
        ),
      );

      final rect = tester.getRect(find.byType(GestureDetector));
      final gesture = await tester.startGesture(
        Offset(rect.left + 60, rect.center.dy),
      );
      await gesture.moveBy(const Offset(30, 0));
      await gesture.moveBy(const Offset(60, 0));
      await tester.pump();
      await gesture.cancel();
      await tester.pump();

      expect(committed, isNotNull);
      expect(committed!, greaterThan(30));
    });

    testWidgets('vertical drag does not hijack scroll gestures', (tester) async {
      _setSurfaceSize(tester, 400, 300);
      final scrollController = ScrollController();
      addTearDown(scrollController.dispose);
      var scrubbed = false;

      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.light, Brightness.light),
          home: Scaffold(
            body: SingleChildScrollView(
              controller: scrollController,
              child: Column(
                children: [
                  MediaScrubBar(
                    positionSeconds: 30,
                    durationSeconds: 120,
                    onScrubStart: (_) => scrubbed = true,
                    onScrubEnd: (_) => scrubbed = true,
                  ),
                  const SizedBox(height: 800),
                ],
              ),
            ),
          ),
        ),
      );

      final rect = tester.getRect(find.byType(MediaScrubBar));
      await tester.dragFrom(
        Offset(rect.center.dx, rect.top + 26),
        const Offset(0, -160),
      );
      await tester.pumpAndSettle();

      expect(scrubbed, isFalse);
      expect(scrollController.offset, greaterThan(0));
    });

    testWidgets('disables scrubbing safely when duration is zero',
        (tester) async {
      var scrubbed = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.light, Brightness.light),
          home: Scaffold(
            body: MediaScrubBar(
              positionSeconds: 12,
              durationSeconds: 0,
              onScrubEnd: (_) => scrubbed = true,
            ),
          ),
        ),
      );

      expect(find.text('--:--'), findsOneWidget);
      final rect = tester.getRect(find.byType(GestureDetector));
      await tester.tapAt(rect.center);
      await tester.pump();

      expect(scrubbed, isFalse);
      expect(tester.takeException(), isNull);
    });

    testWidgets('exposes accessible slider semantics with 10s step actions',
        (tester) async {
      final handle = tester.ensureSemantics();
      double? committed;

      await tester.pumpWidget(
        MaterialApp(
          theme: _theme(AppTokens.light, Brightness.light),
          home: Scaffold(
            body: MediaScrubBar(
              positionSeconds: 30,
              durationSeconds: 120,
              onScrubEnd: (v) => committed = v,
            ),
          ),
        ),
      );

      final node = tester.getSemantics(find.byType(MediaScrubBar));
      final data = node.getSemanticsData();
      expect(data.label, 'Seek position');
      expect(data.value, '0:30 of 2:00');
      expect(data.increasedValue, '0:40');
      expect(data.decreasedValue, '0:20');

      node.owner!.performAction(node.id, SemanticsAction.increase);
      await tester.pump();
      expect(committed, 40);

      node.owner!.performAction(node.id, SemanticsAction.decrease);
      await tester.pump();
      expect(committed, 20);

      handle.dispose();
    });
  });
}
