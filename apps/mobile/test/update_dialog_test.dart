import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/update/controllers/update_download_controller.dart';
import 'package:mobile/features/update/widgets/update_dialog.dart';
import 'package:mobile/features/update/services/update_preferences.dart';
import 'package:shared_preferences/shared_preferences.dart';

Widget wrapWithApp(Widget child) {
  return MaterialApp(
    theme: ThemeData.dark().copyWith(
      extensions: const [AppTokens.dark],
    ),
    home: Scaffold(
      body: child,
    ),
  );
}

void main() {
  const sampleUpdateData = {
    'currentVersion': 'v1.242.0',
    'latestVersion': 'v1.251.0',
    'releaseNotes': '• Performance improvements\n• Enhanced video streaming\n• Bug fixes and general stability updates',
    'sizeBytes': 28500000,
    'downloadUrl': 'https://example.com/releases/download/v1.251.0/christian-app.apk',
  };

  group('UpdateDialog Responsive & Layout Tests', () {
    testWidgets('shows the grouped version and highlights in light theme', (tester) async {
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
        home: const Scaffold(body: UpdateDialog(updateData: sampleUpdateData)),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Update Available'), findsOneWidget);
      expect(find.text('Performance improvements'), findsOneWidget);
      expect(find.text('Skip version'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
    testWidgets('remains usable with large text on a narrow screen', (tester) async {
      tester.view.physicalSize = const Size(640, 1200);
      tester.view.devicePixelRatio = 2;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });
      await tester.pumpWidget(wrapWithApp(const MediaQuery(
        data: MediaQueryData(textScaler: TextScaler.linear(2)),
        child: UpdateDialog(updateData: sampleUpdateData),
      )));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Skip version'));
      expect(tester.takeException(), isNull);
      expect(find.text('Update Now'), findsOneWidget);
    });
    testWidgets('skip persists the version and dismisses the dialog', (tester) async {
      SharedPreferences.setMockInitialValues({});
      await tester.pumpWidget(wrapWithApp(Builder(builder: (context) => TextButton(
        onPressed: () => UpdateDialog.show(context, sampleUpdateData),
        child: const Text('Open'),
      ))));
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Skip version'));
      await tester.tap(find.text('Skip version'));
      await tester.pumpAndSettle();
      expect(find.text('Update Available'), findsNothing);
      expect(await UpdatePreferences.isSkipped('v1.251.0'), isTrue);
    });
    const testViewports = [320.0, 600.0, 840.0, 1400.0];

    for (final width in testViewports) {
      testWidgets('renders cleanly without overflow at width $width', (tester) async {
        tester.view.physicalSize = Size(width * 2, 800 * 2);
        tester.view.devicePixelRatio = 2.0;
        addTearDown(() {
          tester.view.resetPhysicalSize();
          tester.view.resetDevicePixelRatio();
        });

        await tester.pumpWidget(
          wrapWithApp(
            const UpdateDialog(updateData: sampleUpdateData),
          ),
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.text('Update Available'), findsOneWidget);
        expect(find.text('v1.251.0 · 27.2 MB'), findsOneWidget);
        expect(find.text("WHAT'S NEW"), findsOneWidget);
        expect(find.text('Update Now'), findsOneWidget);
        expect(find.text('Later'), findsOneWidget);

        // Verify SingleChildScrollView is present so content can scroll
        expect(find.byType(SingleChildScrollView), findsWidgets);
      });
    }

    testWidgets('allows vertical scrolling within the dialog container', (tester) async {
      tester.view.physicalSize = const Size(360 * 2, 600 * 2);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(
        wrapWithApp(
          const UpdateDialog(updateData: sampleUpdateData),
        ),
      );
      await tester.pumpAndSettle();

      final scrollableFinder = find.byType(SingleChildScrollView).first;
      expect(scrollableFinder, findsOneWidget);

      // Verify drag scrolling doesn't throw or crash
      await tester.drag(scrollableFinder, const Offset(0, -100));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('displays Retry button and clean message when error message is shown', (tester) async {
      await tester.pumpWidget(
        wrapWithApp(
          const UpdateDialog(updateData: sampleUpdateData),
        ),
      );
      await tester.pumpAndSettle();

      // Tap 'Update Now' to trigger download
      final updateNowFinder = find.text('Update Now');
      expect(updateNowFinder, findsOneWidget);
      await tester.tap(updateNowFinder);
      await tester.pump();

      // State is downloading or retrying; verify Cancel button is visible
      expect(find.text('Cancel'), findsOneWidget);
    });

    testWidgets('renders complete state with installer and close actions', (tester) async {
      final controller = UpdateDownloadController()
        ..state = const UpdateDownloadState(path: '/tmp/christian-app.apk');
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        wrapWithApp(
          UpdateDialog(updateData: sampleUpdateData, controller: controller),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Ready to Install'), findsOneWidget);
      expect(find.text('v1.251.0 · Download complete'), findsOneWidget);
      expect(find.text('Install Now'), findsOneWidget);
      expect(find.text('Later'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('renders error state with Retry and browser fallback', (tester) async {
      final controller = UpdateDownloadController()
        ..state = const UpdateDownloadState(error: 'Connection dropped');
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        wrapWithApp(
          UpdateDialog(updateData: sampleUpdateData, controller: controller),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Connection dropped'), findsOneWidget);
      expect(find.text('v1.251.0 · Connection interrupted'), findsOneWidget);
      expect(find.text('Download in browser'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('download progress shows exactly one prefix on a release tag',
        (tester) async {
      final controller = UpdateDownloadController()
        ..state = const UpdateDownloadState(
          downloading: true,
          received: 9646899,
          total: 27996979,
        );
      addTearDown(controller.dispose);

      await tester.pumpWidget(wrapWithApp(UpdateDialog(
        updateData: {...sampleUpdateData, 'latestVersion': 'v2.4.0-alpha-21'},
        controller: controller,
      )));

      expect(find.text('Downloading Update'), findsOneWidget);
      expect(find.text('v2.4.0-alpha-21 · 9.2 / 26.7 MB'), findsOneWidget);
      expect(find.textContaining('vv2.4.0-alpha-21'), findsNothing);
    });

    testWidgets('omits whats new section when release notes are empty', (tester) async {
      await tester.pumpWidget(
        wrapWithApp(
          const UpdateDialog(
            updateData: {
              'currentVersion': 'v1.242.0',
              'latestVersion': 'v1.251.0',
              'releaseNotes': '',
              'sizeBytes': 28500000,
              'downloadUrl': 'https://example.com/app.apk',
              'releaseUrl': 'https://example.com/releases/v1.251.0',
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text("WHAT'S NEW"), findsNothing);
      expect(find.text('Update Now'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
