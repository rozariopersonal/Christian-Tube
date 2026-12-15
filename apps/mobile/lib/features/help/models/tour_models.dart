import 'package:flutter/foundation.dart';

/// Identifiers for guided feature tours.
enum TourId {
  appOverview,
  bibleStudy;

  String get storageKey {
    switch (this) {
      case TourId.appOverview:
        return 'app_overview';
      case TourId.bibleStudy:
        return 'bible_study';
    }
  }

  String get targetRoute {
    switch (this) {
      case TourId.appOverview:
        return '/feed';
      case TourId.bibleStudy:
        return '/bible';
    }
  }
}

/// Logical UI targets highlighted during a guided tour.
enum TourTargetId {
  navShell,
  globalSearch,
  profileSync,
  helpButton,
  bibleVersionPicker,
  bibleVerseArea,
  bibleAppearance,
}

/// Identifiers for dismissible one-time contextual tips.
enum ContextualTipId {
  bibleReader,
  bookReader,
  downloads;

  String get storageKey {
    switch (this) {
      case ContextualTipId.bibleReader:
        return 'bible_reader';
      case ContextualTipId.bookReader:
        return 'book_reader';
      case ContextualTipId.downloads:
        return 'downloads';
    }
  }
}

/// Immutable specification for a single step within a guided tour.
@immutable
class TourStepSpec {
  final TourTargetId targetId;
  final int stepIndex;

  const TourStepSpec({
    required this.targetId,
    required this.stepIndex,
  });

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is TourStepSpec &&
        other.targetId == targetId &&
        other.stepIndex == stepIndex;
  }

  @override
  int get hashCode => Object.hash(targetId, stepIndex);
}

const List<TourStepSpec> kAppOverviewSteps = <TourStepSpec>[
  TourStepSpec(targetId: TourTargetId.navShell, stepIndex: 0),
  TourStepSpec(targetId: TourTargetId.globalSearch, stepIndex: 1),
  TourStepSpec(targetId: TourTargetId.profileSync, stepIndex: 2),
  TourStepSpec(targetId: TourTargetId.helpButton, stepIndex: 3),
];

const List<TourStepSpec> kBibleStudySteps = <TourStepSpec>[
  TourStepSpec(targetId: TourTargetId.bibleVersionPicker, stepIndex: 0),
  TourStepSpec(targetId: TourTargetId.bibleVerseArea, stepIndex: 1),
  TourStepSpec(targetId: TourTargetId.bibleAppearance, stepIndex: 2),
];

/// Returns the ordered step specifications for [id].
List<TourStepSpec> tourStepsFor(TourId id) {
  switch (id) {
    case TourId.appOverview:
      return kAppOverviewSteps;
    case TourId.bibleStudy:
      return kBibleStudySteps;
  }
}
