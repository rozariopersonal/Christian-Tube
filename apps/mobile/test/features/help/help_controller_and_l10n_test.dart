import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:mobile/features/help/controllers/help_hub_controller.dart';
import 'package:mobile/features/help/controllers/help_tour_controller.dart';
import 'package:mobile/features/help/l10n/help_strings.dart';
import 'package:mobile/features/help/l10n/help_strings_en.dart';
import 'package:mobile/features/help/l10n/help_strings_resolver.dart';
import 'package:mobile/features/help/models/help_guide_models.dart';
import 'package:mobile/features/help/models/tour_models.dart';
import 'package:mobile/features/help/services/help_preferences_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  AnalyticsService createTestAnalytics() {
    return AnalyticsService.forTesting(
      enableTimer: false,
      sender: (_) async {},
    );
  }

  group('HelpPreferencesService & HelpTourController', () {
    late HelpPreferencesService prefsService;
    late HelpTourController controller;

    setUp(() {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      prefsService = HelpPreferencesService();
      controller = HelpTourController(
        preferences: prefsService,
        analytics: createTestAnalytics(),
      );
    });

    tearDown(() {
      controller.dispose();
    });

    test('initialize() loads persisted dismissed tips and language override',
        () async {
      await prefsService.setTipDismissed(ContextualTipId.bibleReader, true);
      await prefsService.setTipDismissed(ContextualTipId.downloads, true);
      await prefsService.setLangOverride('hi');

      expect(controller.state.isInitialized, isFalse);
      expect(controller.isTipVisible(ContextualTipId.bookReader), isFalse);

      await controller.initialize();

      expect(controller.state.isInitialized, isTrue);
      expect(
        controller.state.dismissedTips,
        equals(<ContextualTipId>{
          ContextualTipId.bibleReader,
          ContextualTipId.downloads,
        }),
      );
      expect(controller.state.langOverride, equals('hi'));
      expect(controller.isTipVisible(ContextualTipId.bibleReader), isFalse);
      expect(controller.isTipVisible(ContextualTipId.downloads), isFalse);
      expect(controller.isTipVisible(ContextualTipId.bookReader), isTrue);
    });

    test(
        'first-run flow starts appOverview once and skips marking pending if already completed',
        () async {
      expect(await prefsService.isFirstRunTourPending(), isFalse);
      expect(await controller.maybeStartPendingFirstRunTour(), isFalse);

      await controller.markFirstRunTourPending();
      expect(await prefsService.isFirstRunTourPending(), isTrue);

      final startedFirst = await controller.maybeStartPendingFirstRunTour();
      expect(startedFirst, isTrue);
      expect(controller.state.activeTour, equals(TourId.appOverview));
      expect(controller.state.stepIndex, equals(0));
      expect(await prefsService.isFirstRunTourPending(), isFalse);

      final startedSecond = await controller.maybeStartPendingFirstRunTour();
      expect(startedSecond, isFalse);

      // Once appOverview is completed, markFirstRunTourPending() must not mark pending.
      await prefsService.setTourCompleted(TourId.appOverview, true);
      await controller.markFirstRunTourPending();
      expect(await prefsService.isFirstRunTourPending(), isFalse);
    });

    test(
        'step progression completes 4-step appOverview tour and previousStep clamps at 0',
        () async {
      controller.startTour(TourId.appOverview);
      expect(controller.state.isTourActive, isTrue);
      expect(controller.state.activeTour, equals(TourId.appOverview));
      expect(controller.state.activeSteps.length, equals(4));
      expect(controller.state.stepIndex, equals(0));

      // Clamps at 0 when already on first step.
      controller.previousStep();
      expect(controller.state.stepIndex, equals(0));

      await controller.nextStep();
      expect(controller.state.stepIndex, equals(1));

      controller.previousStep();
      expect(controller.state.stepIndex, equals(0));

      // Advance through all 4 steps to completion.
      await controller.nextStep(); // -> 1
      expect(controller.state.stepIndex, equals(1));
      await controller.nextStep(); // -> 2
      expect(controller.state.stepIndex, equals(2));
      await controller.nextStep(); // -> 3
      expect(controller.state.stepIndex, equals(3));
      expect(await prefsService.isTourCompleted(TourId.appOverview), isFalse);

      await controller.nextStep(); // completes tour
      expect(controller.state.isTourActive, isFalse);
      expect(controller.state.activeTour, isNull);
      expect(controller.state.stepIndex, equals(0));
      expect(await prefsService.isTourCompleted(TourId.appOverview), isTrue);
    });

    test(
        'dismissActiveTour(reason: back_gesture) clears activeTour and marks tour completed',
        () async {
      controller.startTour(TourId.appOverview);
      await controller.nextStep();
      expect(controller.state.activeTour, equals(TourId.appOverview));
      expect(controller.state.stepIndex, equals(1));

      await controller.dismissActiveTour(reason: 'back_gesture');

      expect(controller.state.activeTour, isNull);
      expect(controller.state.isTourActive, isFalse);
      expect(controller.state.stepIndex, equals(0));
      expect(await prefsService.isTourCompleted(TourId.appOverview), isTrue);
    });

    test(
        'dismissTip hides tip immediately and persists across re-initialization',
        () async {
      await controller.initialize();
      expect(controller.isTipVisible(ContextualTipId.bibleReader), isTrue);

      await controller.dismissTip(ContextualTipId.bibleReader);
      expect(controller.isTipVisible(ContextualTipId.bibleReader), isFalse);
      expect(
        await prefsService.isTipDismissed(ContextualTipId.bibleReader),
        isTrue,
      );

      final freshController = HelpTourController(
        preferences: prefsService,
        analytics: createTestAnalytics(),
      );
      addTearDown(freshController.dispose);

      await freshController.initialize();
      expect(
        freshController.isTipVisible(ContextualTipId.bibleReader),
        isFalse,
      );
      expect(
        freshController.isTipVisible(ContextualTipId.bookReader),
        isTrue,
      );
    });

    test(
        'setLangOverride persists and resetAll clears tours and tips while preserving language override',
        () async {
      await controller.initialize();

      await controller.setLangOverride('ta');
      expect(controller.state.langOverride, equals('ta'));
      expect(await prefsService.getLangOverride(), equals('ta'));

      await prefsService.setTourCompleted(TourId.appOverview, true);
      await prefsService.setTourCompleted(TourId.bibleStudy, true);
      await controller.dismissTip(ContextualTipId.bibleReader);
      await controller.dismissTip(ContextualTipId.bookReader);
      controller.startTour(TourId.bibleStudy);

      await controller.resetAll();

      expect(controller.state.activeTour, isNull);
      expect(controller.state.stepIndex, equals(0));
      expect(controller.state.dismissedTips, isEmpty);
      expect(controller.isTipVisible(ContextualTipId.bibleReader), isTrue);
      expect(controller.isTipVisible(ContextualTipId.bookReader), isTrue);
      expect(await prefsService.isTourCompleted(TourId.appOverview), isFalse);
      expect(await prefsService.isTourCompleted(TourId.bibleStudy), isFalse);
      expect(
        await prefsService.isTipDismissed(ContextualTipId.bibleReader),
        isFalse,
      );
      expect(controller.state.langOverride, equals('ta'));
      expect(await prefsService.getLangOverride(), equals('ta'));
    });
  });

  group('HelpHubController', () {
    late HelpHubController hubController;
    const strings = HelpStringsEn();

    setUp(() {
      hubController = HelpHubController(analytics: createTestAnalytics());
    });

    tearDown(() {
      hubController.dispose();
    });

    test('default expandedGuideId is HelpGuideId.bibleStudy', () {
      expect(hubController.state.expandedGuideId, equals(HelpGuideId.bibleStudy));
      expect(hubController.state.searchQuery, isEmpty);
    });

    test('toggleGuide expands and collapses cleanly', () {
      // Currently bibleStudy is expanded; toggling it collapses it.
      hubController.toggleGuide(HelpGuideId.bibleStudy);
      expect(hubController.state.expandedGuideId, isNull);

      // Toggling another guide expands that guide.
      hubController.toggleGuide(HelpGuideId.offlineDownloads);
      expect(
        hubController.state.expandedGuideId,
        equals(HelpGuideId.offlineDownloads),
      );

      // Switching directly to a different guide expands the new guide.
      hubController.toggleGuide(HelpGuideId.lockScreenWords);
      expect(
        hubController.state.expandedGuideId,
        equals(HelpGuideId.lockScreenWords),
      );

      // Toggling the currently expanded guide collapses it.
      hubController.toggleGuide(HelpGuideId.lockScreenWords);
      expect(hubController.state.expandedGuideId, isNull);
    });

    test('kHelpGuideSpecs contains all 8 guides and copyForGuide maps every HelpGuideId', () {
      expect(kHelpGuideSpecs.length, equals(8));
      expect(HelpGuideId.values.length, equals(8));
      expect(
        kHelpGuideSpecs.map((spec) => spec.id).toSet(),
        equals(HelpGuideId.values.toSet()),
      );

      for (final id in HelpGuideId.values) {
        final copy = hubController.copyForGuide(strings, id);
        expect(copy.category.trim(), isNotEmpty, reason: 'id=$id category');
        expect(copy.title.trim(), isNotEmpty, reason: 'id=$id title');
        expect(copy.summary.trim(), isNotEmpty, reason: 'id=$id summary');
        expect(copy.ctaLabel.trim(), isNotEmpty, reason: 'id=$id ctaLabel');
        expect(copy.steps.length, equals(4), reason: 'id=$id steps');
      }
    });

    test(
        'filteredGuides matches case-insensitively by category, title, summary, and step text',
        () {
      // Empty query returns all 8 guides.
      expect(hubController.filteredGuides(strings).length, equals(8));

      // Category match (case-insensitive).
      hubController.setSearchQuery('DAILY HABIT');
      final byCategory = hubController.filteredGuides(strings);
      expect(
        byCategory.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.lockScreenWords]),
      );

      // Title match (case-insensitive).
      hubController.setSearchQuery('watch plans & history');
      final byTitle = hubController.filteredGuides(strings);
      expect(
        byTitle.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.watchPlansQueue]),
      );

      // Summary match (case-insensitive).
      hubController.setSearchQuery('OPTIONALLY FOR AIRPLANE MODE');
      final bySummary = hubController.filteredGuides(strings);
      expect(
        bySummary.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.offlineDownloads]),
      );

      // Step text match (case-insensitive).
      hubController.setSearchQuery('FONT FAMILY, TEXT SIZE');
      final byStep = hubController.filteredGuides(strings);
      expect(
        byStep.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.bookReaderSync]),
      );

      // New Audio Sermons guide match.
      hubController.setSearchQuery('MINI-PLAYER');
      final byAudio = hubController.filteredGuides(strings);
      expect(
        byAudio.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.audioSermons]),
      );

      // New Videos, Shorts & Search guide match.
      hubController.setSearchQuery('AI SEARCH');
      final byVideos = hubController.filteredGuides(strings);
      expect(
        byVideos.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.videosShortsSearch]),
      );

      // New Themes & Sync guide match.
      hubController.setSearchQuery('DEFAULT START PAGE');
      final byThemes = hubController.filteredGuides(strings);
      expect(
        byThemes.map((g) => g.id).toList(),
        equals(<HelpGuideId>[HelpGuideId.themesAndSync]),
      );

      // Unmatched query returns empty list.
      hubController.setSearchQuery('zzzz-no-such-feature-xyz');
      expect(hubController.filteredGuides(strings), isEmpty);
    });
  });

  group('HelpStringsResolver & 6-Language Completeness', () {
    test('resolution precedence: override > non-English device locale > preferred content language > en fallback',
        () {
      // 1. Explicit override wins over everything (including explicit 'en').
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: 'kn',
          deviceLocale: const Locale('hi', 'IN'),
          preferredContentLanguages: const <String>['ta'],
        ),
        equals('kn'),
      );
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: 'en',
          deviceLocale: const Locale('ta', 'IN'),
          preferredContentLanguages: const <String>['te'],
        ),
        equals('en'),
      );

      // 2. Non-English supported device locale wins over preferred content languages.
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: null,
          deviceLocale: const Locale('ml', 'IN'),
          preferredContentLanguages: const <String>['hi', 'ta'],
        ),
        equals('ml'),
      );

      // 3. When device locale is English (or unsupported), first non-English
      // preferred content language wins.
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: null,
          deviceLocale: const Locale('en', 'US'),
          preferredContentLanguages: const <String>['en', 'te', 'hi'],
        ),
        equals('te'),
      );
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: 'fr', // unsupported override ignored
          deviceLocale: const Locale('de', 'DE'), // unsupported locale ignored
          preferredContentLanguages: const <String>['ta'],
        ),
        equals('ta'),
      );

      // 4. Fallback to 'en' when none match.
      expect(
        HelpStringsResolver.resolveLanguageCode(
          overrideLangCode: null,
          deviceLocale: const Locale('en', 'IN'),
          preferredContentLanguages: const <String>['en'],
        ),
        equals('en'),
      );
      expect(
        HelpStringsResolver.resolveLanguageCode(),
        equals('en'),
      );
    });

    test('all 6 languages provide complete, non-empty HelpStrings bundles', () {
      const expectedCodes = <String>['en', 'hi', 'ta', 'te', 'kn', 'ml'];

      expect(
        kHelpSupportedLanguages.map((o) => o.code).toList(),
        equals(expectedCodes),
      );

      for (final code in expectedCodes) {
        final strings = HelpStringsResolver.forCode(code);

        expect(strings.languageCode, equals(code), reason: 'code=$code');

        final scalarFields = <String, String>{
          'helpTitle': strings.helpTitle,
          'helpSubtitle': strings.helpSubtitle,
          'searchPlaceholder': strings.searchPlaceholder,
          'noSearchResults': strings.noSearchResults,
          'toursHeading': strings.toursHeading,
          'guidesHeading': strings.guidesHeading,
          'overviewTourName': strings.overviewTourName,
          'overviewTourMeta': strings.overviewTourMeta,
          'bibleTourName': strings.bibleTourName,
          'bibleTourMeta': strings.bibleTourMeta,
          'stillNeedHelpTitle': strings.stillNeedHelpTitle,
          'stillNeedHelpSubtitle': strings.stillNeedHelpSubtitle,
          'feedbackButtonLabel': strings.feedbackButtonLabel,
          'skipLabel': strings.skipLabel,
          'backLabel': strings.backLabel,
          'nextLabel': strings.nextLabel,
          'doneLabel': strings.doneLabel,
          'gotItLabel': strings.gotItLabel,
          'bibleMoreMenuTourLabel': strings.bibleMoreMenuTourLabel,
          'replayTourTitle': strings.replayTourTitle,
          'replayTourSubtitle': strings.replayTourSubtitle,
          'resetDialogTitle': strings.resetDialogTitle,
          'resetDialogBody': strings.resetDialogBody,
          'cancelLabel': strings.cancelLabel,
          'resetDialogConfirmLabel': strings.resetDialogConfirmLabel,
          'tourCompletedSnackBar': strings.tourCompletedSnackBar,
        };

        for (final entry in scalarFields.entries) {
          expect(
            entry.value.trim(),
            isNotEmpty,
            reason: '[$code] ${entry.key} must be non-empty',
          );
        }

        expect(
          strings.appOverviewSteps.length,
          equals(4),
          reason: '[$code] appOverviewSteps must have 4 steps',
        );
        for (var i = 0; i < strings.appOverviewSteps.length; i++) {
          final step = strings.appOverviewSteps[i];
          expect(
            step.title.trim(),
            isNotEmpty,
            reason: '[$code] appOverviewSteps[$i].title',
          );
          expect(
            step.description.trim(),
            isNotEmpty,
            reason: '[$code] appOverviewSteps[$i].description',
          );
        }

        expect(
          strings.bibleStudySteps.length,
          equals(3),
          reason: '[$code] bibleStudySteps must have 3 steps',
        );
        for (var i = 0; i < strings.bibleStudySteps.length; i++) {
          final step = strings.bibleStudySteps[i];
          expect(
            step.title.trim(),
            isNotEmpty,
            reason: '[$code] bibleStudySteps[$i].title',
          );
          expect(
            step.description.trim(),
            isNotEmpty,
            reason: '[$code] bibleStudySteps[$i].description',
          );
        }

        // Contextual tips
        expect(
          strings.bibleTip.title.trim(),
          isNotEmpty,
          reason: '[$code] bibleTip.title',
        );
        expect(
          strings.bibleTip.body.trim(),
          isNotEmpty,
          reason: '[$code] bibleTip.body',
        );
        expect(
          strings.bibleTip.ctaLabel?.trim(),
          isNotEmpty,
          reason: '[$code] bibleTip.ctaLabel must be non-empty',
        );

        expect(
          strings.bookReaderTip.title.trim(),
          isNotEmpty,
          reason: '[$code] bookReaderTip.title',
        );
        expect(
          strings.bookReaderTip.body.trim(),
          isNotEmpty,
          reason: '[$code] bookReaderTip.body',
        );
        expect(
          strings.bookReaderTip.ctaLabel,
          isNull,
          reason: '[$code] bookReaderTip.ctaLabel must be null',
        );

        expect(
          strings.downloadsTip.title.trim(),
          isNotEmpty,
          reason: '[$code] downloadsTip.title',
        );
        expect(
          strings.downloadsTip.body.trim(),
          isNotEmpty,
          reason: '[$code] downloadsTip.body',
        );
        expect(
          strings.downloadsTip.ctaLabel,
          isNull,
          reason: '[$code] downloadsTip.ctaLabel must be null',
        );

        // Feature guides (all 8)
        final guides = <String, GuideCopy>{
          'bibleStudyGuide': strings.bibleStudyGuide,
          'audioSermonsGuide': strings.audioSermonsGuide,
          'videosShortsSearchGuide': strings.videosShortsSearchGuide,
          'bookReaderSyncGuide': strings.bookReaderSyncGuide,
          'lockScreenWordsGuide': strings.lockScreenWordsGuide,
          'watchPlansQueueGuide': strings.watchPlansQueueGuide,
          'offlineDownloadsGuide': strings.offlineDownloadsGuide,
          'themesAndSyncGuide': strings.themesAndSyncGuide,
        };
        expect(guides.length, equals(8));

        for (final entry in guides.entries) {
          final guide = entry.value;
          final name = entry.key;
          expect(
            guide.category.trim(),
            isNotEmpty,
            reason: '[$code] $name.category',
          );
          expect(
            guide.title.trim(),
            isNotEmpty,
            reason: '[$code] $name.title',
          );
          expect(
            guide.summary.trim(),
            isNotEmpty,
            reason: '[$code] $name.summary',
          );
          expect(
            guide.ctaLabel.trim(),
            isNotEmpty,
            reason: '[$code] $name.ctaLabel',
          );
          expect(
            guide.steps.length,
            equals(4),
            reason: '[$code] $name.steps must have 4 steps',
          );
          for (var i = 0; i < guide.steps.length; i++) {
            expect(
              guide.steps[i].trim(),
              isNotEmpty,
              reason: '[$code] $name.steps[$i]',
            );
          }
        }
      }
    });
  });
}
