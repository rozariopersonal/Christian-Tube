import 'package:flutter/foundation.dart';

/// Represents a selectable language option in the Help Hub.
@immutable
class HelpLanguageOption {
  final String code;
  final String nativeLabel;

  const HelpLanguageOption(this.code, this.nativeLabel);
}

/// Supported languages for guided tours, contextual tips, and Help Hub guides.
const List<HelpLanguageOption> kHelpSupportedLanguages = [
  HelpLanguageOption('en', 'English'),
  HelpLanguageOption('hi', 'हिन्दी'),
  HelpLanguageOption('ta', 'தமிழ்'),
  HelpLanguageOption('te', 'తెలుగు'),
  HelpLanguageOption('kn', 'ಕನ್ನಡ'),
  HelpLanguageOption('ml', 'മലയാളം'),
];

/// Localized copy for a single step in an interactive guided tour.
@immutable
class TourStepCopy {
  final String title;
  final String description;

  const TourStepCopy({
    required this.title,
    required this.description,
  });
}

/// Localized copy for a contextual in-screen tip banner.
@immutable
class TipCopy {
  final String title;
  final String body;
  final String? ctaLabel;

  const TipCopy({
    required this.title,
    required this.body,
    this.ctaLabel,
  });
}

/// Localized copy for a Help Hub feature guide article.
@immutable
class GuideCopy {
  final String category;
  final String title;
  final String summary;
  final List<String> steps;
  final String ctaLabel;

  const GuideCopy({
    required this.category,
    required this.title,
    required this.summary,
    required this.steps,
    required this.ctaLabel,
  });
}

/// Abstract localization contract for the Help Hub, guided tours, and tips.
abstract class HelpStrings {
  const HelpStrings();

  String get languageCode;
  String get helpTitle;
  String get helpSubtitle;
  String get searchPlaceholder;
  String get noSearchResults;
  String get toursHeading;
  String get guidesHeading;
  String get overviewTourName;
  String get overviewTourMeta;
  String get bibleTourName;
  String get bibleTourMeta;
  String get stillNeedHelpTitle;
  String get stillNeedHelpSubtitle;
  String get feedbackButtonLabel;
  String get skipLabel;
  String get backLabel;
  String get nextLabel;
  String get doneLabel;
  String get gotItLabel;
  String get bibleMoreMenuTourLabel;
  String get replayTourTitle;
  String get replayTourSubtitle;
  String get resetDialogTitle;
  String get resetDialogBody;
  String get cancelLabel;
  String get resetDialogConfirmLabel;
  String get tourCompletedSnackBar;

  /// Must contain 4 steps for the App Overview guided tour.
  List<TourStepCopy> get appOverviewSteps;

  /// Must contain 3 steps for the Bible Study guided tour.
  List<TourStepCopy> get bibleStudySteps;

  TipCopy get bibleTip;
  TipCopy get bookReaderTip;
  TipCopy get downloadsTip;

  GuideCopy get bibleStudyGuide;
  GuideCopy get offlineDownloadsGuide;
  GuideCopy get lockScreenWordsGuide;
  GuideCopy get bookReaderSyncGuide;
  GuideCopy get watchPlansQueueGuide;
  GuideCopy get audioSermonsGuide;
  GuideCopy get videosShortsSearchGuide;
  GuideCopy get themesAndSyncGuide;
}
