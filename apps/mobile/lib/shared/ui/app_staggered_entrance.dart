import 'dart:async';

import 'package:flutter/widgets.dart';

import '../../core/theme/app_motion.dart';

/// Subtle, capped staggered entrance (fade + 8dp upward settle) for list cards
/// and reader stanzas. Capped at the first 8 items so long lists stay snappy,
/// and disabled automatically when reduced motion is active.
class AppStaggeredEntrance extends StatefulWidget {
  final int index;
  final Widget child;
  final Duration stepDelay;
  final Duration duration;

  const AppStaggeredEntrance({
    super.key,
    required this.index,
    required this.child,
    this.stepDelay = const Duration(milliseconds: 26),
    this.duration = AppMotion.normal,
  });

  @override
  State<AppStaggeredEntrance> createState() => _AppStaggeredEntranceState();
}

class _AppStaggeredEntranceState extends State<AppStaggeredEntrance>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _opacity;
  late final Animation<Offset> _offset;
  Timer? _delayTimer;
  bool _started = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: widget.duration);
    final curved = CurvedAnimation(
      parent: _controller,
      curve: AppMotion.decelerate,
    );
    _opacity = curved;
    _offset = Tween<Offset>(
      begin: const Offset(0, 0.04),
      end: Offset.zero,
    ).animate(curved);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.value = 1.0;
      return;
    }
    final clampedIndex = widget.index.clamp(0, 7);
    final delay = widget.stepDelay * clampedIndex;
    if (delay == Duration.zero) {
      _controller.forward();
    } else {
      _delayTimer = Timer(delay, () {
        if (mounted) _controller.forward();
      });
    }
  }

  @override
  void dispose() {
    _delayTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) {
      return widget.child;
    }
    return FadeTransition(
      opacity: _opacity,
      child: SlideTransition(
        position: _offset,
        child: widget.child,
      ),
    );
  }
}

/// Reusable cross-fade + subtle vertical settle for state swaps (skeleton <->
/// list <-> empty state) and text mode swaps (Native <-> Romanized).
class AppContentSwitcher extends StatelessWidget {
  final Widget child;
  final Duration duration;

  const AppContentSwitcher({
    super.key,
    required this.child,
    this.duration = AppMotion.normal,
  });

  @override
  Widget build(BuildContext context) {
    final effectiveDuration = AppMotion.resolve(context, duration);
    return AnimatedSwitcher(
      duration: effectiveDuration,
      switchInCurve: AppMotion.decelerate,
      switchOutCurve: AppMotion.accelerate,
      transitionBuilder: (child, animation) {
        if (effectiveDuration == Duration.zero) return child;
        final slide = Tween<Offset>(
          begin: const Offset(0, 0.02),
          end: Offset.zero,
        ).animate(animation);
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(position: slide, child: child),
        );
      },
      child: child,
    );
  }
}
