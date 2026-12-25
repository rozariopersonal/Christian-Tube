import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../bible/controllers/bible_audio_controller.dart';
import '../../bible/services/bible_audio_service.dart';
import '../controllers/audio_player_controller.dart';
import '../models/playback_state.dart';

/// Secondary utility row (speed chip, sleep timer chip, queue chip), wrapped so
/// it never overflows at narrow widths.
class FullPlayerUtilityChips extends StatelessWidget {
  final AudioPlayerState state;
  final VoidCallback onSleepTimer;
  final VoidCallback onQueue;

  const FullPlayerUtilityChips({
    super.key,
    required this.state,
    required this.onSleepTimer,
    required this.onQueue,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<AppTokens>() ??
        (theme.brightness == Brightness.dark
            ? AppTokens.dark
            : AppTokens.light);

        // Sleep Timer Chip
        final hasSleepTimer =
            state.sleepTimerRemainingSeconds != null || state.stopAtEndOfTrack;
        final sleepTimerLabel = state.stopAtEndOfTrack
            ? 'End of track'
            : (state.sleepTimerRemainingSeconds != null
                ? '${(state.sleepTimerRemainingSeconds! / 60).ceil()}m'
                : 'Sleep Timer');

        final isBibleTrack =
            BibleAudioService.isBibleAudioTrack(state.currentTrack);
        final hasVideo = state.currentTrack?.youtubeVideoId != null &&
            state.currentTrack!.youtubeVideoId!.isNotEmpty;
        final accent = context.accent;

        return ListenableBuilder(
          listenable: BibleAudioController.instance,
          builder: (context, _) {
            final bibleAudioState = BibleAudioController.instance.state;
            final narrators = bibleAudioState.activeNarrators;
            final activeNarrator = bibleAudioState.activeNarrator ??
                (narrators.isNotEmpty ? narrators.first : null);
            final autoAdvance = bibleAudioState.autoAdvanceChapter;

            return Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 10,
                  runSpacing: 8,
                  children: [
                    if (isBibleTrack && activeNarrator != null)
                      InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: narrators.length > 1
                            ? () => _showNarratorPicker(
                                  context,
                                  narrators,
                                  activeNarrator,
                                )
                            : null,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: tokens.surfaceVariant,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.record_voice_over_outlined,
                                size: 15,
                                color: tokens.onSurfaceMuted,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                'Narrator: ${BibleAudioService.formatNarratorName(activeNarrator)}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  fontWeight: FontWeight.w600,
                                  color: tokens.onSurface,
                                ),
                              ),
                              if (narrators.length > 1) ...[
                                const SizedBox(width: 2),
                                Icon(
                                  Icons.arrow_drop_down,
                                  size: 16,
                                  color: tokens.onSurfaceMuted,
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    if (isBibleTrack)
                      InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: () =>
                            BibleAudioController.instance.toggleAutoAdvance(),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: autoAdvance
                                ? theme.colorScheme.primary
                                    .withValues(alpha: 0.15)
                                : tokens.surfaceVariant,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.autorenew,
                                size: 15,
                                color: autoAdvance
                                    ? theme.colorScheme.primary
                                    : tokens.onSurfaceMuted,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                'Auto-next: ${autoAdvance ? "ON" : "OFF"}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  fontWeight: FontWeight.w600,
                                  color: autoAdvance
                                      ? theme.colorScheme.primary
                                      : tokens.onSurfaceMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),

            // Speed Chip
            InkWell(
              borderRadius: BorderRadius.circular(20),
              onTap: () => AudioPlayerController.instance.cyclePlaybackSpeed(),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: tokens.surfaceVariant,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  '${state.speed.toStringAsFixed(1)}x',
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
              ),
            ),

            // Sleep Timer Chip
            InkWell(
              borderRadius: BorderRadius.circular(20),
              onTap: onSleepTimer,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: hasSleepTimer
                      ? theme.colorScheme.primary.withValues(alpha: 0.15)
                      : tokens.surfaceVariant,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.bedtime_outlined,
                      size: 15,
                      color: hasSleepTimer
                          ? theme.colorScheme.primary
                          : tokens.onSurfaceMuted,
                    ),
                    const SizedBox(width: 5),
                    Text(
                      sleepTimerLabel,
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: hasSleepTimer
                            ? theme.colorScheme.primary
                            : tokens.onSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ),

        // Queue / Up Next Chip
        if (state.queue.isNotEmpty && !isBibleTrack)
          InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: onQueue,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.queue_music,
                    size: 16,
                    color: tokens.onSurfaceMuted,
                  ),
                  const SizedBox(width: 5),
                  Text(
                    'Queue (${state.queue.length})',
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: tokens.onSurface,
                    ),
                  ),
                ],
              ),
            ),
          ),
              ],
            ),
            if (hasVideo) ...[
              const SizedBox(height: 12),
              Center(
                child: Material(
                  color: accent.withValues(alpha: 0.14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                    side: BorderSide(color: accent.withValues(alpha: 0.5)),
                  ),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: () {
                      final pos = state.position.inSeconds;
                      AudioPlayerController.instance.pause();
                      Navigator.of(context).pop();
                      context.push(
                        '/watch/${state.currentTrack!.youtubeVideoId!}?start=$pos',
                      );
                    },
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 36),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 11,
                          vertical: 6,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.ondemand_video,
                              size: 16,
                              color: accent,
                            ),
                            const SizedBox(width: 5),
                            Text(
                              'Watch Video',
                              style: theme.textTheme.labelLarge?.copyWith(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                color: accent,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
        );
      },
    );
  }

  Future<void> _showNarratorPicker(
    BuildContext context,
    List<String> narrators,
    String activeNarrator,
  ) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return showAdaptiveBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: Text(
                'Choose Narrator',
                style: theme.textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            Flexible(
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final n in narrators)
                    ListTile(
                      leading: Icon(
                        n == activeNarrator
                            ? Icons.radio_button_checked
                            : Icons.radio_button_unchecked,
                        color: n == activeNarrator
                            ? theme.colorScheme.primary
                            : tokens.onSurfaceMuted,
                      ),
                      title: Text(
                        BibleAudioService.formatNarratorName(n),
                        style: TextStyle(
                          color: tokens.onSurface,
                          fontWeight: n == activeNarrator
                              ? FontWeight.bold
                              : FontWeight.normal,
                        ),
                      ),
                      onTap: () {
                        Navigator.of(ctx).pop();
                        if (n != activeNarrator) {
                          BibleAudioController.instance.switchNarrator(n);
                        }
                      },
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}