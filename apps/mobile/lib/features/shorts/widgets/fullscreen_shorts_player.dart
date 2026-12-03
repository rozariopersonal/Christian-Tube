import 'dart:async';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/models/short.dart';
import '../../../core/models/local_short_item.dart';
import '../../../core/services/bottom_bar_visibility_service.dart';
import '../../../core/services/user_sync_service.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/annotations/user_item.dart';
import '../../../shared/services/note_service.dart';
import '../../../shared/ui/media_note_helper.dart';
import '../../profile/user_service.dart';
import '../services/shorts_orchestrator_service.dart';
import '../services/shorts_dialog_service.dart';
import '../players/shorts_player.dart';
import '../players/local_short_player.dart';
import '../native_shorts_player.dart';
import 'short_player_overlay.dart';
import 'my_creations_grid.dart'; // For NonPlayableShortCard

class FullscreenShortsPlayer extends StatefulWidget {
  final List<Short>? shorts;
  final List<LocalShortItem>? localItems;
  final int initialIndex;
  final VoidCallback onClose;
  final VoidCallback? onLoadMore;
  final ShortsOrchestratorService? orchestrator;
  final bool isVisible;

  const FullscreenShortsPlayer({
    super.key,
    this.shorts,
    this.localItems,
    required this.initialIndex,
    required this.onClose,
    this.onLoadMore,
    this.orchestrator,
    this.isVisible = true,
  }) : assert(shorts != null || localItems != null,
            'Must provide either shorts or localItems');

  @override
  State<FullscreenShortsPlayer> createState() => _FullscreenShortsPlayerState();
}

class _FullscreenShortsPlayerState extends State<FullscreenShortsPlayer> {
  static int _activePlayerCount = 0;

  late PageController _pageController;
  late int _currentPage;

  bool _isPlaying = true;
  bool _wasPlayingBeforeHidden = false;
  bool _areControlsVisible = true;
  Timer? _autoHideTimer;
  bool _isScrubbing = false;
  double _currentPosition = 0.0;
  double _totalDuration = 0.0;

  bool _showPlayPauseOverlay = false;
  bool _playPauseOverlayPlaying = true;
  Timer? _overlayTimer;
  Set<String> _notedShortIds = {};
  final Map<String, int> _lastSavedSecondByShort = {};

  bool _showLikeBurst = false;
  Timer? _likeBurstTimer;

  int get _itemCount => widget.shorts?.length ?? widget.localItems?.length ?? 0;

  String? _shortIdAt(FullscreenShortsPlayer w, int index) {
    if (w.shorts != null) {
      if (index >= 0 && index < w.shorts!.length) return w.shorts![index].id;
      return null;
    }
    if (w.localItems != null) {
      if (index >= 0 && index < w.localItems!.length) {
        return w.localItems![index].id;
      }
      return null;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    final maxIndex = _itemCount > 0 ? _itemCount - 1 : 0;
    _currentPage = widget.initialIndex.clamp(0, maxIndex);
    _isPlaying = widget.isVisible;
    _wasPlayingBeforeHidden = !widget.isVisible;
    _pageController = PageController(initialPage: _currentPage);
    _activePlayerCount++;
    BottomBarVisibilityService.instance.setShortPlaying(true);
    if (_isPlaying) {
      _startAutoHideTimer();
    }
    _loadNotedShortIds();
  }

  @override
  void didUpdateWidget(covariant FullscreenShortsPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.isVisible != widget.isVisible) {
      if (!widget.isVisible) {
        _wasPlayingBeforeHidden = _isPlaying;
        _isPlaying = false;
        _autoHideTimer?.cancel();
      } else if (_wasPlayingBeforeHidden) {
        _isPlaying = true;
        _wasPlayingBeforeHidden = false;
        _startAutoHideTimer();
      }
    }

    final oldTargetId = _shortIdAt(oldWidget, oldWidget.initialIndex);
    final newTargetId = _shortIdAt(widget, widget.initialIndex);
    final targetChanged = widget.initialIndex != oldWidget.initialIndex ||
        (newTargetId != null && newTargetId != oldTargetId);

    if (targetChanged && _itemCount > 0) {
      final targetPage = widget.initialIndex.clamp(0, _itemCount - 1);
      _currentPage = targetPage;
      _isPlaying = widget.isVisible;
      _wasPlayingBeforeHidden = !widget.isVisible;
      _areControlsVisible = true;
      _isScrubbing = false;
      _showLikeBurst = false;
      _currentPosition = 0.0;
      _totalDuration = 0.0;
      _likeBurstTimer?.cancel();
      if (_isPlaying) {
        _startAutoHideTimer();
      } else {
        _autoHideTimer?.cancel();
      }
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted &&
            _pageController.hasClients &&
            _pageController.page?.round() != _currentPage) {
          _pageController.jumpToPage(_currentPage);
        }
      });
    } else if (_itemCount > 0 && _currentPage >= _itemCount) {
      _currentPage = _itemCount - 1;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted &&
            _pageController.hasClients &&
            _pageController.page?.round() != _currentPage) {
          _pageController.jumpToPage(_currentPage);
        }
      });
    }
  }

  Future<void> _loadNotedShortIds() async {
    try {
      final notes = await NoteService.instance.getNotesForFeature(UserItem.featureShort);
      if (!mounted) return;
      setState(() {
        _notedShortIds = notes.where((n) => !n.isEmpty).map((n) => n.targetId).toSet();
      });
    } catch (_) {}
  }

  Future<void> _openNoteEditor(Short short) async {
    final wasPlaying = _isPlaying;
    if (wasPlaying) {
      setState(() => _isPlaying = false);
    }
    final hasNote = await showMediaNoteEditor(
      context,
      feature: UserItem.featureShort,
      targetId: short.id,
      title: short.title,
      contextText: short.channelTitle,
    );
    if (!mounted) return;
    setState(() {
      if (hasNote == true) {
        _notedShortIds = {..._notedShortIds, short.id};
      } else if (hasNote == false) {
        _notedShortIds = {..._notedShortIds}..remove(short.id);
      }
      if (wasPlaying) {
        _isPlaying = true;
      }
    });
    if (wasPlaying) {
      _startAutoHideTimer();
    }
  }

  @override
  void dispose() {
    _pageController.dispose();
    _autoHideTimer?.cancel();
    _overlayTimer?.cancel();
    _likeBurstTimer?.cancel();
    _activePlayerCount = (_activePlayerCount - 1).clamp(0, 1 << 30);
    if (_activePlayerCount == 0) {
      BottomBarVisibilityService.instance.setShortPlaying(false);
    }
    super.dispose();
  }

  void _triggerLikeBurst() {
    _likeBurstTimer?.cancel();
    setState(() {
      _showLikeBurst = true;
    });
    _likeBurstTimer = Timer(const Duration(milliseconds: 650), () {
      if (mounted) {
        setState(() {
          _showLikeBurst = false;
        });
      }
    });
  }

  void _startAutoHideTimer() {
    _autoHideTimer?.cancel();
    if (!_isPlaying || _isScrubbing) return;
    _autoHideTimer = Timer(const Duration(seconds: 10), () {
      if (mounted && _isPlaying && !_isScrubbing) {
        setState(() {
          _areControlsVisible = false;
        });
      }
    });
  }

  void _showPlayPauseIndicator(bool isPlaying) {
    _overlayTimer?.cancel();
    setState(() {
      _showPlayPauseOverlay = true;
      _playPauseOverlayPlaying = isPlaying;
    });
    _overlayTimer = Timer(const Duration(milliseconds: 700), () {
      if (mounted) {
        setState(() {
          _showPlayPauseOverlay = false;
        });
      }
    });
  }

  void _onScreenTap() {
    HapticFeedback.lightImpact();
    if (!_areControlsVisible) {
      setState(() {
        _areControlsVisible = true;
      });
      _startAutoHideTimer();
    } else {
      _autoHideTimer?.cancel();
      setState(() {
        _isPlaying = !_isPlaying;
      });
      _showPlayPauseIndicator(_isPlaying);
      if (_isPlaying) {
        _startAutoHideTimer();
      }
    }
  }

  Widget _buildShortPlayerStack(int index) {
    final isWithinSlidingWindow = (index - _currentPage).abs() <= 1;
    final isCurrentActive = index == _currentPage;
    final slotIndex = index % 3;

    final short = widget.shorts != null
        ? widget.shorts![index]
        : widget.localItems![index].toShort();
    final localItem =
        widget.localItems != null ? widget.localItems![index] : null;

    final hasLocalVideo = localItem != null &&
        localItem.localVideoPath != null &&
        localItem.localVideoPath!.isNotEmpty;

    final isNonPlayableLocalShort = localItem != null &&
        !hasLocalVideo &&
        localItem.status != ShortCreationStatus.published;

    Widget? topStatusChip;
    if (isNonPlayableLocalShort && widget.orchestrator != null) {
      topStatusChip = CreationStatusChip(
        item: localItem,
        onRetry: () => widget.orchestrator!.retryUpload(localItem.id),
      );
    }

    // Determine height factor for the right rail
    final heightFactor = _itemCount > 0 ? (index / _itemCount) : 0.0;

    return Stack(
      fit: StackFit.expand,
      children: [
        if (isNonPlayableLocalShort)
          NonPlayableShortCard(
            item: localItem,
            onRetry: () => widget.orchestrator!.retryUpload(localItem.id),
            onClose: widget.onClose,
          )
        else if (hasLocalVideo && isWithinSlidingWindow)
          LocalShortPlayer(
            key: ValueKey('local_slot_${localItem.id}'),
            item: localItem,
            isPlaying: isCurrentActive && _isPlaying && widget.isVisible,
            onProgress: (cur, dur) {
              if (isCurrentActive && !_isScrubbing && mounted) {
                setState(() {
                  _currentPosition = cur;
                  if (dur > 0) _totalDuration = dur;
                });
                final resolvedDur = dur > 0 ? dur.round() : short.durationSeconds;
                if (cur >= 1 && (cur.floor() != (_lastSavedSecondByShort[short.id] ?? -1))) {
                  _lastSavedSecondByShort[short.id] = cur.floor();
                  if (cur.floor() % 2 == 0 ||
                      (resolvedDur > 0 && cur >= resolvedDur - 10)) {
                    UserService().saveVideoPosition(
                      short.id,
                      cur,
                      durationSeconds: resolvedDur > 0 ? resolvedDur : null,
                    );
                  }
                }
              }
            },
          )
        else if (isWithinSlidingWindow)
          NativeShortsPlayer(
            key: ValueKey('slot_${slotIndex}_${short.id}'),
            short: short,
            isPlaying: isCurrentActive && _isPlaying && widget.isVisible,
            slotIndex: slotIndex,
            onProgress: (cur, dur) {
              if (isCurrentActive && !_isScrubbing && mounted) {
                setState(() {
                  _currentPosition = cur;
                  if (dur > 0) _totalDuration = dur;
                });
                final resolvedDur = dur > 0 ? dur.round() : short.durationSeconds;
                if (cur >= 1 && (cur.floor() != (_lastSavedSecondByShort[short.id] ?? -1))) {
                  _lastSavedSecondByShort[short.id] = cur.floor();
                  if (cur.floor() % 2 == 0 ||
                      (resolvedDur > 0 && cur >= resolvedDur - 10)) {
                    UserService().saveVideoPosition(
                      short.id,
                      cur,
                      durationSeconds: resolvedDur > 0 ? resolvedDur : null,
                    );
                  }
                }
              }
            },
          )
        else
          CachedNetworkImage(
            imageUrl: short.thumbnailUrl,
            fit: BoxFit.cover,
            placeholder: (_, __) => Container(color: context.tokens.scrim),
            errorWidget: (_, __, ___) => Container(color: context.tokens.scrim),
          ),
        ShortPlayerOverlay(
          isNonPlayableLocalShort: isNonPlayableLocalShort,
          showPlayPauseOverlay: _showPlayPauseOverlay,
          playPauseOverlayPlaying: _playPauseOverlayPlaying,
          onScreenTap: _onScreenTap,
          topStatusChip: topStatusChip,
          areControlsVisible: _areControlsVisible,
          short: short,
          localItem: localItem,
          showLikeBurst: isCurrentActive && _showLikeBurst,
          onDoubleTapLike: (localItem == null && !isNonPlayableLocalShort)
              ? () {
                  HapticFeedback.lightImpact();
                  if (UserSyncService.instance.activeUserId == null) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text('Sign in to save liked Shorts'),
                        duration: Duration(seconds: 2),
                        behavior: SnackBarBehavior.floating,
                      ),
                    );
                    return;
                  }
                  UserSyncService.instance.setLiked(
                    itemType: UserSyncService.likedShortType,
                    itemId: short.id,
                    liked: true,
                  );
                  _triggerLikeBurst();
                }
              : null,
          onShare: () => ShortsDialogService.shareShort(context, short,
              localItem: localItem),
          onNote: isNonPlayableLocalShort ? null : () => _openNoteEditor(short),
          hasNote: _notedShortIds.contains(short.id),
          isScrubbing: _isScrubbing,
          currentPosition: _currentPosition,
          totalDuration: _totalDuration,
          onStopAllPlatformShorts: stopAllPlatformShorts,
          onPushRoute: (route) => context.push(route),
          onShowDetailsSheet: () => ShortsDialogService.showShortDetailsSheet(
              context, short, stopAllPlatformShorts),
          onPanStart: (pos) {
            setState(() {
              _isScrubbing = true;
              _currentPosition = pos;
            });
            _autoHideTimer?.cancel();
          },
          onPanUpdate: (pos) {
            setState(() {
              _currentPosition = pos;
            });
          },
          onPanEnd: (pos) {
            setState(() {
              _isScrubbing = false;
            });
            seekPlatformShort(slotIndex, pos);
            _startAutoHideTimer();
          },
          verticalRailHeightFactor: heightFactor,
        ),
        if (MediaQuery.paddingOf(context).top > 0)
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: MediaQuery.paddingOf(context).top,
            child: ColoredBox(color: context.tokens.scrim),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        // Phone-like column on wide windows: cap the player (and its chrome)
        // to ~480dp, centered, so the 9:16 video isn't pillarboxed tiny and the
        // floating action bar stays anchored to the player column.
        final playerWidth =
            ScreenClass.ofWidth(constraints.maxWidth) != ScreenClass.compact
                ? 480.0
                : constraints.maxWidth;

        return Align(
          alignment: Alignment.topCenter,
          child: SizedBox(
            width: playerWidth,
            height: constraints.maxHeight,
            child: Stack(
              fit: StackFit.expand,
              children: [
                GestureDetector(
                  onHorizontalDragEnd: (details) {
                    if (details.primaryVelocity != null &&
                        details.primaryVelocity! > 300) {
                      widget.onClose();
                    }
                  },
                  child: PageView.builder(
                    controller: _pageController,
                    scrollDirection: Axis.vertical,
                    allowImplicitScrolling: true,
                    itemCount: _itemCount,
                    onPageChanged: (index) {
                      HapticFeedback.lightImpact();
                      _likeBurstTimer?.cancel();
                      setState(() {
                        _currentPage = index;
                        _isPlaying = widget.isVisible;
                        _areControlsVisible = true;
                        _showLikeBurst = false;
                        _currentPosition = 0.0;
                        _totalDuration = 0.0;
                      });
                      _startAutoHideTimer();
                      if (widget.onLoadMore != null &&
                          index >= _itemCount - 4) {
                        widget.onLoadMore!();
                      }
                    },
                    itemBuilder: (context, index) {
                      return _ShortPageItem(
                        key: ValueKey('short_page_$index'),
                        index: index,
                        currentPage: _currentPage,
                        child: _buildShortPlayerStack(index),
                      );
                    },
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

class _ShortPageItem extends StatefulWidget {
  final int index;
  final int currentPage;
  final Widget child;

  const _ShortPageItem({
    super.key,
    required this.index,
    required this.currentPage,
    required this.child,
  });

  @override
  State<_ShortPageItem> createState() => _ShortPageItemState();
}

class _ShortPageItemState extends State<_ShortPageItem>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => (widget.index - widget.currentPage).abs() <= 1;

  @override
  void didUpdateWidget(covariant _ShortPageItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.currentPage != widget.currentPage) {
      updateKeepAlive();
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return widget.child;
  }
}
