import 'package:mobile/features/help/models/help_guide_models.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/core/layout/shell_back_handler.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/help/controllers/help_hub_controller.dart';
import 'package:mobile/features/help/controllers/help_tour_controller.dart';
import 'package:mobile/features/help/l10n/help_strings_en.dart';
import 'package:mobile/features/help/l10n/help_strings_ta.dart';
import 'package:mobile/features/help/models/tour_models.dart';
import 'package:mobile/features/help/screens/help_hub_screen.dart';
import 'package:mobile/features/help/services/tour_target_registry.dart';
import 'package:mobile/features/help/widgets/contextual_tip_banner.dart';
import 'package:mobile/features/help/widgets/tour_spotlight_overlay.dart';
import 'package:mobile/features/help/widgets/tour_spotlight_painter.dart';
import 'package:mobile/features/help/widgets/tour_tooltip_card.dart';
import 'package:mobile/features/profile/widgets/settings_app_tab.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

ThemeData _buildTheme(AppTokens tokens) {
  final brightness = tokens.isDark ? Brightness.dark : Brightness.light;
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: ColorScheme.fromSeed(
      seedColor: tokens.accent,
      brightness: brightness,
    ),
    scaffoldBackgroundColor: tokens.background,
    extensions: <ThemeExtension<dynamic>>[tokens],
  );
}

Widget _wrapApp({
  required Widget child,
  AppTokens tokens = AppTokens.light,
  Locale locale = const Locale('en'),
}) {
  return MaterialApp(locale: locale, theme: _buildTheme(tokens), home: child);
}

void _setViewport(WidgetTester tester, Size size) {
  tester.view.devicePixelRatio = 1.0;
  tester.view.physicalSize = size;
  addTearDown(() {
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
}

void main() {
  const en = HelpStringsEn();
  const ta = HelpStringsTa();

  final amoledTokens = AppTokens.dark.copyWith(
    background: const Color(0xFF000000),
  );

  final themeMatrix = <String, AppTokens>{
    'light': AppTokens.light,
    'dark': AppTokens.dark,
    'amoled': amoledTokens,
  };

  const viewports = <Size>[
    Size(320, 640),
    Size(600, 800),
    Size(840, 900),
    Size(1400, 900),
  ];

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await HelpTourController.instance.initialize(force: true);
    await HelpTourController.instance.setLangOverride(null);
    await HelpTourController.instance.resetAll();
  });

  tearDown(() {
    TourTargetRegistry.instance.reset();
    ShellBackHandler.resetInterceptors();
  });

  group('HelpHubScreen responsive & theme matrix', () {
    for (final entry in themeMatrix.entries) {
      for (final size in viewports) {
        testWidgets(
            'renders without overflow or back arrow in ${entry.key} at '
            '${size.width.toInt()}x${size.height.toInt()}', (
          WidgetTester tester,
        ) async {
          final errors = <FlutterErrorDetails>[];
          final previousOnError = FlutterError.onError;
          FlutterError.onError = errors.add;
          addTearDown(() => FlutterError.onError = previousOnError);

          _setViewport(tester, size);

          final tourController = HelpTourController();
          await tourController.initialize();
          final hubController = HelpHubController();
          addTearDown(() {
            tourController.dispose();
            hubController.dispose();
          });

          await tester.pumpWidget(
            _wrapApp(
              tokens: entry.value,
              child: HelpHubScreen(
                tourController: tourController,
                hubController: hubController,
              ),
            ),
          );
          await tester.pumpAndSettle();

          expect(errors, isEmpty);
          expect(tester.takeException(), isNull);
          expect(find.text(en.helpTitle), findsOneWidget);
          expect(find.byIcon(Icons.arrow_back), findsNothing);
          expect(find.byIcon(Icons.arrow_back_ios), findsNothing);
          expect(find.byIcon(Icons.arrow_back_ios_new), findsNothing);
        });
      }
    }

    testWidgets('Guides expand singly and Try It opens the destination',
        (tester) async {
      _setViewport(tester, const Size(320, 640));
      final hub = HelpHubController();
      addTearDown(hub.dispose);
      String? route;
      await tester.pumpWidget(_wrapApp(
        child: HelpHubScreen(
          hubController: hub,
          preferenceService: UserPreferenceService.forTesting(
            initial: const UserPreference(languages: ['en']),
          ),
          onNavigate: (value, {required usePush}) => route = value,
        ),
      ));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
          find.text(en.audioSermonsGuide.title), 200,
          scrollable: find.byType(Scrollable).first);
      await tester.ensureVisible(find.text(en.audioSermonsGuide.title));
      await tester.pumpAndSettle();
      await tester.tap(find.text(en.audioSermonsGuide.title));
      await tester.pumpAndSettle();
      expect(hub.state.expandedGuideId, HelpGuideId.audioSermons);
      final action = find.text('${en.audioSermonsGuide.ctaLabel} →');
      await tester.ensureVisible(action);
      await tester.tap(action);
      expect(route, '/audio');
    });

    testWidgets('Help supports increased text scale on compact screens',
        (tester) async {
      _setViewport(tester, const Size(320, 640));
      await tester.pumpWidget(_wrapApp(
        child: MediaQuery(
          data: const MediaQueryData(
              size: Size(320, 640), textScaler: TextScaler.linear(2)),
          child: HelpHubScreen(
              preferenceService: UserPreferenceService.forTesting(
            initial: const UserPreference(languages: ['en']),
          )),
        ),
      ));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets(
      'Profile language changes rebuild guides without controls, '
      'and feedback button invokes callback',
      (WidgetTester tester) async {
        _setViewport(tester, const Size(600, 900));

        final tourController = HelpTourController();
        await tourController.initialize();
        final hubController = HelpHubController();
        addTearDown(() {
          tourController.dispose();
          hubController.dispose();
        });

        var feedbackOpened = false;
        final preferences = UserPreferenceService.forTesting(
          initial: const UserPreference(languages: ['en', 'ta']),
        );

        await tester.pumpWidget(
          _wrapApp(
            child: HelpHubScreen(
              tourController: tourController,
              hubController: hubController,
              preferenceService: preferences,
              onOpenFeedback: (_) => feedbackOpened = true,
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text(en.helpTitle), findsOneWidget);
        expect(find.text(en.overviewTourName), findsOneWidget);

        expect(find.byType(ChoiceChip), findsNothing);
        expect(find.byType(TextField), findsNothing);
        await preferences.savePreferences(
          const UserPreference(languages: ['ta', 'en']),
          syncWithBackend: false,
          applyRuntime: false,
        );
        await tester.pumpAndSettle();
        expect(find.text(ta.helpTitle), findsOneWidget);
        expect(find.text(ta.overviewTourName), findsOneWidget);
        await preferences.savePreferences(
          const UserPreference(languages: ['en', 'ta']),
          syncWithBackend: false,
          applyRuntime: false,
        );
        await tester.pumpAndSettle();
        expect(find.text(en.helpTitle), findsOneWidget);

        // Scroll to and tap Feedback button -> invokes onOpenFeedback.
        final feedbackFinder = find.text(en.feedbackButtonLabel);
        await tester.scrollUntilVisible(
          feedbackFinder,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();

        await tester.tap(feedbackFinder);
        await tester.pump();

        expect(feedbackOpened, isTrue);
      },
    );
  });

  group('TourSpotlightOverlay', () {
    testWidgets(
        'mounted target renders step 1/4, advances to 2/4 on Next, '
        'and dismisses on Skip', (WidgetTester tester) async {
      _setViewport(tester, const Size(400, 800));

      final controller = HelpTourController();
      await controller.initialize();
      addTearDown(controller.dispose);

      final navBarKey = TourTargetRegistry.instance.keyFor(
        TourKeySlot.navBottomBar,
      );

      await tester.pumpWidget(
        _wrapApp(
          child: TourSpotlightOverlay(
            controller: controller,
            child: Scaffold(
              body: const Center(child: Text('Feed Body')),
              bottomNavigationBar: SizedBox(
                key: navBarKey,
                height: 64,
                child: const Center(child: Text('Bottom Nav')),
              ),
            ),
          ),
        ),
      );
      await tester.pump();

      controller.startTour(TourId.appOverview);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(find.byType(TourTooltipCard), findsOneWidget);
      expect(find.text('${en.overviewTourName} · 1 / 4'), findsOneWidget);
      expect(find.text(en.appOverviewSteps[0].title), findsOneWidget);

      await tester.tap(find.text(en.nextLabel));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(find.text('${en.overviewTourName} · 2 / 4'), findsOneWidget);
      expect(find.text(en.appOverviewSteps[1].title), findsOneWidget);

      await tester.tap(find.text(en.skipLabel));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(controller.state.isTourActive, isFalse);
      expect(find.byType(TourTooltipCard), findsNothing);
    });

    testWidgets(
      'unmounted target falls back to centered tooltip card with zero exceptions',
      (WidgetTester tester) async {
        _setViewport(tester, const Size(400, 800));

        final controller = HelpTourController();
        await controller.initialize();
        addTearDown(controller.dispose);

        await tester.pumpWidget(
          _wrapApp(
            child: TourSpotlightOverlay(
              controller: controller,
              child: const Scaffold(
                body: Center(child: Text('Empty Bible Surface')),
              ),
            ),
          ),
        );
        await tester.pump();

        controller.startTour(TourId.bibleStudy);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 50));

        expect(tester.takeException(), isNull);
        expect(find.byType(TourTooltipCard), findsOneWidget);
        expect(find.text('${en.bibleTourName} · 1 / 3'), findsOneWidget);

        // Verify card is centered horizontally & vertically in the viewport.
        final cardCenter = tester.getCenter(find.byType(TourTooltipCard));
        expect(cardCenter.dx, closeTo(200, 4));
        expect(cardCenter.dy, closeTo(400, 4));
      },
    );

    testWidgets('ShellBackHandler back pop dismisses active tour cleanly', (
      WidgetTester tester,
    ) async {
      _setViewport(tester, const Size(400, 800));

      final controller = HelpTourController();
      await controller.initialize();
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        _wrapApp(
          child: ShellBackHandler(
            path: '/feed',
            child: TourSpotlightOverlay(
              controller: controller,
              child: const Scaffold(body: Center(child: Text('Shell Body'))),
            ),
          ),
        ),
      );
      await tester.pump();

      controller.startTour(TourId.appOverview);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(controller.state.isTourActive, isTrue);
      expect(find.byType(TourTooltipCard), findsOneWidget);

      await tester.binding.handlePopRoute();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(controller.state.isTourActive, isFalse);
      expect(find.byType(TourTooltipCard), findsNothing);
    });

    for (final size in const <Size>[Size(320, 640), Size(840, 900)]) {
      testWidgets(
          'renders active tour without overflow at '
          '${size.width.toInt()}x${size.height.toInt()}', (
        WidgetTester tester,
      ) async {
        final errors = <FlutterErrorDetails>[];
        final previousOnError = FlutterError.onError;
        FlutterError.onError = errors.add;
        addTearDown(() => FlutterError.onError = previousOnError);

        _setViewport(tester, size);

        final controller = HelpTourController();
        await controller.initialize();
        addTearDown(controller.dispose);

        final navKey = TourTargetRegistry.instance.keyFor(
          size.width < 600 ? TourKeySlot.navBottomBar : TourKeySlot.navRail,
        );

        await tester.pumpWidget(
          _wrapApp(
            child: TourSpotlightOverlay(
              controller: controller,
              child: Scaffold(
                body: size.width < 600
                    ? const Center(child: Text('Compact Content'))
                    : Row(
                        children: <Widget>[
                          SizedBox(
                            key: navKey,
                            width: 80,
                            child: const Center(child: Text('Rail')),
                          ),
                          const Expanded(
                            child: Center(child: Text('Expanded Content')),
                          ),
                        ],
                      ),
                bottomNavigationBar: size.width < 600
                    ? SizedBox(
                        key: navKey,
                        height: 64,
                        child: const Center(child: Text('Nav')),
                      )
                    : null,
              ),
            ),
          ),
        );
        await tester.pump();

        controller.startTour(TourId.appOverview);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 50));

        expect(errors, isEmpty);
        expect(tester.takeException(), isNull);
        expect(find.byType(TourTooltipCard), findsOneWidget);
      });
    }

    testWidgets(
      'retries target resolution when destination target mounts on a later frame',
      (WidgetTester tester) async {
        _setViewport(tester, const Size(400, 800));

        final controller = HelpTourController();
        await controller.initialize();
        addTearDown(controller.dispose);

        final biblePillKey = TourTargetRegistry.instance.keyFor(
          TourKeySlot.bibleVersionPill,
        );
        final showTarget = ValueNotifier<bool>(false);
        addTearDown(showTarget.dispose);

        await tester.pumpWidget(
          _wrapApp(
            child: TourSpotlightOverlay(
              controller: controller,
              child: Scaffold(
                body: ValueListenableBuilder<bool>(
                  valueListenable: showTarget,
                  builder: (context, mountedTarget, _) {
                    if (!mountedTarget) {
                      return const Center(child: Text('Transitioning...'));
                    }
                    return Align(
                      alignment: Alignment.topLeft,
                      child: SizedBox(
                        key: biblePillKey,
                        width: 120,
                        height: 40,
                        child: const Text('ESV'),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
        );
        await tester.pump();

        // Start tour before destination widget mounts (centered fallback first).
        controller.startTour(TourId.bibleStudy);
        await tester.pump();
        await tester.pump();

        // Now mount destination target widget (simulates GoRouter route build).
        showTarget.value = true;
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 50));

        // Verify CustomPaint now has a non-null cutoutRect snapped to target.
        final customPaints = tester.widgetList<CustomPaint>(
          find.byType(CustomPaint),
        );
        final spotlightPainter = customPaints
            .map((cp) => cp.painter)
            .whereType<TourSpotlightPainter>()
            .single;
        expect(spotlightPainter.cutoutRect, isNotNull);
        expect(spotlightPainter.cutoutRect!.width, closeTo(120, 1));
      },
    );
  });

  group('ContextualTipBanner', () {
    testWidgets(
      'renders when initialized, invokes onPrimaryCta, and hides on Got it',
      (WidgetTester tester) async {
        _setViewport(tester, const Size(400, 800));

        final controller = HelpTourController();
        await controller.initialize();
        addTearDown(controller.dispose);

        var ctaTapped = false;

        await tester.pumpWidget(
          _wrapApp(
            child: Scaffold(
              body: ContextualTipBanner(
                tipId: ContextualTipId.bibleReader,
                controller: controller,
                onPrimaryCta: () => ctaTapped = true,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text(en.bibleTip.title), findsOneWidget);
        expect(find.text(en.bibleTip.ctaLabel!), findsOneWidget);

        await tester.tap(find.text(en.bibleTip.ctaLabel!));
        await tester.pump();
        expect(ctaTapped, isTrue);

        await tester.tap(find.text(en.gotItLabel));
        await tester.pumpAndSettle();

        expect(controller.isTipVisible(ContextualTipId.bibleReader), isFalse);
        expect(find.text(en.bibleTip.title), findsNothing);
      },
    );

    for (final size in const <Size>[Size(320, 640), Size(1400, 900)]) {
      testWidgets(
        'renders without overflow at ${size.width.toInt()}x${size.height.toInt()}',
        (WidgetTester tester) async {
          final errors = <FlutterErrorDetails>[];
          final previousOnError = FlutterError.onError;
          FlutterError.onError = errors.add;
          addTearDown(() => FlutterError.onError = previousOnError);

          _setViewport(tester, size);

          final controller = HelpTourController();
          await controller.initialize();
          addTearDown(controller.dispose);

          await tester.pumpWidget(
            _wrapApp(
              child: Scaffold(
                body: Padding(
                  padding: const EdgeInsets.all(16),
                  child: ContextualTipBanner(
                    tipId: ContextualTipId.bibleReader,
                    controller: controller,
                    onPrimaryCta: () {},
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          expect(errors, isEmpty);
          expect(tester.takeException(), isNull);
          expect(find.text(en.bibleTip.title), findsOneWidget);
        },
      );
    }
  });

  group('SettingsAppTab Reset Confirmation AlertDialog', () {
    testWidgets(
      'tapping Replay Guided Tour opens centered AlertDialog and Cancel dismisses',
      (WidgetTester tester) async {
        _setViewport(tester, const Size(600, 800));

        await tester.pumpWidget(
          _wrapApp(
            child: const Scaffold(body: SettingsAppTab(version: '2.0.0')),
          ),
        );
        await tester.pumpAndSettle();

        final replayTileFinder = find.text(en.replayTourTitle);
        await tester.scrollUntilVisible(
          replayTileFinder,
          250,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();

        expect(replayTileFinder, findsOneWidget);
        await tester.tap(replayTileFinder);
        await tester.pumpAndSettle();

        expect(find.byType(AlertDialog), findsOneWidget);
        expect(find.text(en.resetDialogTitle), findsOneWidget);
        expect(find.text(en.cancelLabel), findsOneWidget);
        expect(find.text(en.resetDialogConfirmLabel), findsOneWidget);

        await tester.tap(find.text(en.cancelLabel));
        await tester.pumpAndSettle();

        expect(find.byType(AlertDialog), findsNothing);
      },
    );
  });
}
