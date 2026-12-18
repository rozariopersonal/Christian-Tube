import 'package:flutter/foundation.dart';

import '../../../core/analytics/analytics_service.dart';
import '../l10n/help_strings.dart';
import '../models/help_guide_models.dart';

/// Immutable UI state for the Help & Quick Guides Hub screen.
@immutable
class HelpHubState {
  static const Object _unset = Object();

  final HelpGuideId? expandedGuideId;

  const HelpHubState({this.expandedGuideId = HelpGuideId.bibleStudy});

  HelpHubState copyWith({Object? expandedGuideId = _unset}) {
    return HelpHubState(
      expandedGuideId: identical(expandedGuideId, _unset)
          ? this.expandedGuideId
          : expandedGuideId as HelpGuideId?,
    );
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is HelpHubState && other.expandedGuideId == expandedGuideId;
  }

  @override
  int get hashCode => expandedGuideId.hashCode;
}

/// Manages accordion expansion, and guide analytics for the
/// Help & Quick Guides Hub.
class HelpHubController extends ChangeNotifier {
  final AnalyticsService _analytics;

  HelpHubState _state = const HelpHubState();

  HelpHubController({AnalyticsService? analytics})
      : _analytics = analytics ?? AnalyticsService.instance;

  HelpHubState get state => _state;

  /// Expands [id] if collapsed, or collapses it if currently expanded.
  void toggleGuide(HelpGuideId id) {
    final isOpening = _state.expandedGuideId != id;
    _state = _state.copyWith(expandedGuideId: isOpening ? id : null);
    notifyListeners();
    if (isOpening) {
      _analytics.trackFeatureAction(
        'help',
        'guide_expanded',
        metadata: <String, dynamic>{'guide_id': id.name},
      );
    }
  }

  /// Resolves the localized [GuideCopy] from [strings] for [id].
  GuideCopy copyForGuide(HelpStrings strings, HelpGuideId id) {
    switch (id) {
      case HelpGuideId.bibleStudy:
        return strings.bibleStudyGuide;
      case HelpGuideId.audioSermons:
        return strings.audioSermonsGuide;
      case HelpGuideId.videosShortsSearch:
        return strings.videosShortsSearchGuide;
      case HelpGuideId.bookReaderSync:
        return strings.bookReaderSyncGuide;
      case HelpGuideId.lockScreenWords:
        return strings.lockScreenWordsGuide;
      case HelpGuideId.offlineDownloads:
        return strings.offlineDownloadsGuide;
      case HelpGuideId.themesAndSync:
        return strings.themesAndSyncGuide;
    }
  }

  /// Tracks when a user taps a guide's deep-link call-to-action button.
  void trackGuideTryIt(HelpGuideId id) {
    _analytics.trackFeatureAction(
      'help',
      'guide_try_it',
      metadata: <String, dynamic>{'guide_id': id.name},
    );
  }
}
