import '../services/moment_ranker.dart';

/// The ranked moment list a player was opened from, plus the active index.
class MomentPlaybackContext {
  final String query;
  final List<RankedMoment> moments;
  final int index;

  const MomentPlaybackContext({
    required this.query,
    required this.moments,
    required this.index,
  });

  MomentPlaybackContext withIndex(int i) => MomentPlaybackContext(
        query: query,
        moments: moments,
        index: i.clamp(0, moments.length - 1),
      );

  RankedMoment get current => moments[index];
  bool get hasNext => index < moments.length - 1;
  bool get hasPrevious => index > 0;

  /// Whether the active moment has a valid video id for navigation.
  bool get canSwitchWatch => current.moment.videoId.isNotEmpty;

  /// Route path for the currently active moment's video.
  String get currentWatchRoute => '/watch/${current.moment.videoId}';

  /// Navigation `extra` payload for switching to the active moment.
  Map<String, dynamic> routeExtra() => {
        'startAt': current.moment.startSeconds,
        'momentContext': this,
      };
}
