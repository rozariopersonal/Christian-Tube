import 'package:flutter/foundation.dart';

/// Identifiers for Help Hub feature guides.
enum HelpGuideId {
  bibleStudy,
  audioSermons,
  videosShortsSearch,
  bookReaderSync,
  lockScreenWords,
  watchPlansQueue,
  offlineDownloads,
  themesAndSync,
}

/// Immutable specification for a Help Hub guide card and its deep link.
@immutable
class HelpGuideSpec {
  final HelpGuideId id;
  final String deepLinkRoute;
  final bool usePush;

  const HelpGuideSpec({
    required this.id,
    required this.deepLinkRoute,
    this.usePush = false,
  });

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is HelpGuideSpec &&
        other.id == id &&
        other.deepLinkRoute == deepLinkRoute &&
        other.usePush == usePush;
  }

  @override
  int get hashCode => Object.hash(id, deepLinkRoute, usePush);
}

const List<HelpGuideSpec> kHelpGuideSpecs = <HelpGuideSpec>[
  HelpGuideSpec(
    id: HelpGuideId.bibleStudy,
    deepLinkRoute: '/bible',
    usePush: false,
  ),
  HelpGuideSpec(
    id: HelpGuideId.audioSermons,
    deepLinkRoute: '/audio',
    usePush: false,
  ),
  HelpGuideSpec(
    id: HelpGuideId.videosShortsSearch,
    deepLinkRoute: '/search',
    usePush: true,
  ),
  HelpGuideSpec(
    id: HelpGuideId.bookReaderSync,
    deepLinkRoute: '/library',
    usePush: false,
  ),
  HelpGuideSpec(
    id: HelpGuideId.lockScreenWords,
    deepLinkRoute: '/settings?tab=app',
    usePush: true,
  ),
  HelpGuideSpec(
    id: HelpGuideId.watchPlansQueue,
    deepLinkRoute: '/watch-plans',
    usePush: true,
  ),
  HelpGuideSpec(
    id: HelpGuideId.offlineDownloads,
    deepLinkRoute: '/downloads',
    usePush: true,
  ),
  HelpGuideSpec(
    id: HelpGuideId.themesAndSync,
    deepLinkRoute: '/settings',
    usePush: true,
  ),
];
