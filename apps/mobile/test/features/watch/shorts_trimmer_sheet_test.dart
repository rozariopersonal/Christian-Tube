import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/watch/widgets/shorts_trimmer_sheet.dart';

Widget _buildTestApp({
  required double totalDurationSeconds,
  double currentPlayheadSeconds = 10.0,
  double textScale = 1.0,
}) {
  return MaterialApp(
    theme: ThemeData.dark().copyWith(
      extensions: const [AppTokens.dark],
    ),
    builder: (context, child) {
      return MediaQuery(
        data: MediaQuery.of(context).copyWith(
          textScaler: TextScaler.linear(textScale),
        ),
        child: child!,
      );
    },
    home: Scaffold(
      body: ShortsTrimmerSheet(
        sourceVideoId: 'dQw4w9WgXcQ',
        sourceVideoTitle: 'Faith & Hope Devotional Message',
        currentPlayheadSeconds: currentPlayheadSeconds,
        totalDurationSeconds: totalDurationSeconds,
      ),
    ),
  );
}

void main() {
  group('ShortsTrimmerSheet duration bounds (M-4)', () {
    const durations = [0.0, 5.0, 14.0, 45.0, 179.0, 3600.0];

    for (final duration in durations) {
      testWidgets(
        'renders without ArgumentError or Slider assertion for ${duration.toInt()}s video',
        (tester) async {
          tester.view.physicalSize = const Size(412 * 2, 900 * 2);
          tester.view.devicePixelRatio = 2.0;
          addTearDown(() {
            tester.view.resetPhysicalSize();
            tester.view.resetDevicePixelRatio();
          });

          await tester.pumpWidget(
            _buildTestApp(
              totalDurationSeconds: duration,
              currentPlayheadSeconds: duration / 2,
            ),
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 100));

          expect(tester.takeException(), isNull);

          final slider = tester.widget<Slider>(find.byType(Slider));
          expect(slider.min, lessThanOrEqualTo(slider.max));
          expect(slider.value, greaterThanOrEqualTo(slider.min));
          expect(slider.value, lessThanOrEqualTo(slider.max));

          if (duration > 0 && duration <= 15.0) {
            expect(slider.onChanged, isNull);
            expect(slider.divisions, isNull);
          } else {
            expect(slider.onChanged, isNotNull);
          }

          // Tap duration presets & nudge buttons to verify clamping never throws
          await tester.ensureVisible(find.text('180s (Max)'));
          await tester.tap(find.text('180s (Max)'));
          await tester.pump();
          expect(tester.takeException(), isNull);

          await tester.ensureVisible(find.text('15s'));
          await tester.tap(find.text('15s'));
          await tester.pump();
          expect(tester.takeException(), isNull);
        },
      );
    }
  });

  group('ShortsTrimmerSheet narrow viewport & text-scale overflow (M-5)', () {
    const viewports = [
      (width: 320.0, scale: 1.0),
      (width: 320.0, scale: 2.0),
      (width: 360.0, scale: 1.0),
      (width: 412.0, scale: 1.0),
      (width: 600.0, scale: 1.0),
      (width: 840.0, scale: 1.0),
    ];

    for (final vp in viewports) {
      testWidgets(
        'renders with zero RenderFlex overflows at ${vp.width.toInt()}dp (scale ${vp.scale}x)',
        (tester) async {
          final errors = <FlutterErrorDetails>[];
          final previousOnError = FlutterError.onError;
          FlutterError.onError = (details) {
            errors.add(details);
          };
          addTearDown(() {
            FlutterError.onError = previousOnError;
          });

          tester.view.physicalSize = Size(vp.width * 2, 900 * 2);
          tester.view.devicePixelRatio = 2.0;
          addTearDown(() {
            tester.view.resetPhysicalSize();
            tester.view.resetDevicePixelRatio();
          });

          await tester.pumpWidget(
            _buildTestApp(
              totalDurationSeconds: 600.0,
              currentPlayheadSeconds: 120.0,
              textScale: vp.scale,
            ),
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 100));

          FlutterError.onError = previousOnError;
          final overflowErrors = errors
              .where((e) => e.toString().contains('overflowed'))
              .toList();
          expect(overflowErrors, isEmpty);
          expect(tester.takeException(), isNull);
          expect(find.text('Publish Short (720p)'), findsOneWidget);
        },
      );
    }
  });
}
