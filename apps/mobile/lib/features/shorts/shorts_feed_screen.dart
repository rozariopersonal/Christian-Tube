import 'dart:async';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/models/channel.dart';
import '../../core/models/short.dart';
import '../../core/theme/app_tokens.dart';
import '../auth/auth_service.dart';
import '../channels/channel_service.dart';
import 'players/shorts_player.dart';
import '../search/shorts_search_delegate.dart';
import '../../core/services/bottom_bar_visibility_service.dart';
import '../../core/services/user_sync_service.dart';
import 'services/shorts_orchestrator_service.dart';
import 'widgets/my_creations_grid.dart';
import 'widgets/community_shorts_grid.dart';
import 'widgets/empty_community_shorts.dart';
import 'widgets/empty_my_creations.dart';
import 'widgets/fullscreen_shorts_player.dart';
import 'widgets/shorts_filter_bar.dart';
import 'widgets/shorts_channel_filter_sheet.dart';
import 'services/shorts_dialog_service.dart';
import 'services/community_shorts_controller.dart';
import '../audio/controllers/audio_player_controller.dart';

enum ShortsViewTab {
  community,
  myCreations,
}

class ShortsFeedScreen extends StatefulWidget {
  final String? initialShortId;
  final int? initialIndex;
  final List<Short>? initialShorts;
  final AuthService? authService;
  final ChannelService? channelService;
  final CommunityShortsController? communityController;

  const ShortsFeedScreen({
    super.key,
    this.initialShortId,
    this.initialIndex,
    this.initialShorts,
    this.authService,
    this.channelService,
    this.communityController,
  });

  @override
  State<ShortsFeedScreen> createState() => _ShortsFeedScreenState();
}

class _ShortsFeedScreenState extends State<ShortsFeedScreen> {
  final ShortsOrchestratorService _orchestrator = ShortsOrchestratorService();
  late final ChannelService _channelService =
      widget.channelService ?? ChannelService();
  late final AuthService _authService = widget.authService ?? AuthService();
  static double _savedCommunityScrollOffset = 0.0;

  late final CommunityShortsController _communityController;
  late final ScrollController _communityScrollController = ScrollController(
    initialScrollOffset: _savedCommunityScrollOffset,
  );

  ShortsViewTab _activeTab = ShortsViewTab.community;

  // View state: null = Grid View, int = Fullscreen Short Player
  int? _selectedCommunityIndex;
  List<Short>? _selectedCommunityShorts;
  int? _selectedCreationIndex;

  StreamSubscription<void>? _shortsResetSub;
  bool _hasFetchedInitialShorts = false;

  @override
  void initState() {
    super.initState();
    _communityController = widget.communityController ??
        CommunityShortsController(
          subscribedChannelIds: _subscribedShortsChannelIds,
        );

    if (widget.initialShorts != null && widget.initialShorts!.isNotEmpty) {
      _selectedCommunityShorts = List<Short>.unmodifiable(widget.initialShorts!);
      _selectedCommunityIndex = (widget.initialIndex ?? 0)
          .clamp(0, widget.initialShorts!.length - 1);
      AudioPlayerController.instance.pause();
    }

    final bool waitingForInitialSubs = _authService.isAuthenticated &&
        _channelService.subscribedChannelIds.isEmpty;

    if (!waitingForInitialSubs) {
      _hasFetchedInitialShorts = true;
      _communityController.fetchShorts().then((_) {
        if (mounted) _applyInitialTarget();
      });
    }

    _loadChannelContext().then((_) {
      if (waitingForInitialSubs && mounted) {
        _applyInitialTarget();
      }
    });

    _channelService.addListener(_onChannelContextChanged);
    _orchestrator.fetchCloudCreations();
    _communityScrollController.addListener(_onCommunityScroll);

    // Reset to grid when the Shorts bottom-nav tab is re-tapped
    _shortsResetSub = BottomBarVisibilityService.instance.onShortsResetRequested
        .listen((_) => _handleTabReset());
  }

  Future<void> _loadChannelContext() async {
    await Future.wait([
      _channelService.loadSubscriptions(),
      _channelService.fetchChannels(),
    ]);
    if (!mounted) return;
    await _pushSubscriptionContext();
    if (!_hasFetchedInitialShorts) {
      _hasFetchedInitialShorts = true;
      await _communityController.fetchShorts();
    }
  }

  Set<String> get _subscribedShortsChannelIds {
    final allSubs = _channelService.subscribedChannelIds;
    final channels = _channelService.channels;

    if (allSubs.isEmpty) return const {};

    if (channels.isNotEmpty) {
      final shortsChannelsSet =
          channels.where((c) => c.hasShorts).map((c) => c.id).toSet();
      return allSubs.intersection(shortsChannelsSet);
    }
    return allSubs;
  }

  List<Channel> get _shortsFilterChannels {
    final eligibleIds = _subscribedShortsChannelIds;
    return _channelService.shortsChannels
        .where((channel) => eligibleIds.contains(channel.id))
        .toList();
  }

  Future<void> _openShortsChannelFilter() async {
    final selectedIds = await ShortsChannelFilterSheet.show(
      context,
      channels: _shortsFilterChannels,
      selectedChannelIds: _communityController.selectedChannelIds,
    );
    if (selectedIds == null || !mounted) return;
    await _communityController.setChannelFilter(selectedIds);
  }

  void _onChannelContextChanged() {
    _pushSubscriptionContext();
  }

  Future<void> _pushSubscriptionContext() async {
    if (!mounted) return;
    await _communityController.updateSubscriptionContext(
      subscribedChannelIds: _subscribedShortsChannelIds,
    );
  }

  @override
  void didUpdateWidget(ShortsFeedScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if ((widget.initialShortId != null &&
            widget.initialShortId != oldWidget.initialShortId) ||
        (widget.initialIndex != null &&
            widget.initialIndex != oldWidget.initialIndex)) {
      _applyInitialTarget();
    }
  }

  void _openCommunityShortAt(int index) {
    final shorts = _communityController.filteredShorts;
    if (index < 0 || index >= shorts.length) return;
    if (_communityScrollController.hasClients) {
      _savedCommunityScrollOffset = _communityScrollController.offset;
    }
    AudioPlayerController.instance.pause();
    setState(() {
      _selectedCommunityShorts = null;
      _selectedCommunityIndex = index;
    });
  }

  void _openCreationShortAt(int index) {
    final list = _orchestrator.localShorts;
    if (index < 0 || index >= list.length) return;
    AudioPlayerController.instance.pause();
    setState(() {
      _selectedCreationIndex = index;
    });
  }

  void _closeShortPlayer() {
    stopAllPlatformShorts();
    BottomBarVisibilityService.instance.setShortPlaying(false);
    if (widget.initialShorts != null &&
        widget.initialShorts!.isNotEmpty &&
        mounted) {
      final router = GoRouter.maybeOf(context);
      if (router != null && router.canPop()) {
        router.pop();
        return;
      }
    }
    if (mounted) {
      setState(() {
        _selectedCommunityIndex = null;
        _selectedCommunityShorts = null;
        _selectedCreationIndex = null;
      });
      final targetOffset = _savedCommunityScrollOffset;
      if (targetOffset > 0) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _communityScrollController.hasClients) {
            final max = _communityScrollController.position.maxScrollExtent;
            _communityScrollController.jumpTo(targetOffset.clamp(0.0, max));
          }
        });
      }
    }
  }



  void _applyInitialTarget() {
    if (_selectedCommunityShorts != null) return;
    if (_communityController.shorts.isEmpty) return;
    int target = -1;
    if (widget.initialShortId != null && widget.initialShortId!.isNotEmpty) {
      final idx = _communityController.shorts.indexWhere(
        (s) =>
            s.id == widget.initialShortId ||
            s.sourceVideoId == widget.initialShortId,
      );
      if (idx != -1) target = idx;
    }
    if (target == -1 &&
        widget.initialIndex != null &&
        widget.initialIndex! >= 0 &&
        widget.initialIndex! < _communityController.shorts.length) {
      target = widget.initialIndex!;
    }
    if (target >= 0) {
      _openCommunityShortAt(target);
    }
  }

  @override
  void dispose() {
    _shortsResetSub?.cancel();
    _channelService.removeListener(_onChannelContextChanged);
    stopAllPlatformShorts();
    BottomBarVisibilityService.instance.setShortPlaying(false);
    _communityScrollController.removeListener(_onCommunityScroll);
    _communityScrollController.dispose();
    if (widget.communityController == null) {
      _communityController.dispose();
    }
    super.dispose();
  }

  void _handleTabReset() {
    if (!mounted) return;
    _closeShortPlayer();
    if (_activeTab == ShortsViewTab.community &&
        _communityScrollController.hasClients &&
        _communityScrollController.offset > 0) {
      _communityScrollController.animateTo(
        0,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOut,
      );
    }
  }

  void _onCommunityScroll() {
    if (_communityScrollController.hasClients &&
        _communityScrollController.position.pixels >=
            _communityScrollController.position.maxScrollExtent - 400) {
      _communityController.loadMoreShorts();
    }
  }

  @override
  Widget build(BuildContext context) {
    final String currentPath = GoRouterState.of(context).uri.path;
    final bool isShortsTabActive = currentPath.startsWith('/shorts');
    final modalRoute = ModalRoute.of(context);
    final bool isRouteCurrent = modalRoute?.isCurrent ?? true;
    final bool isTabVisible = isShortsTabActive && isRouteCurrent;

    if (!isTabVisible) {
      stopAllPlatformShorts();
    }

    final bool isPlayerOpen =
        _selectedCommunityIndex != null || _selectedCreationIndex != null;

    // When full-screen short player is open, intercept back to close to grid.
    // When on the grid, allow back to bubble up to ShellBackHandler.
    return PopScope(
      canPop: !isPlayerOpen,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (isPlayerOpen) {
          _closeShortPlayer();
        }
      },
      child: Scaffold(
        backgroundColor: context.tokens.background,
        body: Column(
          children: [
            if (!isPlayerOpen) ...[
              _buildTopBar(context),
              _buildFilterBar(),
            ],
            Expanded(
              child: _activeTab == ShortsViewTab.community
                  ? _buildCommunityFeed(isTabVisible)
                  : _buildMyCreationsFeed(isTabVisible),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTopBar(BuildContext context) {
    final tokens = context.tokens;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        MediaQuery.paddingOf(context).top + 8,
        8,
        4,
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  'Shorts',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: tokens.onSurface,
                        fontWeight: FontWeight.w700,
                      ),
                ),
                const SizedBox(width: 8),
                ListenableBuilder(
                  listenable: Listenable.merge([
                    _communityController,
                    _orchestrator,
                    UserSyncService.instance,
                  ]),
                  builder: (context, _) {
                    final String countLabel =
                        _activeTab == ShortsViewTab.myCreations
                            ? '${_orchestrator.localShorts.length} ${_orchestrator.localShorts.length == 1 ? 'Creation' : 'Creations'}'
                            : '${_communityController.filteredShorts.length} Shorts';
                    return Text(
                      countLabel,
                      style: Theme.of(context).textTheme.labelMedium?.copyWith(
                            color: tokens.onSurfaceMuted,
                            fontWeight: FontWeight.w600,
                          ),
                    );
                  },
                ),
              ],
            ),
          ),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                icon: Icon(Icons.search, color: tokens.onSurface, size: 22),
                tooltip: 'Search Shorts',
                onPressed: () async {
                  final selectedShort = await showSearch<Short?>(
                    context: context,
                    delegate: ShortsSearchDelegate(),
                  );
                  if (selectedShort != null && mounted) {
                    setState(() {
                      _activeTab = ShortsViewTab.community;
                    });
                    final idx = _communityController.shorts
                        .indexWhere((s) => s.id == selectedShort.id);
                    if (idx != -1) {
                      _openCommunityShortAt(idx);
                    } else {
                      _communityController
                          .insertShortAtBeginning(selectedShort);
                      _openCommunityShortAt(0);
                    }
                  }
                },
              ),
              IconButton(
                icon: Icon(Icons.refresh, color: tokens.onSurface, size: 22),
                tooltip: 'Refresh',
                onPressed: () {
                  if (_activeTab == ShortsViewTab.myCreations) {
                    _orchestrator.fetchCloudCreations();
                  } else {
                    _communityController.fetchShorts();
                  }
                },
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildFilterBar() {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: ListenableBuilder(
        listenable: Listenable.merge([
          _communityController,
          _orchestrator,
          UserSyncService.instance,
        ]),
        builder: (context, _) {
          return ShortsFilterBar(
            isMyCreationsSelected: _activeTab == ShortsViewTab.myCreations,
            myCreationsCount: _orchestrator.localShorts.length,
            activeCreationJobs: _orchestrator.activeJobsCount,
            onMyCreationsTap: () {
              _closeShortPlayer();
              if (_activeTab == ShortsViewTab.myCreations) {
                setState(() {
                  _activeTab = ShortsViewTab.community;
                });
              } else {
                setState(() {
                  _activeTab = ShortsViewTab.myCreations;
                });
                _orchestrator.fetchCloudCreations();
              }
            },
            favouriteOnly: _communityController.favouriteOnly,
            onFavouriteOnlyChanged: (value) {
              if (_activeTab != ShortsViewTab.community) {
                setState(() {
                  _activeTab = ShortsViewTab.community;
                });
              }
              _communityController.setFavouriteOnly(value);
            },
            filterChannels: _shortsFilterChannels,
            selectedChannelIds: _communityController.selectedChannelIds,
            onChannelFilterTap: () {
              if (_activeTab != ShortsViewTab.community) {
                setState(() {
                  _activeTab = ShortsViewTab.community;
                });
              }
              _openShortsChannelFilter();
            },
            watchStatusFilter: _communityController.watchStatusFilter,
            onWatchStatusChanged: (status) {
              if (_activeTab != ShortsViewTab.community) {
                setState(() {
                  _activeTab = ShortsViewTab.community;
                });
              }
              _communityController.setWatchStatusFilter(status);
            },
          );
        },
      ),
    );
  }

  Widget _buildCommunityFeed(bool isTabVisible) {
    return ListenableBuilder(
      listenable: Listenable.merge([_communityController, UserSyncService.instance]),
      builder: (context, _) {
        if (_communityController.isLoading) {
          return Center(
            child: CircularProgressIndicator(color: context.accent),
          );
        }

        if (_communityController.displayShorts.isEmpty &&
            _communityController.selectedChannelIds.isEmpty) {
          return EmptyCommunityShorts(
            onRefresh: _communityController.fetchShorts,
          );
        }

        final Widget currentView;
        if (_selectedCommunityIndex == null) {
          currentView = CommunityShortsGrid(
            allShorts: _communityController.displayShorts,
            filteredShorts: _communityController.filteredShorts,
            scrollController: _communityScrollController,
            onRefresh: _communityController.fetchShorts,
            isLoadingMore: _communityController.isLoadingMore,
            onShortTap: _openCommunityShortAt,
            filterChannels: _shortsFilterChannels,
            selectedChannelIds: _communityController.selectedChannelIds,
            onChannelFilterTap: _openShortsChannelFilter,
            favouriteOnly: _communityController.favouriteOnly,
            onFavouriteOnlyChanged: _communityController.setFavouriteOnly,
            watchStatusFilter: _communityController.watchStatusFilter,
            onWatchStatusChanged: _communityController.setWatchStatusFilter,
            showFilterBar: false,
          );
        } else {
          currentView = FullscreenShortsPlayer(
            shorts: _selectedCommunityShorts ?? _communityController.filteredShorts,
            initialIndex: _selectedCommunityIndex!,
            onClose: _closeShortPlayer,
            onLoadMore: _selectedCommunityShorts == null
                ? _communityController.loadMoreShorts
                : null,
            isVisible: isTabVisible,
          );
        }

        return AnimatedSwitcher(
          duration: const Duration(milliseconds: 300),
          child: KeyedSubtree(
            key: ValueKey(_selectedCommunityIndex == null ? 'grid' : 'player'),
            child: currentView,
          ),
        );
      },
    );
  }

  Widget _buildMyCreationsFeed(bool isTabVisible) {
    return ListenableBuilder(
      listenable: _orchestrator,
      builder: (context, _) {
        final items = _orchestrator.localShorts;

        if (items.isEmpty) {
          return const EmptyMyCreations();
        }

        final Widget currentView;
        if (_selectedCreationIndex == null) {
          currentView = MyCreationsGrid(
            items: items,
            onRefresh: () async {
              _orchestrator.fetchCloudCreations();
              await Future.delayed(const Duration(milliseconds: 800));
            },
            onShortTap: _openCreationShortAt,
            onDeleteTap: (item) => ShortsDialogService.confirmDeleteCreation(
                context, item, _orchestrator),
            showHeader: false,
          );
        } else {
          currentView = FullscreenShortsPlayer(
            localItems: items,
            initialIndex: _selectedCreationIndex!,
            onClose: _closeShortPlayer,
            orchestrator: _orchestrator,
            isVisible: isTabVisible,
          );
        }

        return AnimatedSwitcher(
          duration: const Duration(milliseconds: 300),
          child: KeyedSubtree(
            key: ValueKey(_selectedCreationIndex == null ? 'grid' : 'player'),
            child: currentView,
          ),
        );
      },
    );
  }
}
