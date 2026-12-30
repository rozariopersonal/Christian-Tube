import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';
import '../../../../core/models/local_short_item.dart';
import '../../../../core/theme/app_tokens.dart';

Widget buildPlatformClipPreview({
  Key? key,
  required String videoId,
  String? videoThumbnail,
  required double clipStartTime,
  required double clipEndTime,
  required ShortsFramingMode framingMode,
  double cropOffsetX = 0.0,
  ValueChanged<double>? onCropOffsetChanged,
  required bool isLooping,
  ValueChanged<double>? onPositionChanged,
  VoidCallback? onTogglePlayPause,
}) {
  return _MobileClipPreviewWidget(
    key: key,
    videoId: videoId,
    videoThumbnail: videoThumbnail,
    clipStartTime: clipStartTime,
    clipEndTime: clipEndTime,
    framingMode: framingMode,
    cropOffsetX: cropOffsetX,
    onCropOffsetChanged: onCropOffsetChanged,
    isLooping: isLooping,
    onPositionChanged: onPositionChanged,
    onTogglePlayPause: onTogglePlayPause,
  );
}

class _MobileClipPreviewWidget extends StatefulWidget {
  final String videoId;
  final String? videoThumbnail;
  final double clipStartTime;
  final double clipEndTime;
  final ShortsFramingMode framingMode;
  final double cropOffsetX;
  final ValueChanged<double>? onCropOffsetChanged;
  final bool isLooping;
  final ValueChanged<double>? onPositionChanged;
  final VoidCallback? onTogglePlayPause;

  const _MobileClipPreviewWidget({
    super.key,
    required this.videoId,
    this.videoThumbnail,
    required this.clipStartTime,
    required this.clipEndTime,
    required this.framingMode,
    this.cropOffsetX = 0.0,
    this.onCropOffsetChanged,
    required this.isLooping,
    this.onPositionChanged,
    this.onTogglePlayPause,
  });

  @override
  State<_MobileClipPreviewWidget> createState() => _MobileClipPreviewWidgetState();
}

class _MobileClipPreviewWidgetState extends State<_MobileClipPreviewWidget> {
  YoutubePlayerController? _controller;
  bool _isPlaying = true;
  double _currentPosition = 0.0;
  double _localCropOffset = 0.0;
  bool _isDraggingCrop = false;
  double _dragDistance = 0.0;
  bool _showFeedback = false;
  Timer? _feedbackTimer;

  String get _thumbnailUrl =>
      widget.videoThumbnail?.isNotEmpty == true
          ? widget.videoThumbnail!
          : 'https://img.youtube.com/vi/${widget.videoId}/hqdefault.jpg';

  bool get _isTestEnvironment =>
      WidgetsBinding.instance.runtimeType.toString().contains('Test');

  @override
  void initState() {
    super.initState();
    _currentPosition = widget.clipStartTime;
    _localCropOffset = widget.cropOffsetX;
    _initPlayer();
  }

  void _initPlayer() {
    if (_isTestEnvironment) return;

    try {
      _controller = YoutubePlayerController(
        initialVideoId: widget.videoId,
        flags: YoutubePlayerFlags(
          autoPlay: true,
          mute: false,
          hideControls: true,
          hideThumbnail: true,
          useHybridComposition: true,
          disableDragSeek: true,
          enableCaption: false,
          startAt: widget.clipStartTime.toInt(),
        ),
      )..addListener(_onPlayerStateChanged);
    } catch (e) {
      debugPrint('Error initializing MobileClipPreview: $e');
    }
  }

  void _onPlayerStateChanged() {
    if (_controller == null || !mounted) return;

    final pos = _controller!.value.position.inMilliseconds / 1000.0;
    _currentPosition = pos;
    widget.onPositionChanged?.call(pos);

    if (pos >= widget.clipEndTime || pos < widget.clipStartTime - 1.0) {
      if (widget.isLooping) {
        seekTo(widget.clipStartTime);
      } else {
        _controller?.pause();
        setState(() => _isPlaying = false);
      }
    }

    final isPlayingNow = _controller!.value.isPlaying;
    if (_isPlaying != isPlayingNow &&
        _controller!.value.playerState != PlayerState.buffering) {
      setState(() {
        _isPlaying = isPlayingNow;
      });
    }
  }

  void seekTo(double seconds) {
    _currentPosition = seconds.clamp(widget.clipStartTime, widget.clipEndTime);
    if (_controller != null) {
      _controller!.seekTo(
        Duration(milliseconds: (_currentPosition * 1000).toInt()),
        allowSeekAhead: true,
      );
      if (_isPlaying) {
        _controller!.play();
      }
    }
    if (mounted) setState(() {});
  }

  void play() {
    if (_isPlaying) return;
    setState(() {
      _isPlaying = true;
      _showFeedback = true;
    });
    if (_controller != null) {
      if (_currentPosition >= widget.clipEndTime) {
        seekTo(widget.clipStartTime);
      }
      _controller!.play();
    }
    widget.onTogglePlayPause?.call();
    _triggerFeedbackTimer();
  }

  void pause() {
    if (!_isPlaying) return;
    setState(() {
      _isPlaying = false;
      _showFeedback = true;
    });
    _controller?.pause();
    widget.onTogglePlayPause?.call();
    _triggerFeedbackTimer();
  }

  void togglePlayPause() {
    HapticFeedback.lightImpact();
    if (_isPlaying) {
      pause();
    } else {
      play();
    }
  }

  void _triggerFeedbackTimer() {
    _feedbackTimer?.cancel();
    _feedbackTimer = Timer(const Duration(milliseconds: 600), () {
      if (mounted) setState(() => _showFeedback = false);
    });
  }

  @override
  void didUpdateWidget(covariant _MobileClipPreviewWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_isDraggingCrop && oldWidget.cropOffsetX != widget.cropOffsetX) {
      _localCropOffset = widget.cropOffsetX;
    }
    if (oldWidget.clipStartTime != widget.clipStartTime) {
      if (_currentPosition < widget.clipStartTime ||
          _currentPosition > widget.clipEndTime) {
        seekTo(widget.clipStartTime);
      }
    }
    if (oldWidget.videoId != widget.videoId) {
      _controller?.load(widget.videoId, startAt: widget.clipStartTime.toInt());
    }
  }

  @override
  void dispose() {
    _feedbackTimer?.cancel();
    if (_controller != null) {
      _controller!.removeListener(_onPlayerStateChanged);
      _controller!.pause();
      _controller!.dispose();
    }
    super.dispose();
  }

  String _formatSeconds(double sec) {
    final totalSec = sec.toInt();
    final m = totalSec ~/ 60;
    final s = totalSec % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  String _getPanLabel() {
    if (_localCropOffset < -0.15) {
      return 'Left (${(_localCropOffset * 100).abs().toInt()}%)';
    } else if (_localCropOffset > 0.15) {
      return 'Right (${(_localCropOffset * 100).toInt()}%)';
    }
    return 'Center';
  }

  @override
  Widget build(BuildContext context) {
    final clipDuration = (widget.clipEndTime - widget.clipStartTime).clamp(1.0, 180.0);
    final elapsedInClip = (_currentPosition - widget.clipStartTime).clamp(0.0, clipDuration);
    final progressFraction = (elapsedInClip / clipDuration).clamp(0.0, 1.0);
    final is9x16 = widget.framingMode == ShortsFramingMode.portrait9x16;

    final tokens = context.tokens;
    final isTest = _isTestEnvironment || _controller == null;

    Widget playerOrThumb = isTest
        ? Image.network(
            _thumbnailUrl,
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => Container(color: tokens.scrim),
          )
        : YoutubePlayer(
            controller: _controller!,
            showVideoProgressIndicator: false,
            topActions: const [],
            bottomActions: const [],
          );

    return LayoutBuilder(
      builder: (context, constraints) {
        const double canvasHeight = 220.0;
        final double canvasWidth = constraints.maxWidth;
        const double cropBoxHeight = canvasHeight;
        final double cropBoxWidth = (cropBoxHeight * (9 / 16)).clamp(80.0, canvasWidth);
        final double travelDistance = (canvasWidth - cropBoxWidth).clamp(0.0, canvasWidth);
        final double cropBoxLeft = (travelDistance / 2) + (_localCropOffset * (travelDistance / 2));

        return Container(
          height: canvasHeight,
          width: double.infinity,
          decoration: BoxDecoration(
            color: tokens.scrim,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: tokens.accent.withValues(alpha: 0.3), width: 1.5),
            boxShadow: [
              BoxShadow(
                color: tokens.accent.withValues(alpha: 0.08),
                blurRadius: 16,
                spreadRadius: 2,
              ),
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(15),
            child: Stack(
              fit: StackFit.expand,
              children: [
                // 1. Full 16:9 Landscape Live Video Canvas
                Positioned.fill(
                  child: IgnorePointer(
                    ignoring: true,
                    child: playerOrThumb,
                  ),
                ),

                // 2. Dimmed Outer Regions & Glowing 9:16 Viewfinder (in 9:16 mode)
                if (is9x16) ...[
                  // Dimmed Left Mask
                  Positioned(
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: cropBoxLeft.clamp(0.0, canvasWidth),
                    child: Container(
                      color: tokens.scrim.withValues(alpha: 0.68),
                    ),
                  ),

                  // Dimmed Right Mask
                  Positioned(
                    left: (cropBoxLeft + cropBoxWidth).clamp(0.0, canvasWidth),
                    top: 0,
                    bottom: 0,
                    right: 0,
                    child: Container(
                      color: tokens.scrim.withValues(alpha: 0.68),
                    ),
                  ),

                  // Active 9:16 Viewfinder
                  Positioned(
                    left: cropBoxLeft.clamp(0.0, travelDistance),
                    top: 0,
                    bottom: 0,
                    width: cropBoxWidth,
                    child: Container(
                      decoration: BoxDecoration(
                        border: Border.all(
                          color: tokens.accent,
                          width: 2.0,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: tokens.accent.withValues(alpha: _isDraggingCrop ? 0.55 : 0.3),
                            blurRadius: _isDraggingCrop ? 16 : 12,
                            spreadRadius: _isDraggingCrop ? 2 : 1,
                          ),
                        ],
                      ),
                      child: Stack(
                        children: [
                          // Golden Corner Brackets
                          Positioned(
                            top: 6,
                            left: 6,
                            child: Container(
                              width: 12,
                              height: 12,
                              decoration: BoxDecoration(
                                border: Border(
                                  top: BorderSide(color: tokens.accent, width: 2),
                                  left: BorderSide(color: tokens.accent, width: 2),
                                ),
                              ),
                            ),
                          ),
                          Positioned(
                            top: 6,
                            right: 6,
                            child: Container(
                              width: 12,
                              height: 12,
                              decoration: BoxDecoration(
                                border: Border(
                                  top: BorderSide(color: tokens.accent, width: 2),
                                  right: BorderSide(color: tokens.accent, width: 2),
                                ),
                              ),
                            ),
                          ),
                          Positioned(
                            bottom: 6,
                            left: 6,
                            child: Container(
                              width: 12,
                              height: 12,
                              decoration: BoxDecoration(
                                border: Border(
                                  bottom: BorderSide(color: tokens.accent, width: 2),
                                  left: BorderSide(color: tokens.accent, width: 2),
                                ),
                              ),
                            ),
                          ),
                          Positioned(
                            bottom: 6,
                            right: 6,
                            child: Container(
                              width: 12,
                              height: 12,
                              decoration: BoxDecoration(
                                border: Border(
                                  bottom: BorderSide(color: tokens.accent, width: 2),
                                  right: BorderSide(color: tokens.accent, width: 2),
                                ),
                              ),
                            ),
                          ),

                          // Center Drag Handle Badge
                          Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                              decoration: BoxDecoration(
                                color: tokens.scrim.withValues(alpha: 0.65),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                  color: tokens.accent.withValues(alpha: 0.7),
                                  width: 1,
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.drag_indicator_rounded, color: tokens.accent, size: 13),
                                  const SizedBox(width: 2),
                                  Flexible(
                                    child: Text(
                                      _getPanLabel(),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: tokens.onScrim,
                                        fontSize: 10,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],

                // 3. Direct Drag & Tap GestureDetector with displacement discrimination
                Positioned.fill(
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onHorizontalDragStart: is9x16
                        ? (_) {
                            _dragDistance = 0.0;
                            setState(() {
                              _isDraggingCrop = true;
                            });
                          }
                        : null,
                    onHorizontalDragUpdate: is9x16
                        ? (details) {
                            _dragDistance += (details.primaryDelta ?? 0).abs();
                            final halfTravel = travelDistance / 2;
                            if (halfTravel > 0) {
                              final deltaNormalized = details.primaryDelta! / halfTravel;
                              final newOffset = (_localCropOffset + deltaNormalized).clamp(-1.0, 1.0);
                              setState(() {
                                _localCropOffset = newOffset;
                              });
                              widget.onCropOffsetChanged?.call(newOffset);
                            }
                          }
                        : null,
                    onHorizontalDragEnd: is9x16
                        ? (_) {
                            setState(() {
                              _isDraggingCrop = false;
                            });
                            if (_dragDistance < 8.0) {
                              togglePlayPause();
                            }
                          }
                        : null,
                    onHorizontalDragCancel: is9x16
                        ? () {
                            setState(() {
                              _isDraggingCrop = false;
                            });
                          }
                        : null,
                    onTap: is9x16 ? null : togglePlayPause,
                  ),
                ),

                // 4. Header Badges: LIVE PREVIEW & MODE INDICATOR
                Positioned(
                  top: 10,
                  left: 12,
                  right: 12,
                  child: Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: tokens.error.withValues(alpha: 0.90),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.circle, color: tokens.onScrim, size: 7),
                            const SizedBox(width: 5),
                            Flexible(
                              child: Text(
                                'LIVE PREVIEW',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: tokens.onScrim,
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  letterSpacing: 0.8,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: tokens.surface.withValues(alpha: 0.85),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: tokens.accent.withValues(alpha: 0.6)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              is9x16 ? Icons.crop_portrait : Icons.stay_current_landscape,
                              color: tokens.accent,
                              size: 12,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              is9x16 ? '9:16 Short' : '16:9 Landscape',
                              style: TextStyle(
                                color: tokens.accent,
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                // 5. Center Play / Pause Feedback & Tap Target
                Center(
                  child: AnimatedOpacity(
                    opacity: _showFeedback ? 1.0 : (_isPlaying ? 0.0 : 0.85),
                    duration: const Duration(milliseconds: 180),
                    child: GestureDetector(
                      onTap: togglePlayPause,
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: tokens.scrim.withValues(alpha: 0.65),
                          border: Border.all(color: tokens.accent, width: 1.5),
                        ),
                        child: Icon(
                          _isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                          size: 38,
                          color: tokens.accent,
                        ),
                      ),
                    ),
                  ),
                ),

                // 6. Bottom Interactive Clip Scrubber Bar & Play/Pause Button
                Positioned(
                  bottom: 0,
                  left: 0,
                  right: 0,
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          tokens.scrim.withValues(alpha: 0.88),
                        ],
                      ),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: double.infinity,
                          child: Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                            Wrap(
                              crossAxisAlignment: WrapCrossAlignment.center,
                              spacing: 8,
                              runSpacing: 4,
                              children: [
                                InkWell(
                                  onTap: togglePlayPause,
                                  borderRadius: BorderRadius.circular(20),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: tokens.surfaceVariant,
                                      borderRadius: BorderRadius.circular(20),
                                      border: Border.all(
                                        color: tokens.accent.withValues(alpha: 0.6),
                                        width: 1.2,
                                      ),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          _isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                                          color: tokens.accent,
                                          size: 14,
                                        ),
                                        const SizedBox(width: 3),
                                        Text(
                                          _isPlaying ? 'Pause' : 'Play',
                                          style: TextStyle(
                                            color: tokens.onScrim,
                                            fontSize: 11,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                Text(
                                  '${_formatSeconds(elapsedInClip)} / ${_formatSeconds(clipDuration)}',
                                  style: TextStyle(
                                    color: tokens.onScrim,
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    fontFamily: 'monospace',
                                  ),
                                ),
                              ],
                            ),
                            if (widget.isLooping) ...[
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.repeat, color: tokens.accent, size: 12),
                                  const SizedBox(width: 4),
                                  Text(
                                    'Looping',
                                    style: TextStyle(
                                      color: tokens.accent,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                        const SizedBox(height: 4),
                        // Draggable Interactive Scrubber Bar
                        LayoutBuilder(
                          builder: (context, barConstraints) {
                            final barWidth = barConstraints.maxWidth;
                            final double thumbLeft =
                                (progressFraction * (barWidth - 10)).clamp(0.0, barWidth - 10);

                            return GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onHorizontalDragUpdate: (details) {
                                final localX = details.localPosition.dx;
                                final fraction = (localX / barWidth).clamp(0.0, 1.0);
                                seekTo(widget.clipStartTime + (fraction * clipDuration));
                              },
                              onTapDown: (details) {
                                final localX = details.localPosition.dx;
                                final fraction = (localX / barWidth).clamp(0.0, 1.0);
                                seekTo(widget.clipStartTime + (fraction * clipDuration));
                              },
                              child: SizedBox(
                                height: 18,
                                child: Stack(
                                  alignment: Alignment.centerLeft,
                                  children: [
                                    Container(
                                      height: 5,
                                      width: barWidth,
                                      decoration: BoxDecoration(
                                        color: tokens.onScrimMuted.withValues(alpha: 0.24),
                                        borderRadius: BorderRadius.circular(3),
                                      ),
                                    ),
                                    Container(
                                      height: 5,
                                      width: (progressFraction * barWidth).clamp(0.0, barWidth),
                                      decoration: BoxDecoration(
                                        color: tokens.accent,
                                        borderRadius: BorderRadius.circular(3),
                                      ),
                                    ),
                                    Positioned(
                                      left: thumbLeft,
                                      child: Container(
                                        width: 10,
                                        height: 14,
                                        decoration: BoxDecoration(
                                          color: tokens.onScrim,
                                          borderRadius: BorderRadius.circular(3),
                                          boxShadow: [
                                            BoxShadow(
                                              color: tokens.accent.withValues(alpha: 0.8),
                                              blurRadius: 4,
                                              spreadRadius: 1,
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
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
