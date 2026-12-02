import 'package:flutter/foundation.dart';
import 'audio_track.dart';

enum AudioPlaybackStatus {
  idle,
  loading,
  playing,
  paused,
  completed,
  error,
}

/// Queue repeat behavior for audio playback.
enum AudioRepeatMode {
  off,
  all,
  one,
}

/// Tracks an active Screen-Off Video <-> Audio handoff session.
@immutable
class VideoAudioHandoffState {
  final String videoId;
  final String trackId;
  final int? alignmentOffsetSeconds;
  final bool wasPlayingOnPause;
  final bool pausedOnLockScreen;
  final bool trackChangedDuringBackground;
  final bool invalidatedBySleepTimer;

  const VideoAudioHandoffState({
    required this.videoId,
    required this.trackId,
    this.alignmentOffsetSeconds,
    this.wasPlayingOnPause = true,
    this.pausedOnLockScreen = false,
    this.trackChangedDuringBackground = false,
    this.invalidatedBySleepTimer = false,
  });

  VideoAudioHandoffState copyWith({
    String? videoId,
    String? trackId,
    int? alignmentOffsetSeconds,
    bool? wasPlayingOnPause,
    bool? pausedOnLockScreen,
    bool? trackChangedDuringBackground,
    bool? invalidatedBySleepTimer,
  }) {
    return VideoAudioHandoffState(
      videoId: videoId ?? this.videoId,
      trackId: trackId ?? this.trackId,
      alignmentOffsetSeconds:
          alignmentOffsetSeconds ?? this.alignmentOffsetSeconds,
      wasPlayingOnPause: wasPlayingOnPause ?? this.wasPlayingOnPause,
      pausedOnLockScreen: pausedOnLockScreen ?? this.pausedOnLockScreen,
      trackChangedDuringBackground:
          trackChangedDuringBackground ?? this.trackChangedDuringBackground,
      invalidatedBySleepTimer:
          invalidatedBySleepTimer ?? this.invalidatedBySleepTimer,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is VideoAudioHandoffState &&
          runtimeType == other.runtimeType &&
          videoId == other.videoId &&
          trackId == other.trackId &&
          alignmentOffsetSeconds == other.alignmentOffsetSeconds &&
          wasPlayingOnPause == other.wasPlayingOnPause &&
          pausedOnLockScreen == other.pausedOnLockScreen &&
          trackChangedDuringBackground == other.trackChangedDuringBackground &&
          invalidatedBySleepTimer == other.invalidatedBySleepTimer;

  @override
  int get hashCode => Object.hash(
        videoId,
        trackId,
        alignmentOffsetSeconds,
        wasPlayingOnPause,
        pausedOnLockScreen,
        trackChangedDuringBackground,
        invalidatedBySleepTimer,
      );
}

/// Single immutable snapshot of audio player behavioral state.
///
/// Follows the repository standard: views read this state directly and
/// deterministically without reaching into engine internals.
@immutable
class AudioPlayerState {
  final AudioPlaybackStatus status;
  final AudioTrack? currentTrack;
  final List<AudioTrack> queue;
  final List<String> queueEntryIds;
  final int queueIndex;

  // Timings
  final Duration position;
  final Duration duration;
  final Duration bufferedPosition;

  // Playback options
  final double speed;
  final AudioRepeatMode repeatMode;
  final bool shuffleEnabled;
  final bool isMiniPlayerVisible;
  final bool isSessionDismissed;
  final int? sleepTimerRemainingSeconds;
  final DateTime? sleepTimerDeadlineUtc;
  final String? sleepTimerBoundQueueEntryId;
  final bool stopAtEndOfTrack;
  final String? errorMessage;

  // Handoff & completion
  final VideoAudioHandoffState? videoHandoffState;
  final Set<String> playedTrackIds;

  const AudioPlayerState({
    this.status = AudioPlaybackStatus.idle,
    this.currentTrack,
    this.queue = const [],
    this.queueEntryIds = const [],
    this.queueIndex = -1,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.bufferedPosition = Duration.zero,
    this.speed = 1.0,
    this.repeatMode = AudioRepeatMode.off,
    this.shuffleEnabled = false,
    this.isMiniPlayerVisible = false,
    this.isSessionDismissed = false,
    this.sleepTimerRemainingSeconds,
    this.sleepTimerDeadlineUtc,
    this.sleepTimerBoundQueueEntryId,
    this.stopAtEndOfTrack = false,
    this.errorMessage,
    this.videoHandoffState,
    this.playedTrackIds = const {},
  });

  bool get isPlaying => status == AudioPlaybackStatus.playing;
  bool get isLoading => status == AudioPlaybackStatus.loading;
  bool get hasTrack => currentTrack != null;

  String? get currentQueueEntryId {
    if (queueIndex < 0 || queueIndex >= queueEntryIds.length) return null;
    return queueEntryIds[queueIndex];
  }

  bool get hasNext {
    if (queue.isEmpty) return false;
    if (repeatMode == AudioRepeatMode.all) return queue.length > 1;
    return queueIndex >= 0 && queueIndex < queue.length - 1;
  }

  bool get hasPrevious {
    if (queue.isEmpty) return false;
    if (repeatMode == AudioRepeatMode.all) return queue.length > 1;
    return queueIndex > 0;
  }

  bool isTrackPlayed(String trackId) =>
      trackId.isNotEmpty && playedTrackIds.contains(trackId);

  double get progress {
    if (duration.inMilliseconds <= 0) return 0.0;
    final ratio = position.inMilliseconds / duration.inMilliseconds;
    return ratio.clamp(0.0, 1.0);
  }

  AudioPlayerState copyWith({
    AudioPlaybackStatus? status,
    AudioTrack? currentTrack,
    bool clearCurrentTrack = false,
    List<AudioTrack>? queue,
    List<String>? queueEntryIds,
    int? queueIndex,
    Duration? position,
    Duration? duration,
    Duration? bufferedPosition,
    double? speed,
    AudioRepeatMode? repeatMode,
    bool? shuffleEnabled,
    bool? isMiniPlayerVisible,
    bool? isSessionDismissed,
    int? sleepTimerRemainingSeconds,
    DateTime? sleepTimerDeadlineUtc,
    String? sleepTimerBoundQueueEntryId,
    bool clearSleepTimer = false,
    bool? stopAtEndOfTrack,
    String? errorMessage,
    bool clearError = false,
    VideoAudioHandoffState? videoHandoffState,
    bool clearVideoHandoffState = false,
    Set<String>? playedTrackIds,
  }) {
    return AudioPlayerState(
      status: status ?? this.status,
      currentTrack:
          clearCurrentTrack ? null : (currentTrack ?? this.currentTrack),
      queue: queue ?? this.queue,
      queueEntryIds: queueEntryIds ?? this.queueEntryIds,
      queueIndex: queueIndex ?? this.queueIndex,
      position: position ?? this.position,
      duration: duration ?? this.duration,
      bufferedPosition: bufferedPosition ?? this.bufferedPosition,
      speed: speed ?? this.speed,
      repeatMode: repeatMode ?? this.repeatMode,
      shuffleEnabled: shuffleEnabled ?? this.shuffleEnabled,
      isMiniPlayerVisible: isMiniPlayerVisible ?? this.isMiniPlayerVisible,
      isSessionDismissed: isSessionDismissed ?? this.isSessionDismissed,
      sleepTimerRemainingSeconds: clearSleepTimer
          ? null
          : (sleepTimerRemainingSeconds ?? this.sleepTimerRemainingSeconds),
      sleepTimerDeadlineUtc: clearSleepTimer
          ? null
          : (sleepTimerDeadlineUtc ?? this.sleepTimerDeadlineUtc),
      sleepTimerBoundQueueEntryId: clearSleepTimer
          ? null
          : (sleepTimerBoundQueueEntryId ?? this.sleepTimerBoundQueueEntryId),
      stopAtEndOfTrack: stopAtEndOfTrack ??
          (clearSleepTimer ? false : this.stopAtEndOfTrack),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      videoHandoffState: clearVideoHandoffState
          ? null
          : (videoHandoffState ?? this.videoHandoffState),
      playedTrackIds: playedTrackIds ?? this.playedTrackIds,
    );
  }
}
