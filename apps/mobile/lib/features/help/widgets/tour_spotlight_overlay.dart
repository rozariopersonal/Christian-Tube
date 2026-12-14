import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/shell_back_handler.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/help_tour_controller.dart';
import '../l10n/help_strings.dart';
import '../l10n/help_strings_resolver.dart';
import '../models/tour_models.dart';
import '../services/tour_target_registry.dart';
import 'tour_spotlight_painter.dart';
import 'tour_tooltip_card.dart';

/// Root-level spotlight guided tour overlay (Layer 1).
///
/// Wraps [child] in a [Stack] and renders a dimmed scrim with an animated
/// spotlight cutout + auto-positioned [TourTooltipCard] whenever a guided tour
/// is active in [HelpTourController].
class TourSpotlightOverlay extends StatefulWidget {
  final Widget child;
  final HelpTourController? controller;
  final TourTargetRegistry? targetRegistry;
  final VoidCallback? onTourCompleted;

  const TourSpotlightOverlay({
    super.key,
    required this.child,
    this.controller,
    this.targetRegistry,
    this.onTourCompleted,
  });

  @override
  State<TourSpotlightOverlay> createState() => _TourSpotlightOverlayState();
}

class _TourSpotlightOverlayState extends State<TourSpotlightOverlay>
    with SingleTickerProviderStateMixin {
  static const double _cutoutRadius = 14;
  static const double _cutoutPadding = 4;
  static const double _cardGap = 14;
  static const double _viewportMargin = 12;
  static const double _cardMaxWidth = 320;
  static const double _belowThreshold = 220;

  static const int _maxResolveRetries = 5;

  final GlobalKey _stackKey = GlobalKey(debugLabel: 'tour_spotlight_stack');

  late final AnimationController _pulseController;
  late HelpTourController _controller;
  late TourTargetRegistry _targetRegistry;

  VoidCallback? _removeBackInterceptor;
  ResolvedTourTarget? _resolvedTarget;
  TourId? _lastTour;
  int? _lastStepIndex;
  Size? _lastViewportSize;
  bool _resolveScheduled = false;
  int _resolveRetryCount = 0;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1800),
    );
    _controller = widget.controller ?? HelpTourController.instance;
    _targetRegistry = widget.targetRegistry ?? TourTargetRegistry.instance;
    _controller.addListener(_onControllerChanged);
    _syncTourLifecycle(_controller.state);
  }

  @override
  void didUpdateWidget(covariant TourSpotlightOverlay oldWidget) {
    super.didUpdateWidget(oldWidget);
    final nextController = widget.controller ?? HelpTourController.instance;
    final nextRegistry = widget.targetRegistry ?? TourTargetRegistry.instance;
    if (!identical(nextController, _controller)) {
      _controller.removeListener(_onControllerChanged);
      _controller = nextController;
      _controller.addListener(_onControllerChanged);
      _syncTourLifecycle(_controller.state);
    }
    if (!identical(nextRegistry, _targetRegistry)) {
      _targetRegistry = nextRegistry;
      _lastTour = null;
      _lastStepIndex = null;
      if (_controller.state.isTourActive) {
        _scheduleTargetResolution();
      }
    }
  }

  @override
  void dispose() {
    _controller.removeListener(_onControllerChanged);
    _clearBackInterceptor();
    _pulseController.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    if (!mounted) return;
    _syncTourLifecycle(_controller.state);
    setState(() {});
  }

  void _syncTourLifecycle(HelpTourState state) {
    if (state.isTourActive) {
      _ensureBackInterceptor();
      if (!_pulseController.isAnimating) {
        _pulseController.repeat(reverse: true);
      }
      if (state.activeTour != _lastTour || state.stepIndex != _lastStepIndex) {
        _resolveRetryCount = 0;
        _scheduleTargetResolution();
      }
    } else {
      _clearBackInterceptor();
      if (_pulseController.isAnimating) {
        _pulseController.stop();
      }
      _resolvedTarget = null;
      _lastTour = null;
      _lastStepIndex = null;
      _resolveRetryCount = 0;
    }
  }

  void _ensureBackInterceptor() {
    if (_removeBackInterceptor != null) return;
    _removeBackInterceptor = ShellBackHandler.registerInterceptor(() {
      unawaited(_controller.dismissActiveTour(reason: 'back_gesture'));
      return true;
    });
  }

  void _clearBackInterceptor() {
    _removeBackInterceptor?.call();
    _removeBackInterceptor = null;
  }

  void _scheduleTargetResolution() {
    if (_resolveScheduled) return;
    _resolveScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _resolveScheduled = false;
      if (!mounted) return;
      _resolveCurrentTarget();
    });
  }

  void _resolveCurrentTarget() {
    final state = _controller.state;
    final step = state.currentStep;
    if (!state.isTourActive || step == null) {
      if (_resolvedTarget != null) {
        setState(() => _resolvedTarget = null);
      }
      return;
    }

    final renderObject = _stackKey.currentContext?.findRenderObject();
    final overlayBox = renderObject is RenderBox ? renderObject : null;
    final resolved = _targetRegistry.resolve(
      step.targetId,
      relativeTo: overlayBox,
    );

    _lastTour = state.activeTour;
    _lastStepIndex = state.stepIndex;

    if (resolved != null) {
      _resolveRetryCount = 0;
    } else if (_resolveRetryCount < _maxResolveRetries) {
      // Destination route may still be mounting after a cross-route tour launch
      // (e.g. launching Bible Study Tour from /help). Retry on upcoming frames.
      _resolveRetryCount++;
      _scheduleTargetResolution();
    }

    if (resolved != _resolvedTarget) {
      setState(() => _resolvedTarget = resolved);
    }
  }

  Future<void> _handleNext() async {
    final state = _controller.state;
    final tour = state.activeTour;
    if (tour == null) return;

    final isLastStep = state.stepIndex + 1 >= state.activeSteps.length;
    final strings = HelpStringsResolver.of(
      context,
      overrideLangCode: state.langOverride,
    );

    await _controller.nextStep();
    if (!isLastStep || !mounted) return;

    if (widget.onTourCompleted != null) {
      widget.onTourCompleted!();
    } else {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(
          content: Text(strings.tourCompletedSnackBar),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  void _handleBack() {
    _controller.previousStep();
  }

  void _handleSkip() {
    unawaited(_controller.dismissActiveTour(reason: 'skipped'));
  }

  String _tourNameFor(HelpStrings strings, TourId tour) {
    switch (tour) {
      case TourId.appOverview:
        return strings.overviewTourName;
      case TourId.bibleStudy:
        return strings.bibleTourName;
    }
  }

  List<TourStepCopy> _stepCopiesFor(HelpStrings strings, TourId tour) {
    switch (tour) {
      case TourId.appOverview:
        return strings.appOverviewSteps;
      case TourId.bibleStudy:
        return strings.bibleStudySteps;
    }
  }

  Widget _buildPositionedCard({
    required Size viewportSize,
    required ResolvedTourTarget? target,
    required Widget card,
  }) {
    if (target == null) {
      return Positioned.fill(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppDimens.md),
            child: card,
          ),
        ),
      );
    }

    final viewportWidth = viewportSize.width;
    final viewportHeight = viewportSize.height;
    final cardWidth = math.min(
      _cardMaxWidth,
      math.max(0.0, viewportWidth - (_viewportMargin * 2)),
    );
    final rect = target.rect;
    final maxLeft =
        math.max(_viewportMargin, viewportWidth - cardWidth - _viewportMargin);

    if (target.isRail) {
      final left =
          (rect.right + _cardGap).clamp(_viewportMargin, maxLeft).toDouble();
      final usableHeight =
          math.max(1.0, viewportHeight - (_viewportMargin * 2));
      final fraction = ((rect.center.dy - _viewportMargin) / usableHeight)
          .clamp(0.0, 1.0)
          .toDouble();
      final normalizedY = (fraction * 2.0) - 1.0;

      return Positioned(
        left: left,
        top: _viewportMargin,
        bottom: _viewportMargin,
        width: cardWidth,
        child: Align(
          alignment: Alignment(0, normalizedY),
          child: SingleChildScrollView(child: card),
        ),
      );
    }

    final horizontalLeft = (rect.center.dx - (cardWidth / 2))
        .clamp(_viewportMargin, maxLeft)
        .toDouble();

    if (viewportHeight - rect.bottom >= _belowThreshold) {
      final top = (rect.bottom + _cardGap)
          .clamp(
            _viewportMargin,
            math.max(_viewportMargin, viewportHeight - _viewportMargin),
          )
          .toDouble();
      return Positioned(
        left: horizontalLeft,
        top: top,
        bottom: _viewportMargin,
        width: cardWidth,
        child: Align(
          alignment: Alignment.topCenter,
          child: SingleChildScrollView(child: card),
        ),
      );
    }

    final bottom = (viewportHeight - rect.top + _cardGap)
        .clamp(
          _viewportMargin,
          math.max(_viewportMargin, viewportHeight - _viewportMargin),
        )
        .toDouble();
    return Positioned(
      left: horizontalLeft,
      top: _viewportMargin,
      bottom: bottom,
      width: cardWidth,
      child: Align(
        alignment: Alignment.bottomCenter,
        child: SingleChildScrollView(child: card),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = _controller.state;
    final activeTour = state.activeTour;
    final mediaSize = MediaQuery.sizeOf(context);

    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final viewportSize = Size(
          constraints.hasBoundedWidth ? constraints.maxWidth : mediaSize.width,
          constraints.hasBoundedHeight
              ? constraints.maxHeight
              : mediaSize.height,
        );

        if (state.isTourActive && _lastViewportSize != viewportSize) {
          _lastViewportSize = viewportSize;
          _scheduleTargetResolution();
        } else if (!state.isTourActive) {
          _lastViewportSize = viewportSize;
        }

        if (!state.isTourActive || activeTour == null) {
          return Stack(
            key: _stackKey,
            children: <Widget>[widget.child],
          );
        }

        final tokens = context.tokens;
        final accent = context.accent;
        final strings = HelpStringsResolver.of(
          context,
          overrideLangCode: state.langOverride,
        );
        final stepCopies = _stepCopiesFor(strings, activeTour);
        final totalSteps = state.activeSteps.length;
        final safeIndex = totalSteps > 0
            ? state.stepIndex.clamp(0, totalSteps - 1)
            : 0;
        final copy = safeIndex < stepCopies.length
            ? stepCopies[safeIndex]
            : const TourStepCopy(title: '', description: '');

        final cardWidth = math.min(
          _cardMaxWidth,
          math.max(0.0, viewportSize.width - (_viewportMargin * 2)),
        );

        final card = TourTooltipCard(
          tourName: _tourNameFor(strings, activeTour),
          stepIndex: safeIndex,
          totalSteps: totalSteps,
          title: copy.title,
          description: copy.description,
          skipLabel: strings.skipLabel,
          backLabel: strings.backLabel,
          nextLabel: strings.nextLabel,
          doneLabel: strings.doneLabel,
          onNext: _handleNext,
          onBack: safeIndex > 0 ? _handleBack : null,
          onSkip: _handleSkip,
          maxWidth: cardWidth,
        );

        final resolved = _resolvedTarget;
        final cutoutRect = resolved?.rect;

        return Stack(
          key: _stackKey,
          children: <Widget>[
            widget.child,
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _handleNext,
                child: CustomPaint(
                  size: Size.infinite,
                  painter: TourSpotlightPainter(
                    cutoutRect: cutoutRect,
                    scrimColor: tokens.scrim.withValues(alpha: 0.70),
                    cutoutRadius: _cutoutRadius,
                    cutoutPadding: _cutoutPadding,
                  ),
                ),
              ),
            ),
            if (cutoutRect != null)
              AnimatedBuilder(
                animation: _pulseController,
                builder: (BuildContext context, Widget? child) {
                  final t = Curves.easeInOut.transform(_pulseController.value);
                  final ringRect = cutoutRect.inflate(_cutoutPadding + (t * 3));
                  final ringAlpha = 0.55 + (0.45 * (1.0 - t));
                  return Positioned.fromRect(
                    rect: ringRect,
                    child: IgnorePointer(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          borderRadius:
                              BorderRadius.circular(_cutoutRadius + 2),
                          border: Border.all(
                            color: accent.withValues(alpha: ringAlpha),
                            width: 2,
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            _buildPositionedCard(
              viewportSize: viewportSize,
              target: resolved,
              card: card,
            ),
          ],
        );
      },
    );
  }
}
