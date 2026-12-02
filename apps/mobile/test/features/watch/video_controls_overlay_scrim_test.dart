import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/watch/widgets/flutter_video_controls_overlay.dart';

ThemeData _testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('FlutterVideoControlsOverlay scrim & hit-testing (M-3)', () {
    testWidgets('tapping empty video area hides and shows controls',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: const Scaffold(
            body: Center(
              child: SizedBox(
                width: 800,
                height: 450,
                child: FlutterVideoControlsOverlay(
                  isPlaying: false,
                  isBuffering: false,
                  position: Duration(seconds: 60),
                  duration: Duration(minutes: 10),
                  playbackRate: 1.0,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final overlayTopLeft =
          tester.getTopLeft(find.byType(FlutterVideoControlsOverlay));
      // Top-center empty area (outside left/right double-tap zones and center buttons)
      final emptyPoint = overlayTopLeft + const Offset(400, 40);

      // Initially controls are visible (IgnorePointer wrapping HUD has ignoring == false)
      final hudIgnorePointer = find.ancestor(
        of: find.byIcon(Icons.play_arrow_rounded),
        matching: find.byType(IgnorePointer),
      );
      expect(tester.widget<IgnorePointer>(hudIgnorePointer.first).ignoring, isFalse);

      // Tap empty area -> controls should hide
      await tester.tapAt(emptyPoint);
      await tester.pumpAndSettle();
      expect(tester.widget<IgnorePointer>(hudIgnorePointer.first).ignoring, isTrue);

      // Tap empty area again -> controls should reappear
      await tester.tapAt(emptyPoint);
      await tester.pumpAndSettle();
      expect(tester.widget<IgnorePointer>(hudIgnorePointer.first).ignoring, isFalse);
    });

    testWidgets(
        'double-tap left/right seeks even when controls are visible and supports chained seeks',
        (tester) async {
      var currentPos = const Duration(seconds: 60);
      final seekTargets = <Duration>[];

      await tester.pumpWidget(
        MaterialApp(
          theme: _testTheme(),
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, setState) => Center(
                child: SizedBox(
                  width: 800,
                  height: 450,
                  child: FlutterVideoControlsOverlay(
                    isPlaying: false,
                    isBuffering: false,
                    position: currentPos,
                    duration: const Duration(minutes: 10),
                    playbackRate: 1.0,
                    onSeek: (target) {
                      seekTargets.add(target);
                      setState(() => currentPos = target);
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final overlayTopLeft =
          tester.getTopLeft(find.byType(FlutterVideoControlsOverlay));
      final leftZonePoint = overlayTopLeft + const Offset(100, 120);
      final rightZonePoint = overlayTopLeft + const Offset(700, 120);

      // First double-tap on left zone while controls are visible -> -10s (50s)
      await tester.tapAt(leftZonePoint);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tapAt(leftZonePoint);
      await tester.pump(const Duration(milliseconds: 100));
      expect(seekTargets, [const Duration(seconds: 50)]);

      // Chained second double-tap on left zone -> -10s again (40s)
      await tester.tapAt(leftZonePoint);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tapAt(leftZonePoint);
      await tester.pump(const Duration(milliseconds: 100));
      expect(
        seekTargets,
        [const Duration(seconds: 50), const Duration(seconds: 40)],
      );

      // Double-tap on right zone -> +10s (50s)
      await tester.tapAt(rightZonePoint);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tapAt(rightZonePoint);
      await tester.pump(const Duration(milliseconds: 100));
      expect(
        seekTargets.last,
        const Duration(seconds: 50),
      );

      // Flush feedback timers (650ms) cleanly before teardown
      await tester.pump(const Duration(milliseconds: 700));
    });
  });
}
