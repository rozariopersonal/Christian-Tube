import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/playback_state.dart';

/// In-place sleep timer picker rendered inside [FullAudioPlayerSheet].
///
/// Never opens a nested modal sheet.
class AudioSleepTimerPanel extends StatelessWidget {
  final AudioPlayerState state;
  final void Function(int? minutes, {bool stopAtEndOfTrack}) onSelectTimer;
  final VoidCallback onClose;

  const AudioSleepTimerPanel({
    super.key,
    required this.state,
    required this.onSelectTimer,
    required this.onClose,
  });

  String? _activeStatusText() {
    if (state.stopAtEndOfTrack) {
      return 'Stopping at end of current track';
    }
    final remaining = state.sleepTimerRemainingSeconds;
    if (remaining != null && remaining > 0) {
      final mins = remaining ~/ 60;
      final secs = remaining % 60;
      if (mins > 0) {
        return 'Stopping in ${mins}m ${secs.toString().padLeft(2, '0')}s';
      }
      return 'Stopping in ${secs}s';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;
    final statusText = _activeStatusText();
    final isOff =
        !state.stopAtEndOfTrack && state.sleepTimerRemainingSeconds == null;

    final options = <({
      String label,
      bool selected,
      VoidCallback onTap,
    })>[
      (
        label: 'Off',
        selected: isOff,
        onTap: () => onSelectTimer(null, stopAtEndOfTrack: false),
      ),
      (
        label: '15 minutes',
        selected: !state.stopAtEndOfTrack &&
            state.sleepTimerRemainingSeconds != null &&
            state.sleepTimerRemainingSeconds! > 0 &&
            state.sleepTimerRemainingSeconds! <= 15 * 60,
        onTap: () => onSelectTimer(15, stopAtEndOfTrack: false),
      ),
      (
        label: '30 minutes',
        selected: !state.stopAtEndOfTrack &&
            state.sleepTimerRemainingSeconds != null &&
            state.sleepTimerRemainingSeconds! > 15 * 60 &&
            state.sleepTimerRemainingSeconds! <= 30 * 60,
        onTap: () => onSelectTimer(30, stopAtEndOfTrack: false),
      ),
      (
        label: '45 minutes',
        selected: !state.stopAtEndOfTrack &&
            state.sleepTimerRemainingSeconds != null &&
            state.sleepTimerRemainingSeconds! > 30 * 60 &&
            state.sleepTimerRemainingSeconds! <= 45 * 60,
        onTap: () => onSelectTimer(45, stopAtEndOfTrack: false),
      ),
      (
        label: '60 minutes',
        selected: !state.stopAtEndOfTrack &&
            state.sleepTimerRemainingSeconds != null &&
            state.sleepTimerRemainingSeconds! > 45 * 60,
        onTap: () => onSelectTimer(60, stopAtEndOfTrack: false),
      ),
      (
        label: 'End of current track',
        selected: state.stopAtEndOfTrack,
        onTap: () => onSelectTimer(null, stopAtEndOfTrack: true),
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
          child: Row(
            children: [
              Icon(Icons.bedtime_outlined, color: primary, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Sleep timer',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              IconButton(
                onPressed: onClose,
                tooltip: 'Close sleep timer panel',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                icon: Icon(Icons.close_rounded, color: tokens.onSurfaceMuted),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            children: [
              if (statusText != null) ...[
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.timer_outlined, size: 20, color: primary),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          statusText,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: primary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
              ],
              ...options.map((opt) {
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Material(
                    color: opt.selected
                        ? primary.withValues(alpha: 0.14)
                        : tokens.surface,
                    borderRadius: BorderRadius.circular(12),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: opt.onTap,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 48),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  opt.label,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    fontSize: 15,
                                    fontWeight: opt.selected
                                        ? FontWeight.w700
                                        : FontWeight.w500,
                                    color: opt.selected
                                        ? primary
                                        : tokens.onSurface,
                                  ),
                                ),
                              ),
                              if (opt.selected)
                                Icon(
                                  Icons.check_rounded,
                                  color: primary,
                                  size: 20,
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              }),
            ],
          ),
        ),
      ],
    );
  }
}
