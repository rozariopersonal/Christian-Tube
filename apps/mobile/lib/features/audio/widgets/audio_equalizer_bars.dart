import 'package:flutter/material.dart';

/// Animated 3-bar equalizer indicator for the active playing audio track.
///
/// Respects system reduced-motion preferences (`MediaQuery.disableAnimationsOf`).
class AudioEqualizerBars extends StatefulWidget {
  final bool isPlaying;
  final Color? color;
  final double size;

  const AudioEqualizerBars({
    super.key,
    required this.isPlaying,
    this.color,
    this.size = 18,
  });

  @override
  State<AudioEqualizerBars> createState() => _AudioEqualizerBarsState();
}

class _AudioEqualizerBarsState extends State<AudioEqualizerBars>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 700),
    );
    if (widget.isPlaying) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void didUpdateWidget(covariant AudioEqualizerBars oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isPlaying && !_controller.isAnimating) {
      _controller.repeat(reverse: true);
    } else if (!widget.isPlaying && _controller.isAnimating) {
      _controller.stop();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final barColor = widget.color ?? Theme.of(context).colorScheme.primary;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    final barWidth = (widget.size * 0.2).clamp(2.5, 4.0);

    if (!widget.isPlaying || disableAnimations) {
      return SizedBox(
        width: widget.size,
        height: widget.size,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            _Bar(height: widget.size * 0.45, width: barWidth, color: barColor),
            _Bar(height: widget.size * 0.85, width: barWidth, color: barColor),
            _Bar(height: widget.size * 0.60, width: barWidth, color: barColor),
          ],
        ),
      );
    }

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final t = _controller.value;
        final h1 = widget.size * (0.30 + 0.65 * t);
        final h2 = widget.size * (0.95 - 0.55 * t);
        final h3 = widget.size * (0.45 + 0.45 * (1 - (2 * t - 1).abs()));
        return SizedBox(
          width: widget.size,
          height: widget.size,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              _Bar(height: h1, width: barWidth, color: barColor),
              _Bar(height: h2, width: barWidth, color: barColor),
              _Bar(height: h3, width: barWidth, color: barColor),
            ],
          ),
        );
      },
    );
  }
}

class _Bar extends StatelessWidget {
  final double height;
  final double width;
  final Color color;

  const _Bar({required this.height, required this.width, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(2),
      ),
    );
  }
}
