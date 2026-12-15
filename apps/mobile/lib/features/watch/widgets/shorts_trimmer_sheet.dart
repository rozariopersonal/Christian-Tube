import 'dart:async';
import 'dart:math' as math;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/theme/app_tokens.dart';
import '../../auth/auth_service.dart';
import '../../../../core/models/local_short_item.dart';
import '../../shorts/services/shorts_orchestrator_service.dart';
import '../players/universal_video_player.dart';
import 'clip_preview_player.dart';

class ShortsTrimmerSheet extends StatefulWidget {
  final String sourceVideoId;
  final String sourceVideoTitle;
  final String? sourceVideoThumbnail;
  final String? sourceChannelId;
  final String? sourceChannelName;
  final String? sourceChannelThumbnail;
  final String? language;
  final double currentPlayheadSeconds;
  final double totalDurationSeconds;
  final Function(double timestamp)? onLiveSeek;
  final AuthService? authService;
  final ShortsOrchestratorService? orchestrator;

  const ShortsTrimmerSheet({
    super.key,
    required this.sourceVideoId,
    required this.sourceVideoTitle,
    this.sourceVideoThumbnail,
    this.sourceChannelId,
    this.sourceChannelName,
    this.sourceChannelThumbnail,
    this.language,
    required this.currentPlayheadSeconds,
    required this.totalDurationSeconds,
    this.onLiveSeek,
    this.authService,
    this.orchestrator,
  });

  @override
  State<ShortsTrimmerSheet> createState() => _ShortsTrimmerSheetState();
}

class _ShortsTrimmerSheetState extends State<ShortsTrimmerSheet> {
  late final AuthService _authService =
      widget.authService ?? AuthService.shared ?? AuthService();
  late final ShortsOrchestratorService _orchestrator =
      widget.orchestrator ?? ShortsOrchestratorService();
  final GlobalKey<ClipPreviewPlayerState> _previewPlayerKey = GlobalKey();
  final ValueNotifier<double> _livePlayheadNotifier = ValueNotifier(0.0);
  bool _isSubmitting = false;

  late TextEditingController _titleController;
  late TextEditingController _creatorNameController;
  late TextEditingController _creatorEmailController;

  late double _totalDuration;
  double _clipDuration = 60.0; // 15s to 180s (Default: 60s)
  late double _clipStartTime;

  ShortsFramingMode _framingMode = ShortsFramingMode.portrait9x16;
  double _cropOffsetX =
      0.0; // -1.0 (Left Stage) to +1.0 (Right Stage), 0.0 (Center)
  bool _isLooping = true;

  Timer? _seekThrottleTimer;
  final ScrollController _timelineScrollController = ScrollController();

  double get _minClipDuration =>
      _totalDuration > 0 ? math.min(15.0, _totalDuration) : 1.0;

  double get _maxClipDuration =>
      math.min(180.0, math.max(_minClipDuration, _totalDuration));

  double get _maxStartTime => math.max(0.0, _totalDuration - _clipDuration);

  double get _clipEndTime =>
      (_clipStartTime + _clipDuration).clamp(0.0, _totalDuration);

  @override
  void initState() {
    super.initState();
    // Pause main background video when trimmer opens
    pausePlatformMainVideo();

    _totalDuration =
        widget.totalDurationSeconds > 0 ? widget.totalDurationSeconds : 1800.0;

    // Auto-capture preceding 60 seconds up to current playhead, clamped safely
    final playhead = widget.currentPlayheadSeconds.clamp(0.0, _totalDuration);
    _clipDuration = 60.0.clamp(_minClipDuration, _maxClipDuration);
    _clipStartTime = (playhead - _clipDuration).clamp(0.0, _maxStartTime);
    _livePlayheadNotifier.value = _clipStartTime;

    final cleanTitle = widget.sourceVideoTitle.trim();
    final initialTitle = cleanTitle.isNotEmpty
        ? '$cleanTitle #Shorts'
        : 'Inspirational Short #Shorts';
    _titleController = TextEditingController(text: initialTitle);

    final currentUser = _authService.currentUser;
    _creatorNameController = TextEditingController(
      text: (currentUser?.displayName != null &&
              currentUser!.displayName.isNotEmpty)
          ? currentUser.displayName
          : 'Believer in Christ',
    );
    _creatorEmailController = TextEditingController(
      text: currentUser?.email ?? '',
    );
  }

  @override
  void dispose() {
    _seekThrottleTimer?.cancel();
    _timelineScrollController.dispose();
    _livePlayheadNotifier.dispose();
    _titleController.dispose();
    _creatorNameController.dispose();
    _creatorEmailController.dispose();
    super.dispose();
  }

  void _triggerThrottledSeek(double timestamp) {
    _livePlayheadNotifier.value = timestamp;
    if (_seekThrottleTimer?.isActive ?? false) return;

    _seekThrottleTimer = Timer(const Duration(milliseconds: 75), () {
      _previewPlayerKey.currentState?.seekTo(timestamp);
      widget.onLiveSeek?.call(timestamp);
    });
  }

  void _nudgeStartTime(double deltaSec) {
    HapticFeedback.selectionClick();
    setState(() {
      _clipStartTime = (_clipStartTime + deltaSec).clamp(0.0, _maxStartTime);
    });
    _triggerThrottledSeek(_clipStartTime);
  }

  void _nudgeEndTime(double deltaSec) {
    HapticFeedback.selectionClick();
    setState(() {
      _clipDuration =
          (_clipDuration + deltaSec).clamp(_minClipDuration, _maxClipDuration);
      _clipStartTime = _clipStartTime.clamp(0.0, _maxStartTime);
    });
    _triggerThrottledSeek(_clipStartTime);
  }

  void _snapToPlayhead() {
    HapticFeedback.mediumImpact();
    setState(() {
      _clipStartTime = (widget.currentPlayheadSeconds - (_clipDuration / 2))
          .clamp(0.0, _maxStartTime);
    });
    _triggerThrottledSeek(_clipStartTime);
  }

  void _setDurationPreset(double duration) {
    HapticFeedback.selectionClick();
    setState(() {
      _clipDuration = duration.clamp(_minClipDuration, _maxClipDuration);
      _clipStartTime = _clipStartTime.clamp(0.0, _maxStartTime);
    });
    _triggerThrottledSeek(_clipStartTime);
  }

  String _getTimelineThumbnailUrl(int index, int totalCount) {
    if (widget.sourceVideoId.isEmpty) {
      return widget.sourceVideoThumbnail ?? '';
    }
    // YouTube distributes 3 frame snapshots (1.jpg, 2.jpg, 3.jpg) across ~25%, ~50%, ~75%
    // and hqdefault.jpg as the start/cover frame.
    final ratio = index / (totalCount - 1);
    if (ratio <= 0.15) {
      return 'https://img.youtube.com/vi/${widget.sourceVideoId}/hqdefault.jpg';
    } else if (ratio <= 0.45) {
      return 'https://img.youtube.com/vi/${widget.sourceVideoId}/1.jpg';
    } else if (ratio <= 0.75) {
      return 'https://img.youtube.com/vi/${widget.sourceVideoId}/2.jpg';
    } else {
      return 'https://img.youtube.com/vi/${widget.sourceVideoId}/3.jpg';
    }
  }

  String _formatSeconds(double sec) {
    final totalSec = sec.toInt();
    final m = totalSec ~/ 60;
    final s = totalSec % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  Future<void> _onPublish() async {
    if (_isSubmitting) return;

    final user = _authService.currentUser;
    if (user == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: context.tokens.surface,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          content: Text(
            'Please sign in to submit a Short request',
            style: TextStyle(color: context.tokens.onSurface, fontSize: 13),
          ),
        ),
      );
      return;
    }

    final title = _titleController.text.trim();
    final creatorName = _creatorNameController.text.trim();
    final creatorEmail = _creatorEmailController.text.trim();

    if (title.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please provide a title for your Short')),
      );
      return;
    }

    setState(() => _isSubmitting = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final tokens = context.tokens;

    try {
      await _orchestrator.createShort(
        sourceVideoId: widget.sourceVideoId,
        sourceVideoTitle: widget.sourceVideoTitle,
        sourceVideoThumbnail: widget.sourceVideoThumbnail,
        sourceChannelId: widget.sourceChannelId,
        sourceChannelName: widget.sourceChannelName,
        sourceChannelThumbnail: widget.sourceChannelThumbnail,
        language: widget.language,
        title: title,
        creatorName: creatorName.isNotEmpty
            ? creatorName
            : (user.displayName.isNotEmpty ? user.displayName : 'Anonymous'),
        creatorEmail: creatorEmail.isNotEmpty ? creatorEmail : user.email,
        clipStartTime: _clipStartTime,
        clipEndTime: _clipEndTime,
        cropOffsetX: _cropOffsetX,
        framingMode: _framingMode,
      );

      if (!mounted) return;
      navigator.pop();

      messenger.showSnackBar(
        SnackBar(
          backgroundColor: tokens.surface,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          content: Row(
            children: [
              Icon(Icons.auto_awesome, color: tokens.accent, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Short request submitted! Track status under Contributions.',
                  style: TextStyle(color: tokens.onSurface, fontSize: 13),
                ),
              ),
            ],
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      final colorScheme = Theme.of(context).colorScheme;
      messenger.showSnackBar(
        SnackBar(
          backgroundColor: colorScheme.errorContainer,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          content: Text(
            'Could not submit Short request. Please try again.',
            style: TextStyle(color: colorScheme.onErrorContainer, fontSize: 13),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final is9x16 = _framingMode == ShortsFramingMode.portrait9x16;
    final tokens = context.tokens;

    return Container(
      height: math.min(MediaQuery.sizeOf(context).height * 0.94, 900.0),
      padding: EdgeInsets.only(bottom: bottomInset),
      decoration: BoxDecoration(
        color: tokens.background,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        children: [
          // Sheet Drag Handle & Header
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
            child: Row(
              children: [
                Icon(Icons.content_cut, color: tokens.accent, size: 22),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Create Short (Up to 3 mins)',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: tokens.onSurface,
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                IconButton(
                  icon: Icon(Icons.close, color: tokens.onSurfaceMuted),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
          ),
          Divider(color: tokens.surfaceBorder, height: 1),

          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // 1. EMBEDDED LIVE PREVIEW WITH DIRECT 9:16 CROP VIEWFINDER
                  ClipPreviewPlayer(
                    key: _previewPlayerKey,
                    videoId: widget.sourceVideoId,
                    videoThumbnail: widget.sourceVideoThumbnail,
                    clipStartTime: _clipStartTime,
                    clipEndTime: _clipEndTime,
                    framingMode: _framingMode,
                    cropOffsetX: _cropOffsetX,
                    onCropOffsetChanged: (newOffset) {
                      _cropOffsetX = newOffset;
                    },
                    isLooping: _isLooping,
                    onPositionChanged: (pos) {
                      _livePlayheadNotifier.value = pos;
                    },
                  ),

                  // 2. VIEWFINDER DRAG HINT & TOOLBAR
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      // Framing Style Switch (9:16 Vertical Short vs 16:9 Landscape)
                      _buildFramingPill(
                        mode: ShortsFramingMode.portrait9x16,
                        label: '9:16 Short',
                        icon: Icons.crop_portrait,
                      ),
                      _buildFramingPill(
                        mode: ShortsFramingMode.landscape16x9,
                        label: '16:9 Landscape',
                        icon: Icons.stay_current_landscape,
                      ),
                      // Play/Pause preview toggle
                      InkWell(
                        onTap: () {
                          HapticFeedback.selectionClick();
                          _previewPlayerKey.currentState?.togglePlayPause();
                        },
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: tokens.surface,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: tokens.accent.withValues(alpha: 0.6),
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.play_arrow_rounded,
                                size: 13,
                                color: tokens.accent,
                              ),
                              const SizedBox(width: 3),
                              Text(
                                'Play/Pause',
                                style: TextStyle(
                                  color: tokens.onSurface,
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      // Loop preview toggle
                      InkWell(
                        onTap: () {
                          HapticFeedback.selectionClick();
                          setState(() {
                            _isLooping = !_isLooping;
                          });
                        },
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: tokens.surface,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: _isLooping
                                  ? tokens.accent
                                  : tokens.surfaceBorder,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.repeat,
                                size: 12,
                                color: _isLooping
                                    ? tokens.accent
                                    : tokens.onSurfaceMuted,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                _isLooping ? 'Loop On' : 'Loop Off',
                                style: TextStyle(
                                  color: _isLooping
                                      ? tokens.accent
                                      : tokens.onSurfaceMuted,
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),

                  if (is9x16) ...[
                    const SizedBox(height: 6),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Icon(Icons.touch_app_outlined,
                              color: tokens.accent, size: 13),
                        ),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            'Drag on the preview to move the 9:16 crop window across the stage',
                            softWrap: true,
                            style: TextStyle(
                              color: tokens.onSurfaceMuted,
                              fontSize: 11,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],

                  const SizedBox(height: 18),

                  // 3. TIMELINE TRACK & FINE-TUNE SCRUBBING
                  SizedBox(
                    width: double.infinity,
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        Text(
                          'POSITION IN FULL VIDEO',
                          style: TextStyle(
                            color: tokens.onSurfaceMuted,
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 1.1,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: tokens.surface,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: tokens.surfaceBorder),
                          ),
                          child: Text(
                            '${_formatSeconds(_clipStartTime)}  ➔  ${_formatSeconds(_clipEndTime)}',
                            style: TextStyle(
                              color: tokens.onSurface,
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              fontFamily: 'monospace',
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),

                  // Interactive Timeline Scrubber Bar with Live Needle
                  Container(
                    height: 48,
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: tokens.background,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: tokens.surfaceBorder),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: LayoutBuilder(
                      builder: (context, constraints) {
                        final trackWidth = constraints.maxWidth;
                        final double startPct =
                            (_clipStartTime / _totalDuration).clamp(0.0, 1.0);
                        final double durationPct =
                            (_clipDuration / _totalDuration).clamp(0.05, 1.0);
                        final double endPct =
                            (startPct + durationPct).clamp(0.0, 1.0);

                        const int thumbnailCount = 10;

                        return Stack(
                          children: [
                            // 1. Filmstrip of Real Frame Thumbnails
                            Positioned.fill(
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: List.generate(
                                  thumbnailCount,
                                  (i) => Expanded(
                                    child: Container(
                                      decoration: BoxDecoration(
                                        border: Border(
                                          right: BorderSide(
                                            color: tokens.scrim
                                                .withValues(alpha: 0.45),
                                            width: 1.0,
                                          ),
                                        ),
                                      ),
                                      child: CachedNetworkImage(
                                        imageUrl: _getTimelineThumbnailUrl(
                                            i, thumbnailCount),
                                        fit: BoxFit.cover,
                                        placeholder: (context, url) =>
                                            Container(
                                          color: tokens.surface,
                                          child: Center(
                                            child: SizedBox(
                                              width: 12,
                                              height: 12,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 1.5,
                                                valueColor:
                                                    AlwaysStoppedAnimation<
                                                            Color>(
                                                        tokens.onScrimMuted),
                                              ),
                                            ),
                                          ),
                                        ),
                                        errorWidget: (context, url, error) =>
                                            Container(
                                          color: tokens.surface,
                                          child: Icon(
                                            Icons.movie_creation_outlined,
                                            color: tokens.onSurfaceDisabled,
                                            size: 16,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),

                            // 2. Inactive Region Dimming Overlays
                            // Left unselected region
                            if (startPct > 0)
                              Positioned(
                                left: 0,
                                top: 0,
                                bottom: 0,
                                width: startPct * trackWidth,
                                child: Container(
                                  color: tokens.scrim.withValues(alpha: 0.65),
                                ),
                              ),

                            // Right unselected region
                            if (endPct < 1.0)
                              Positioned(
                                left: endPct * trackWidth,
                                right: 0,
                                top: 0,
                                bottom: 0,
                                child: Container(
                                  color: tokens.scrim.withValues(alpha: 0.65),
                                ),
                              ),

                            // 3. Highlight Window (Selected Clip Box with Tactile Handles)
                            Positioned(
                              left: startPct * trackWidth,
                              width: (durationPct * trackWidth)
                                  .clamp(trackWidth * 0.15, trackWidth),
                              top: 0,
                              bottom: 0,
                              child: Container(
                                decoration: BoxDecoration(
                                  color: tokens.accent.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(6),
                                  border: Border.all(
                                    color: tokens.accent,
                                    width: 2.0,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color:
                                          tokens.accent.withValues(alpha: 0.35),
                                      blurRadius: 6,
                                      spreadRadius: 0.5,
                                    ),
                                  ],
                                ),
                                child: Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    // Left Handle Grip Bar
                                    Positioned(
                                      left: 2,
                                      top: 10,
                                      bottom: 10,
                                      child: Container(
                                        width: 3.5,
                                        decoration: BoxDecoration(
                                          color: tokens.onScrim,
                                          borderRadius:
                                              BorderRadius.circular(2),
                                        ),
                                      ),
                                    ),
                                    // Center Duration Pill
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 6,
                                        vertical: 2,
                                      ),
                                      decoration: BoxDecoration(
                                        color: tokens.scrim
                                            .withValues(alpha: 0.75),
                                        borderRadius: BorderRadius.circular(4),
                                        border: Border.all(
                                          color: tokens.accent,
                                          width: 1,
                                        ),
                                      ),
                                      child: Text(
                                        _formatSeconds(_clipDuration),
                                        style: TextStyle(
                                          color: tokens.accent,
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                          fontFamily: 'monospace',
                                        ),
                                      ),
                                    ),
                                    // Right Handle Grip Bar
                                    Positioned(
                                      right: 2,
                                      top: 10,
                                      bottom: 10,
                                      child: Container(
                                        width: 3.5,
                                        decoration: BoxDecoration(
                                          color: tokens.onScrim,
                                          borderRadius:
                                              BorderRadius.circular(2),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),

                            // 4. Live Playhead Scrubber Needle
                            ValueListenableBuilder<double>(
                              valueListenable: _livePlayheadNotifier,
                              builder: (context, livePlayhead, _) {
                                final double livePct =
                                    (livePlayhead / _totalDuration)
                                        .clamp(0.0, 1.0);
                                return Positioned(
                                  left: (livePct * trackWidth).clamp(
                                    0.0,
                                    math.max(0.0, trackWidth - 2.5),
                                  ),
                                  top: 0,
                                  bottom: 0,
                                  child: Container(
                                    width: 2.5,
                                    decoration: BoxDecoration(
                                      color: tokens.onScrim,
                                      boxShadow: [
                                        BoxShadow(
                                          color: tokens.accent
                                              .withValues(alpha: 0.9),
                                          blurRadius: 5,
                                          spreadRadius: 1.5,
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),

                            // 5. Gesture Detector over track to live scrub & seek
                            Positioned.fill(
                              child: GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onHorizontalDragUpdate: (details) {
                                  if (trackWidth <= 0) return;
                                  final double deltaPct =
                                      (details.primaryDelta ?? 0.0) /
                                          trackWidth;
                                  final double deltaSec =
                                      deltaPct * _totalDuration;
                                  setState(() {
                                    _clipStartTime =
                                        (_clipStartTime + deltaSec).clamp(
                                      0.0,
                                      _maxStartTime,
                                    );
                                  });
                                  _triggerThrottledSeek(_clipStartTime);
                                },
                                onTapDown: (details) {
                                  if (trackWidth <= 0) return;
                                  final tapX = details.localPosition.dx;
                                  final tapPct =
                                      (tapX / trackWidth).clamp(0.0, 1.0);
                                  final tapSec = tapPct * _totalDuration;
                                  setState(() {
                                    _clipStartTime =
                                        (tapSec - (_clipDuration / 2)).clamp(
                                      0.0,
                                      _maxStartTime,
                                    );
                                  });
                                  _triggerThrottledSeek(_clipStartTime);
                                },
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                  ),

                  const SizedBox(height: 8),

                  // Precision Nudge Buttons Bar: [-5s], [-1s], Snap Playhead, [+1s], [+5s]
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      // Start Nudge (-5s, -1s, +1s, +5s)
                      Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 4,
                        runSpacing: 4,
                        children: [
                          Text('Start:',
                              style: TextStyle(
                                  color: tokens.onSurfaceMuted, fontSize: 11)),
                          _buildNudgeBtn('-5s', () => _nudgeStartTime(-5.0)),
                          _buildNudgeBtn('-1s', () => _nudgeStartTime(-1.0)),
                          _buildNudgeBtn('+1s', () => _nudgeStartTime(1.0)),
                          _buildNudgeBtn('+5s', () => _nudgeStartTime(5.0)),
                        ],
                      ),
                      const SizedBox(height: 8),
                      // Snap to video playhead
                      InkWell(
                        onTap: _snapToPlayhead,
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: tokens.surface,
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: tokens.surfaceBorder),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.my_location,
                                  size: 12, color: tokens.onSurfaceMuted),
                              const SizedBox(width: 4),
                              Text(
                                'Snap',
                                style: TextStyle(
                                  color: tokens.onSurfaceMuted,
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      // End Nudge (-5s, -1s, +1s, +5s)
                      Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 4,
                        runSpacing: 4,
                        children: [
                          Text('End:',
                              style: TextStyle(
                                  color: tokens.onSurfaceMuted, fontSize: 11)),
                          _buildNudgeBtn('-5s', () => _nudgeEndTime(-5.0)),
                          _buildNudgeBtn('-1s', () => _nudgeEndTime(-1.0)),
                          _buildNudgeBtn('+1s', () => _nudgeEndTime(1.0)),
                          _buildNudgeBtn('+5s', () => _nudgeEndTime(5.0)),
                        ],
                      ),
                    ],
                  ),

                  const SizedBox(height: 20),

                  // 4. DURATION CONTROL & PRESETS
                  SizedBox(
                    width: double.infinity,
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        Text(
                          'CLIP DURATION',
                          style: TextStyle(
                            color: tokens.onSurfaceMuted,
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 1.1,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: tokens.accent.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: tokens.accent),
                          ),
                          child: Text(
                            _formatSeconds(_clipDuration),
                            style: TextStyle(
                              color: tokens.accent,
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),

                  // Quick Presets: 15s, 30s, 60s, 180s
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _buildPresetChip('15s', 15.0),
                      _buildPresetChip('30s', 30.0),
                      _buildPresetChip('60s (Standard)', 60.0),
                      _buildPresetChip('180s (Max)', 180.0),
                    ],
                  ),

                  const SizedBox(height: 6),
                  Builder(
                    builder: (context) {
                      final double minDur = _minClipDuration;
                      final double maxDur = _maxClipDuration;
                      final double range = maxDur - minDur;
                      final bool canSlide = range > 0;
                      final int? divisions = !canSlide
                          ? null
                          : (range >= 5.0
                              ? (range / 5.0).round()
                              : (range >= 1.0 ? range.round() : null));
                      return SliderTheme(
                        data: SliderTheme.of(context).copyWith(
                          trackHeight: 6,
                          activeTrackColor: tokens.accent,
                          inactiveTrackColor: tokens.surfaceBorder,
                          thumbColor: tokens.accent,
                          thumbShape: const RoundSliderThumbShape(
                              enabledThumbRadius: 10),
                          overlayColor: tokens.accent.withValues(alpha: 0.2),
                          valueIndicatorColor: tokens.accent,
                          valueIndicatorTextStyle: TextStyle(
                            color: tokens.accent.computeLuminance() > 0.45
                                ? tokens.scrim
                                : tokens.onScrim,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        child: Slider(
                          value: _clipDuration.clamp(minDur, maxDur),
                          min: minDur,
                          max: maxDur,
                          divisions: divisions,
                          label: _formatSeconds(_clipDuration),
                          onChanged: canSlide
                              ? (val) {
                                  setState(() {
                                    _clipDuration = val.clamp(minDur, maxDur);
                                    _clipStartTime = _clipStartTime.clamp(
                                        0.0, _maxStartTime);
                                  });
                                  _triggerThrottledSeek(_clipStartTime);
                                }
                              : null,
                        ),
                      );
                    },
                  ),

                  const SizedBox(height: 20),

                  // 5. METADATA INPUTS
                  Text(
                    'SHORT DETAILS',
                    style: TextStyle(
                      color: tokens.onSurfaceMuted,
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 1.1,
                    ),
                  ),
                  const SizedBox(height: 10),

                  // Title Field
                  TextField(
                    controller: _titleController,
                    style: TextStyle(color: tokens.onSurface, fontSize: 14),
                    decoration: InputDecoration(
                      labelText: 'Short Title',
                      labelStyle: TextStyle(color: tokens.onSurfaceMuted),
                      filled: true,
                      fillColor: tokens.surface,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: tokens.accent),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Creator Name Field
                  TextField(
                    controller: _creatorNameController,
                    style: TextStyle(color: tokens.onSurface, fontSize: 14),
                    decoration: InputDecoration(
                      labelText: 'Submitted by (Your Name)',
                      labelStyle: TextStyle(color: tokens.onSurfaceMuted),
                      filled: true,
                      fillColor: tokens.surface,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide(color: tokens.accent),
                      ),
                    ),
                  ),

                  const SizedBox(height: 24),

                  // 6. SUBMIT REQUEST BUTTON
                  ConstrainedBox(
                    constraints: const BoxConstraints(
                      minWidth: double.infinity,
                      minHeight: 48,
                    ),
                    child: ElevatedButton(
                      onPressed: _isSubmitting ? null : _onPublish,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: tokens.accent,
                        foregroundColor: tokens.accent.computeLuminance() > 0.45
                            ? tokens.scrim
                            : tokens.onScrim,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 14,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                        elevation: 4,
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (_isSubmitting)
                            SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: tokens.accent.computeLuminance() > 0.45
                                    ? tokens.scrim
                                    : tokens.onScrim,
                              ),
                            )
                          else
                            const Icon(Icons.rocket_launch, size: 20),
                          const SizedBox(width: 10),
                          Flexible(
                            child: Text(
                              _isSubmitting
                                  ? 'Submitting...'
                                  : 'Submit Short Request',
                              textAlign: TextAlign.center,
                              softWrap: true,
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFramingPill({
    required ShortsFramingMode mode,
    required String label,
    required IconData icon,
  }) {
    final isSelected = _framingMode == mode;
    return InkWell(
      onTap: () {
        HapticFeedback.selectionClick();
        setState(() {
          _framingMode = mode;
        });
      },
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: isSelected
              ? context.tokens.accent.withValues(alpha: 0.2)
              : context.tokens.surface,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: isSelected
                ? context.tokens.accent
                : context.tokens.surfaceBorder,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 13,
              color: isSelected
                  ? context.tokens.accent
                  : context.tokens.onSurfaceMuted,
            ),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: isSelected
                      ? context.tokens.accent
                      : context.tokens.onSurfaceMuted,
                  fontSize: 11.5,
                  fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNudgeBtn(String label, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: context.tokens.surface,
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: context.tokens.surfaceBorder),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: context.tokens.onSurface,
            fontSize: 11,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }

  Widget _buildPresetChip(String label, double duration) {
    final isSelected = (_clipDuration - duration).abs() < 1.0;
    return InkWell(
      onTap: () => _setDurationPreset(duration),
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: isSelected
              ? context.tokens.accent.withValues(alpha: 0.2)
              : context.tokens.surface,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: isSelected
                ? context.tokens.accent
                : context.tokens.surfaceBorder,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: isSelected
                ? context.tokens.accent
                : context.tokens.onSurfaceMuted,
            fontSize: 11,
            fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
          ),
        ),
      ),
    );
  }
}
