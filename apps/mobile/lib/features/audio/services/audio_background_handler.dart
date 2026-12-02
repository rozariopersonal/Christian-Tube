import 'dart:async';
import 'package:audio_service/audio_service.dart';
import 'package:flutter/foundation.dart';
import '../controllers/audio_player_controller.dart';
import '../models/playback_state.dart';
import 'audio_playback_service.dart';

/// Custom `audio_service` [BaseAudioHandler] that mirrors [AudioPlayerController]
/// state to the OS media session / lock screen and routes all transport actions
/// back through the single-authority controller.
///
/// Strictly omits `artist` / speaker metadata in every emitted [MediaItem] by
/// delegating construction to [AudioPlaybackService.buildMediaItem].
class AudioBackgroundHandler extends BaseAudioHandler
    with QueueHandler, SeekHandler {
  static AudioBackgroundHandler? _instance;
  static AudioBackgroundHandler? get instance => _instance;

  final AudioPlayerController _controller;
  String? _lastMediaItemSignature;
  String? _lastQueueSignature;
  bool _disposed = false;

  AudioBackgroundHandler({AudioPlayerController? controller})
      : _controller = controller ?? AudioPlayerController.instance {
    _controller.addListener(_syncFromController);
    _syncFromController();
  }

  /// Initializes the platform `audio_service` background handler once on
  /// supported native platforms. Safe to call repeatedly; returns `null` on web.
  static Future<AudioBackgroundHandler?> init({
    AudioPlayerController? controller,
    String notificationChannelId = 'com.christiantube.mobile.channel.audio',
    String notificationChannelName = 'Audio Playback',
  }) async {
    if (kIsWeb) return null;
    if (_instance != null) return _instance;
    try {
      final handler = await AudioService.init<AudioBackgroundHandler>(
        builder: () => AudioBackgroundHandler(controller: controller),
        config: AudioServiceConfig(
          androidNotificationChannelId: notificationChannelId,
          androidNotificationChannelName: notificationChannelName,
          androidNotificationOngoing: true,
          androidStopForegroundOnPause: true,
        ),
      );
      _instance = handler;
      return handler;
    } catch (e) {
      debugPrint('AudioBackgroundHandler.init skipped: $e');
      return null;
    }
  }

  void _syncFromController() {
    if (_disposed) return;
    final state = _controller.state;

    // 1. Sync current MediaItem (strictly zero `artist` field).
    final track = state.currentTrack;
    if (track == null) {
      if (_lastMediaItemSignature != null) {
        _lastMediaItemSignature = null;
        mediaItem.add(null);
      }
    } else {
      final effectiveDuration = state.duration > Duration.zero
          ? state.duration
          : (track.durationSeconds > 0
              ? Duration(seconds: track.durationSeconds)
              : null);
      final sig =
          '${track.id}|${track.title}|${track.seriesTitle}|${effectiveDuration?.inMilliseconds ?? -1}';
      if (sig != _lastMediaItemSignature) {
        _lastMediaItemSignature = sig;
        final built = AudioPlaybackService.buildMediaItem(track);
        mediaItem.add(
          effectiveDuration != null
              ? built.copyWith(duration: effectiveDuration)
              : built,
        );
      }
    }

    // 2. Sync frozen queue (strictly zero `artist` field).
    final queueSig = state.queueEntryIds.isNotEmpty
        ? state.queueEntryIds.join(',')
        : state.queue.map((t) => t.id).join(',');
    if (queueSig != _lastQueueSignature) {
      _lastQueueSignature = queueSig;
      queue.add(
        state.queue
            .map(AudioPlaybackService.buildMediaItem)
            .toList(growable: false),
      );
    }

    // 3. Sync PlaybackState.
    playbackState.add(_buildPlaybackState(state));
  }

  PlaybackState _buildPlaybackState(AudioPlayerState state) {
    final controls = <MediaControl>[
      MediaControl.skipToPrevious,
      MediaControl.rewind,
      state.isPlaying ? MediaControl.pause : MediaControl.play,
      MediaControl.fastForward,
      MediaControl.skipToNext,
    ];

    return PlaybackState(
      controls: controls,
      systemActions: const {
        MediaAction.seek,
        MediaAction.seekForward,
        MediaAction.seekBackward,
        MediaAction.setSpeed,
        MediaAction.setRepeatMode,
        MediaAction.setShuffleMode,
        MediaAction.skipToNext,
        MediaAction.skipToPrevious,
        MediaAction.stop,
      },
      androidCompactActionIndices: const [0, 2, 4],
      processingState: _mapProcessingState(state.status),
      playing: state.isPlaying,
      updatePosition: state.position,
      bufferedPosition: state.bufferedPosition,
      speed: state.speed,
      queueIndex: (state.queueIndex >= 0 && state.queueIndex < state.queue.length)
          ? state.queueIndex
          : null,
      repeatMode: _mapRepeatModeToService(state.repeatMode),
      shuffleMode: state.shuffleEnabled
          ? AudioServiceShuffleMode.all
          : AudioServiceShuffleMode.none,
    );
  }

  static AudioProcessingState _mapProcessingState(AudioPlaybackStatus status) {
    switch (status) {
      case AudioPlaybackStatus.idle:
        return AudioProcessingState.idle;
      case AudioPlaybackStatus.loading:
        return AudioProcessingState.loading;
      case AudioPlaybackStatus.playing:
      case AudioPlaybackStatus.paused:
        return AudioProcessingState.ready;
      case AudioPlaybackStatus.completed:
        return AudioProcessingState.completed;
      case AudioPlaybackStatus.error:
        return AudioProcessingState.error;
    }
  }

  static AudioServiceRepeatMode _mapRepeatModeToService(AudioRepeatMode mode) {
    switch (mode) {
      case AudioRepeatMode.off:
        return AudioServiceRepeatMode.none;
      case AudioRepeatMode.all:
        return AudioServiceRepeatMode.all;
      case AudioRepeatMode.one:
        return AudioServiceRepeatMode.one;
    }
  }

  static AudioRepeatMode _mapRepeatModeFromService(
    AudioServiceRepeatMode mode,
  ) {
    switch (mode) {
      case AudioServiceRepeatMode.none:
        return AudioRepeatMode.off;
      case AudioServiceRepeatMode.one:
        return AudioRepeatMode.one;
      case AudioServiceRepeatMode.all:
      case AudioServiceRepeatMode.group:
        return AudioRepeatMode.all;
    }
  }

  // ---------------------------------------------------------------------------
  // Transport Overrides — all routed through AudioPlayerController
  // ---------------------------------------------------------------------------

  @override
  Future<void> play() => _controller.play();

  @override
  Future<void> pause() => _controller.pause(fromLockScreen: true);

  @override
  Future<void> stop() => _controller.stopAndDismiss();

  @override
  Future<void> seek(Duration position) => _controller.seek(position);

  @override
  Future<void> skipToNext() => _controller.skipNext(fromLockScreen: true);

  @override
  Future<void> skipToPrevious() =>
      _controller.skipPrevious(fromLockScreen: true);

  @override
  Future<void> fastForward() => _controller.seekRelative(30);

  @override
  Future<void> rewind() => _controller.seekRelative(-10);

  @override
  Future<void> setSpeed(double speed) => _controller.setPlaybackSpeed(speed);

  @override
  Future<void> setRepeatMode(AudioServiceRepeatMode repeatMode) async {
    _controller.setRepeatMode(_mapRepeatModeFromService(repeatMode));
  }

  @override
  Future<void> setShuffleMode(AudioServiceShuffleMode shuffleMode) async {
    _controller.setShuffleEnabled(
      shuffleMode != AudioServiceShuffleMode.none,
    );
  }

  @override
  Future<void> skipToQueueItem(int index) async {
    final currentQueue = _controller.state.queue;
    if (index < 0 || index >= currentQueue.length) return;
    await _controller.playTrack(
      currentQueue[index],
      queue: currentQueue,
      fromLockScreen: true,
    );
  }

  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    _controller.removeListener(_syncFromController);
    if (identical(_instance, this)) {
      _instance = null;
    }
  }
}
