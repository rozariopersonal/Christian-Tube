import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

/// Draggable progress scrubber with live elapsed/total time labels.
/// Holds drag state locally (presentational) and reports seek targets via
/// [onScrub]. Gracefully disables scrubbing when [seekable] is false.
class FullPlayerScrubber extends StatefulWidget {
  final double value;
  final Duration duration;
  final ValueChanged<Duration> onScrub;
  final bool seekable;

  const FullPlayerScrubber({
    super.key,
    required this.value,
    required this.duration,
    required this.onScrub,
    this.seekable = true,
  });

  @override
  State<FullPlayerScrubber> createState() => _FullPlayerScrubberState();
}

class _FullPlayerScrubberState extends State<FullPlayerScrubber> {
  bool _isDragging = false;
  double _dragProgress = 0.0;

  String _formatDuration(Duration duration) {
    final hours = duration.inHours;
    final minutes = duration.inMinutes % 60;
    final seconds = duration.inSeconds % 60;
    if (hours > 0) {
      return '$hours:${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
    }
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    final clampedValue = widget.value.clamp(0.0, 1.0);
    final currentProgress = _isDragging ? _dragProgress : clampedValue;
    final displayPosition = Duration(
      milliseconds: (currentProgress * widget.duration.inMilliseconds).round(),
    );

    final canSeek = widget.seekable && widget.duration.inMilliseconds > 0;

    return Column(
      children: [
        SliderTheme(
          data: SliderTheme.of(context).copyWith(
            trackHeight: 3.5,
            thumbShape: RoundSliderThumbShape(
              enabledThumbRadius: canSeek ? 6 : 0,
            ),
            overlayShape: const RoundSliderOverlayShape(
              overlayRadius: 16,
            ),
            activeTrackColor: primary,
            inactiveTrackColor: tokens.surfaceVariant,
            disabledActiveTrackColor: primary.withValues(alpha: 0.5),
            disabledInactiveTrackColor: tokens.surfaceVariant,
            thumbColor: primary,
          ),
          child: Slider(
            value: currentProgress,
            onChanged: canSeek
                ? (val) {
                    setState(() {
                      _isDragging = true;
                      _dragProgress = val;
                    });
                  }
                : null,
            onChangeEnd: canSeek
                ? (val) {
                    widget.onScrub(
                      Duration(
                        milliseconds:
                            (val * widget.duration.inMilliseconds).round(),
                      ),
                    );
                    setState(() {
                      _isDragging = false;
                    });
                  }
                : null,
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                _formatDuration(displayPosition),
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontSize: 13,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              Text(
                _formatDuration(widget.duration),
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontSize: 13,
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
