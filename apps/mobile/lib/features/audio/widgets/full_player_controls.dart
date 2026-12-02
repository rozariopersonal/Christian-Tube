import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/playback_state.dart';

/// Main playback transport row: previous, rewind 10s, play/pause, forward 30s,
/// next. All buttons provide >= 48dp touch targets.
class FullPlayerControls extends StatelessWidget {
  final AudioPlayerState state;
  final bool hasPrevious;
  final bool hasNext;
  final AudioPlayerController? controller;

  const FullPlayerControls({
    super.key,
    required this.state,
    required this.hasPrevious,
    required this.hasNext,
    this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final ctrl = controller ?? AudioPlayerController.instance;

    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
      children: [
        IconButton(
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          icon: const Icon(Icons.skip_previous_rounded, size: 30),
          color: hasPrevious
              ? tokens.onSurface
              : tokens.onSurfaceDisabled.withValues(alpha: 0.4),
          tooltip: 'Previous Track',
          onPressed: hasPrevious ? () => ctrl.skipPrevious() : null,
        ),
        IconButton(
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          icon: const Icon(Icons.replay_10_rounded, size: 28),
          color: tokens.onSurface,
          tooltip: 'Rewind 10s',
          onPressed: () => ctrl.seekRelative(-10),
        ),
        if (state.isLoading)
          SizedBox(
            width: 64,
            height: 64,
            child: Center(
              child: SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(
                  strokeWidth: 3,
                  color: theme.colorScheme.primary,
                ),
              ),
            ),
          )
        else
          Semantics(
            button: true,
            label: state.isPlaying ? 'Pause' : 'Play',
            child: InkWell(
              borderRadius: BorderRadius.circular(32),
              onTap: () => ctrl.togglePlayPause(),
              child: Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  state.isPlaying
                      ? Icons.pause_rounded
                      : Icons.play_arrow_rounded,
                  size: 36,
                  color: theme.colorScheme.onPrimary,
                ),
              ),
            ),
          ),
        IconButton(
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          icon: const Icon(Icons.forward_30_rounded, size: 28),
          color: tokens.onSurface,
          tooltip: 'Forward 30s',
          onPressed: () => ctrl.seekRelative(30),
        ),
        IconButton(
          padding: EdgeInsets.zero,
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          icon: const Icon(Icons.skip_next_rounded, size: 30),
          color: hasNext
              ? tokens.onSurface
              : tokens.onSurfaceDisabled.withValues(alpha: 0.4),
          tooltip: 'Next Track',
          onPressed: hasNext ? () => ctrl.skipNext() : null,
        ),
      ],
    );
  }
}
