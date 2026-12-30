import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/theme/app_tokens.dart';
import '../../core/utils/formatters.dart';

/// Shared, thumb-friendly media scrub bar modeled after the Shorts playhead.
///
/// Uses horizontal-only drag recognition plus tap-to-seek so vertical swipes
/// pass cleanly through to parent scroll views while offering a >=48dp grab
/// target across the entire track width.
class MediaScrubBar extends StatefulWidget {
  final double positionSeconds;
  final double durationSeconds;
  final ValueChanged<double>? onScrubStart;
  final ValueChanged<double>? onScrubUpdate;
  final ValueChanged<double> onScrubEnd;

  /// Uses dark-surface scrim/onScrim styling when hosted on immersive surfaces
  /// such as fullscreen video or Shorts.
  final bool immersive;

  /// Displays inline current and total timestamps below the track.
  final bool showTimestamps;

  /// Disables seeking interactions when false (or when duration is invalid).
  final bool enabled;

  /// Total vertical hit-test height for the interactive scrub strip.
  final double touchHeight;

  /// Step size in seconds for accessibility slider increment/decrement actions.
  final double seekStepSeconds;

  /// Semantic label announced by screen readers.
  final String semanticLabel;

  const MediaScrubBar({
    super.key,
    required this.positionSeconds,
    required this.durationSeconds,
    this.onScrubStart,
    this.onScrubUpdate,
    required this.onScrubEnd,
    this.immersive = false,
    this.showTimestamps = true,
    this.enabled = true,
    this.touchHeight = 52.0,
    this.seekStepSeconds = 10.0,
    this.semanticLabel = 'Seek position',
  });

  @override
  State<MediaScrubBar> createState() => _MediaScrubBarState();
}

class _MediaScrubBarState extends State<MediaScrubBar> {
  bool _isScrubbing = false;
  double _dragPosition = 0.0;
  Offset? _tapDownPos;

  double get _safeDuration =>
      widget.durationSeconds.isFinite && widget.durationSeconds > 0
          ? widget.durationSeconds
          : 0.0;

  bool get _canScrub => widget.enabled && _safeDuration > 0;

  double _clampSeconds(double value) {
    final max = _safeDuration;
    if (max <= 0 || !value.isFinite) return 0.0;
    return value.clamp(0.0, max).toDouble();
  }

  double get _displayPosition =>
      _clampSeconds(_isScrubbing ? _dragPosition : widget.positionSeconds);

  double _positionFromDx(double dx, double totalWidth) {
    if (totalWidth <= 0 || _safeDuration <= 0) return 0.0;
    final ratio = (dx / totalWidth).clamp(0.0, 1.0);
    return ratio * _safeDuration;
  }

  void _handleDragStart(DragStartDetails details, double totalWidth) {
    if (!_canScrub) return;
    HapticFeedback.selectionClick();
    final pos = _positionFromDx(details.localPosition.dx, totalWidth);
    setState(() {
      _isScrubbing = true;
      _dragPosition = pos;
    });
    widget.onScrubStart?.call(pos);
  }

  void _handleDragUpdate(DragUpdateDetails details, double totalWidth) {
    if (!_canScrub || !_isScrubbing) return;
    final pos = _positionFromDx(details.localPosition.dx, totalWidth);
    setState(() {
      _dragPosition = pos;
    });
    widget.onScrubUpdate?.call(pos);
  }

  void _handleDragEnd() {
    if (!_isScrubbing) return;
    final target = _clampSeconds(_dragPosition);
    HapticFeedback.lightImpact();
    setState(() {
      _isScrubbing = false;
    });
    widget.onScrubEnd(target);
  }

  void _handleDragCancel() {
    if (!_isScrubbing) return;
    final target = _clampSeconds(_dragPosition);
    setState(() {
      _isScrubbing = false;
    });
    widget.onScrubEnd(target);
  }

  void _handleTapDown(TapDownDetails details) {
    _tapDownPos = details.globalPosition;
  }

  void _handleTapUp(TapUpDetails details, double totalWidth) {
    if (!_canScrub) return;
    final start = _tapDownPos;
    _tapDownPos = null;
    if (start != null && (details.globalPosition - start).distance > 18.0) {
      return;
    }
    HapticFeedback.selectionClick();
    final target = _positionFromDx(details.localPosition.dx, totalWidth);
    widget.onScrubStart?.call(target);
    widget.onScrubEnd(target);
  }

  void _stepBy(double deltaSeconds) {
    if (!_canScrub) return;
    final target = _clampSeconds(_displayPosition + deltaSeconds);
    widget.onScrubEnd(target);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final maxSeconds = _safeDuration;
    final currentSeconds = _displayPosition;
    final ratio =
        maxSeconds > 0 ? (currentSeconds / maxSeconds).clamp(0.0, 1.0) : 0.0;

    final activeColor = widget.immersive ? tokens.accent : tokens.accentText;
    final bubbleFg = AppTokens.foregroundOn(activeColor);
    final inactiveColor = widget.immersive
        ? tokens.onScrim.withValues(alpha: 0.28)
        : tokens.surfaceBorderStrong;
    final thumbFill = widget.immersive ? tokens.onScrim : tokens.surface;
    final labelColor =
        widget.immersive ? tokens.onScrimMuted : tokens.onSurfaceMuted;

    final thumbSize = _isScrubbing ? 22.0 : 16.0;
    final trackHeight = _isScrubbing ? 6.0 : 4.0;
    final currentLabel =
        Formatters.formatDuration(Duration(seconds: currentSeconds.round()));
    final totalLabel = maxSeconds > 0
        ? Formatters.formatDuration(Duration(seconds: maxSeconds.round()))
        : '--:--';
    final decreasedLabel = Formatters.formatDuration(
      Duration(
        seconds: _clampSeconds(currentSeconds - widget.seekStepSeconds).round(),
      ),
    );
    final increasedLabel = Formatters.formatDuration(
      Duration(
        seconds: _clampSeconds(currentSeconds + widget.seekStepSeconds).round(),
      ),
    );

    final baseTimestampStyle = theme.textTheme.bodySmall?.copyWith(
          color: labelColor,
          fontSize: (theme.textTheme.bodySmall?.fontSize ?? 13.0) < 13.0
              ? 13.0
              : theme.textTheme.bodySmall?.fontSize,
          fontWeight: FontWeight.w500,
          fontFeatures: const [FontFeature.tabularFigures()],
        ) ??
        TextStyle(
          color: labelColor,
          fontSize: 13.0,
          fontWeight: FontWeight.w500,
          fontFeatures: const [FontFeature.tabularFigures()],
        );

    return Semantics(
      slider: true,
      enabled: _canScrub,
      label: widget.semanticLabel,
      value: maxSeconds > 0 ? '$currentLabel of $totalLabel' : currentLabel,
      decreasedValue: _canScrub ? decreasedLabel : null,
      increasedValue: _canScrub ? increasedLabel : null,
      onDecrease: _canScrub ? () => _stepBy(-widget.seekStepSeconds) : null,
      onIncrease: _canScrub ? () => _stepBy(widget.seekStepSeconds) : null,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final totalWidth = constraints.maxWidth.isFinite
                  ? constraints.maxWidth
                  : 0.0;
              final bubbleWidth = currentLabel.length > 5 ? 72.0 : 58.0;
              final bubbleLeft = totalWidth > bubbleWidth
                  ? (totalWidth * ratio - (bubbleWidth / 2))
                      .clamp(0.0, totalWidth - bubbleWidth)
                  : 0.0;
              final thumbLeft = totalWidth > thumbSize
                  ? (totalWidth * ratio - (thumbSize / 2))
                      .clamp(0.0, totalWidth - thumbSize)
                  : 0.0;

              return GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapDown: _canScrub ? _handleTapDown : null,
                onTapUp: _canScrub
                    ? (details) => _handleTapUp(details, totalWidth)
                    : null,
                onHorizontalDragStart: _canScrub
                    ? (details) => _handleDragStart(details, totalWidth)
                    : null,
                onHorizontalDragUpdate: _canScrub
                    ? (details) => _handleDragUpdate(details, totalWidth)
                    : null,
                onHorizontalDragEnd: _canScrub ? (_) => _handleDragEnd() : null,
                onHorizontalDragCancel: _canScrub ? _handleDragCancel : null,
                child: SizedBox(
                  height: widget.touchHeight,
                  width: double.infinity,
                  child: Stack(
                    alignment: Alignment.centerLeft,
                    clipBehavior: Clip.none,
                    children: [
                      if (_isScrubbing && maxSeconds > 0)
                        Positioned(
                          left: bubbleLeft,
                          top: -28,
                          child: Container(
                            constraints: BoxConstraints(minWidth: bubbleWidth),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: activeColor,
                              borderRadius: BorderRadius.circular(12),
                              boxShadow: [
                                BoxShadow(
                                  color: tokens.scrim.withValues(alpha: 0.35),
                                  blurRadius: 4,
                                  offset: const Offset(0, 2),
                                ),
                              ],
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              currentLabel,
                              style: TextStyle(
                                color: bubbleFg,
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                          ),
                        ),
                      Container(
                        height: trackHeight,
                        width: double.infinity,
                        decoration: BoxDecoration(
                          color: inactiveColor,
                          borderRadius: BorderRadius.circular(999),
                        ),
                      ),
                      if (maxSeconds > 0)
                        AnimatedContainer(
                          duration: _isScrubbing
                              ? Duration.zero
                              : const Duration(milliseconds: 100),
                          height: trackHeight,
                          width: totalWidth * ratio,
                          decoration: BoxDecoration(
                            color: activeColor,
                            borderRadius: BorderRadius.circular(999),
                            boxShadow: widget.immersive
                                ? [
                                    BoxShadow(
                                      color:
                                          activeColor.withValues(alpha: 0.55),
                                      blurRadius: 6,
                                    ),
                                  ]
                                : null,
                          ),
                        ),
                      if (_canScrub)
                        Positioned(
                          left: thumbLeft,
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 150),
                            width: thumbSize,
                            height: thumbSize,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: thumbFill,
                              border: Border.all(
                                color: activeColor,
                                width: _isScrubbing ? 3.5 : 2.5,
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: activeColor.withValues(
                                    alpha: _isScrubbing ? 0.5 : 0.25,
                                  ),
                                  blurRadius: _isScrubbing ? 10 : 5,
                                  spreadRadius: _isScrubbing ? 2 : 0,
                                ),
                                BoxShadow(
                                  color: tokens.scrim.withValues(alpha: 0.28),
                                  blurRadius: 3,
                                  offset: const Offset(0, 1),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
          if (widget.showTimestamps)
            ExcludeSemantics(
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      currentLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: baseTimestampStyle,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      totalLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: baseTimestampStyle,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
