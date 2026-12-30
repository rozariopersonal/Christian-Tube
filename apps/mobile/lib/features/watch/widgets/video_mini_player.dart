import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_tokens.dart';
import '../../audio/controllers/audio_player_controller.dart';
import '../controllers/video_mini_player_controller.dart';
import '../players/universal_video_player.dart';

/// Keeps playback aligned with navigation and application visibility.
class VideoMiniPlayerCoordinator extends StatefulWidget {
  final bool visible;
  final bool watchRoute;
  final Widget child;
  final VideoMiniPlayerController? controller;

  const VideoMiniPlayerCoordinator({
    super.key,
    required this.visible,
    required this.watchRoute,
    required this.child,
    this.controller,
  });

  @override
  State<VideoMiniPlayerCoordinator> createState() =>
      _VideoMiniPlayerCoordinatorState();
}

class _VideoMiniPlayerCoordinatorState extends State<VideoMiniPlayerCoordinator>
    with WidgetsBindingObserver {
  VideoMiniPlayerController get controller =>
      widget.controller ?? VideoMiniPlayerController.instance;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AudioPlayerController.instance.addListener(_onAudioChanged);
  }

  @override
  void didUpdateWidget(covariant VideoMiniPlayerCoordinator oldWidget) {
    super.didUpdateWidget(oldWidget);
    final session = controller.session;
    if (session == null) return;
    if (!oldWidget.watchRoute && widget.watchRoute) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && controller.session?.id == session.id) {
          controller.dismiss();
        }
      });
    } else if (oldWidget.visible && !widget.visible) {
      // A hidden YouTube frame must never continue playing.
      pausePlatformMainVideo();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) controller.updatePlayback(session.id, false);
      });
    }
  }

  void _onAudioChanged() {
    final session = controller.session;
    if (!widget.visible ||
        session == null ||
        !session.isPlaying ||
        !AudioPlayerController.instance.state.isPlaying) {
      return;
    }
    pausePlatformMainVideo();
    controller.updatePlayback(session.id, false);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final session = controller.session;
    if (state == AppLifecycleState.resumed ||
        session == null ||
        !session.isPlaying) {
      return;
    }
    if (widget.visible) pausePlatformMainVideo();
    controller.updatePlayback(session.id, false);
  }

  @override
  void dispose() {
    AudioPlayerController.instance.removeListener(_onAudioChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

typedef VideoMiniPlayerBuilder = Widget Function(
  VideoMiniPlayerSession session,
  ValueChanged<Duration> onPositionChanged,
  ValueChanged<bool> onPlaybackStateChanged,
  VoidCallback onEnded,
);

/// A dock outside the page navigator keeps the visible player alive on tab changes.
class VideoMiniPlayerDock extends StatelessWidget {
  final VideoMiniPlayerController? controllerOverride;
  final VideoMiniPlayerBuilder? playerBuilder;

  const VideoMiniPlayerDock({
    super.key,
    this.controllerOverride,
    this.playerBuilder,
  });

  VideoMiniPlayerController get controller =>
      controllerOverride ?? VideoMiniPlayerController.instance;

  Future<void> _toggle(
      BuildContext context, VideoMiniPlayerSession session) async {
    if (session.isPlaying) {
      pausePlatformMainVideo();
      controller.updatePlayback(session.id, false);
    } else {
      await AudioPlayerController.instance.pause();
      if (!context.mounted || controller.session?.id != session.id) return;
      resumePlatformMainVideo();
      controller.updatePlayback(session.id, true);
    }
  }

  Widget _buildPlayer(VideoMiniPlayerSession session) {
    void onPosition(Duration position) =>
        controller.updatePosition(session.id, position);
    void onPlayback(bool playing) {
      if (controller.session?.id != session.id) return;
      if (playing) unawaited(AudioPlayerController.instance.pause());
      controller.updatePlayback(session.id, playing);
    }

    void onEnded() {
      controller.complete(session.id);
    }

    final build = playerBuilder;
    if (build != null) return build(session, onPosition, onPlayback, onEnded);
    return buildPlatformVideoPlayer(
      videoId: session.videoId,
      startSeconds: session.position,
      autoPlay: session.isPlaying,
      onPositionChanged: onPosition,
      onPlaybackStateChanged: onPlayback,
      onEnded: onEnded,
      builder: (context, player) => player,
    );
  }

  void _expand(BuildContext context, VideoMiniPlayerSession session) {
    pausePlatformMainVideo();
    final saved = controller.take();
    if (saved == null) return;
    context.push('/watch/${saved.videoId}', extra: {
      if (saved.video != null) 'video': saved.video,
      if (saved.playlist != null) 'playlist': saved.playlist,
      if (saved.playlistTitle != null) 'playlistTitle': saved.playlistTitle,
      'initialIndex': saved.playlistIndex,
      'start': saved.position,
      'autoPlay': saved.isPlaying,
    });
  }

  void _close() {
    pausePlatformMainVideo();
    controller.dismiss();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final session = controller.session;
        if (session == null) return const SizedBox.shrink();
        final tokens = context.tokens;
        return LayoutBuilder(
          builder: (context, constraints) {
            final maxCap = constraints.maxWidth >= 600 ? 320.0 : 260.0;
            final width = math.min(maxCap, constraints.maxWidth - 24);
            if (width < 200) return const SizedBox.shrink();
            final height = width * 9 / 16;
            return Align(
              alignment: Alignment.centerRight,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                child: Material(
                  color: tokens.surfaceElevated,
                  elevation: 3,
                  clipBehavior: Clip.antiAlias,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                    side: BorderSide(color: tokens.surfaceBorder),
                  ),
                  child: SizedBox(
                    width: width,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          height: height,
                          child: KeyedSubtree(
                            key: ValueKey('mini-video-${session.id}'),
                            child: _buildPlayer(session),
                          ),
                        ),
                        Row(
                          children: [
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                session.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.titleSmall,
                              ),
                            ),
                            IconButton(
                              tooltip: session.isPlaying
                                  ? 'Pause video'
                                  : 'Play video',
                              onPressed: () =>
                                  unawaited(_toggle(context, session)),
                              icon: Icon(session.isPlaying
                                  ? Icons.pause
                                  : Icons.play_arrow),
                            ),
                            IconButton(
                              tooltip: 'Expand video',
                              onPressed: () => _expand(context, session),
                              icon: const Icon(Icons.open_in_full),
                            ),
                            IconButton(
                              tooltip: 'Close mini-player',
                              onPressed: _close,
                              icon: const Icon(Icons.close),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}
