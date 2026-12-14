import 'package:flutter/foundation.dart';

import '../../../core/analytics/analytics_service.dart';
import '../l10n/help_strings.dart';
import '../models/help_guide_models.dart';

/// Immutable UI state for the Help & Quick Guides Hub screen.
@immutable
class HelpHubState {
  static const Object _unset = Object();

  final String searchQuery;
  final HelpGuideId? expandedGuideId;

  const HelpHubState({
    this.searchQuery = '',
    this.expandedGuideId = HelpGuideId.bibleStudy,
  });

  HelpHubState copyWith({
    String? searchQuery,
    Object? expandedGuideId = _unset,
  }) {
    return HelpHubState(
      searchQuery: searchQuery ?? this.searchQuery,
      expandedGuideId: identical(expandedGuideId, _unset)
          ? this.expandedGuideId
          : expandedGuideId as HelpGuideId?,
    );
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is HelpHubState &&
        other.searchQuery == searchQuery &&
        other.expandedGuideId == expandedGuideId;
  }

  @override
  int get hashCode => Object.hash(searchQuery, expandedGuideId);
}

/// Manages search filtering, accordion expansion, and guide analytics for the
/// Help & Quick Guides Hub.
class HelpHubController extends ChangeNotifier {
  final AnalyticsService _analytics;

  HelpHubState _state = const HelpHubState();

  HelpHubController({AnalyticsService? analytics})
      : _analytics = analytics ?? AnalyticsService.instance;

  HelpHubState get state => _state;

  /// Updates the live search query used to filter feature guides.
  void setSearchQuery(String query) {
    if (_state.searchQuery == query) return;
    _state = _state.copyWith(searchQuery: query);
    notifyListeners();
  }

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

  /// Returns the subset of [kHelpGuideSpecs] matching the current search query
  /// across localized category, title, summary, and step copy.
  List<HelpGuideSpec> filteredGuides(HelpStrings strings) {
    final query = _state.searchQuery.trim().toLowerCase();
    if (query.isEmpty) return kHelpGuideSpecs;

    return kHelpGuideSpecs.where((spec) {
      final copy = copyForGuide(strings, spec.id);
      if (copy.category.toLowerCase().contains(query)) return true;
      if (copy.title.toLowerCase().contains(query)) return true;
      if (copy.summary.toLowerCase().contains(query)) return true;
      for (final step in copy.steps) {
        if (step.toLowerCase().contains(query)) return true;
      }
      return false;
    }).toList(growable: false);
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
      case HelpGuideId.watchPlansQueue:
        return strings.watchPlansQueueGuide;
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
