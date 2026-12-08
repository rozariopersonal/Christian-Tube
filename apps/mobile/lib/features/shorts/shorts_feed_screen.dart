import 'dart:async';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/models/channel.dart';
import '../../core/models/short.dart';
import '../../core/theme/app_tokens.dart';
import '../../shared/ui/content_filter_bar.dart';
import '../../shared/ui/content_filter_sheet.dart';
import '../../shared/ui/search_chip_button.dart';
import '../auth/auth_service.dart';
import '../channels/channel_service.dart';
import '../curated/services/video_groups_service.dart';
import '../profile/user_service.dart';
import 'players/shorts_player.dart';
import '../../core/services/bottom_bar_visibility_service.dart';
import '../../core/services/user_sync_service.dart';
import 'services/shorts_orchestrator_service.dart';
import 'widgets/my_creations_grid.dart';
import 'widgets/community_shorts_grid.dart';
import 'widgets/empty_community_shorts.dart';
import 'widgets/empty_my_creations.dart';
import 'widgets/fullscreen_shorts_player.dart';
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
  final VideoGroupsService _groupsService = VideoGroupsService();
  late final ScrollController _communityScrollController = ScrollController(
    initialScrollOffset: _savedCommunityScrollOffset,
  );

  ShortsViewTab _activeTab = ShortsViewTab.community;

  // View state: null = Grid View, int = Fullscreen Short Player
  int? _selectedCommunityIndex;
  List<Short>? _selectedCommunityShorts;
  int? _selectedCreationIndex;
  int _playerTargetVersion = 0;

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
      _groupsService.fetchPublicGroups(),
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

  List<FilterChannelOption> get _channelOptions => _shortsFilterChannels
      .map(
        (c) => FilterChannelOption(
          id: c.id,
          name: c.name,
          avatarUrl: c.avatarUrl,
        ),
      )
      .toList(growable: false);

  void _resetScrollForUserFilter() {
    _savedCommunityScrollOffset = 0.0;
    if (_communityScrollController.hasClients) {
      _communityScrollController.jumpTo(0.0);
    }
  }

  List<FilterGroupOption> get _groupOptions => _groupsService.groups
      .where((g) => g.shortCount > 0)
      .map(
        (g) => FilterGroupOption(
          id: g.id,
          name: g.name,
          iconName: g.iconName,
          iconColor: g.iconColor,
        ),
      )
      .toList(growable: false);

  Future<void> _openAddOrSubmit(bool isAdmin) async {
    final target = isAdmin ? '/curated-videos?kind=SHORT' : '/submit-video?kind=SHORT';
    await context.push(target);
    if (mounted) {
      await Future.wait([
        _groupsService.fetchPublicGroups(forceRefresh: true),
        _communityController.fetchShorts(),
      ]);
    }
  }

  Future<void> _openShortsFilterSheet() async {
    final result = await ContentFilterSheet.show(
      context,
      itemNoun: 'Shorts',
      statusOptions: FilterStatusOption.videoAndShortDefaults,
      initialStatus: _communityController.watchStatusFilter,
      channels: _channelOptions,
      initialChannelIds: _communityController.selectedChannelIds,
      groups: _groupOptions,
      initialGroupIds: _communityController.selectedGroupIds,
      onManageChannels: () => context.push('/channels'),
    );
    if (result == null || !mounted) return;
    _resetScrollForUserFilter();
    _communityController.setWatchStatus(result.status);
    await _communityController.setSourceFilters(
      channelIds: result.channelIds,
      groupIds: result.groupIds,
    );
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
      _applyInitialTarget(force: true);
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
      _playerTargetVersion++;
    });
  }

  void _openCreationShortAt(int index) {
    final list = _orchestrator.localShorts;
    if (index < 0 || index >= list.length) return;
    AudioPlayerController.instance.pause();
    setState(() {
      _selectedCreationIndex = index;
      _playerTargetVersion++;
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



  void _applyInitialTarget({bool force = false}) {
    if (_selectedCommunityShorts != null) return;
    if (!force && _selectedCommunityIndex != null) return;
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
    if (_activeTab == ShortsViewTab.myCreations) {
      setState(() {
        _activeTab = ShortsViewTab.community;
      });
      return;
    }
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
    String currentPath = '/shorts';
    try {
      currentPath = GoRouterState.of(context).uri.path;
    } catch (_) {
      // Standalone widget tests may mount ShortsFeedScreen without GoRouter.
    }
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
              _buildModeToggle(context),
              if (_activeTab == ShortsViewTab.community) _buildFilterBar(),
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
                Flexible(
                  child: ListenableBuilder(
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
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.labelMedium?.copyWith(
                              color: tokens.onSurfaceMuted,
                              fontWeight: FontWeight.w600,
                            ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          ListenableBuilder(
            listenable: _authService,
            builder: (context, _) {
              final isAdmin = _authService.isAdmin;
              final collapse =
                  needsCollapsedActions(MediaQuery.sizeOf(context).width);
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: Icon(Icons.add_rounded,
                        color: tokens.onSurface, size: 22),
                    tooltip: isAdmin ? 'Add' : 'New',
                    onPressed: () => _openAddOrSubmit(isAdmin),
                  ),
                  IconButton(
                    icon: Icon(Icons.search, color: tokens.onSurface, size: 22),
                    tooltip: 'Search Shorts',
                    onPressed: () => context.push('/search?filter=shorts'),
                  ),
                  if (!collapse)
                    IconButton(
                      icon: Icon(Icons.refresh,
                          color: tokens.onSurface, size: 22),
                      tooltip: 'Refresh',
                      onPressed: () {
                        if (_activeTab == ShortsViewTab.myCreations) {
                          _orchestrator.fetchCloudCreations();
                        } else {
                          _communityController.fetchShorts();
                        }
                      },
                    )
                  else
                    PopupMenuButton<String>(
                      icon: Icon(Icons.more_vert,
                          color: tokens.onSurface, size: 20),
                      tooltip: 'More',
                      onSelected: (value) {
                        if (value == 'refresh') {
                          if (_activeTab == ShortsViewTab.myCreations) {
                            _orchestrator.fetchCloudCreations();
                          } else {
                            _communityController.fetchShorts();
                          }
                        }
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(
                          value: 'refresh',
                          child: ListTile(
                            leading: Icon(Icons.refresh),
                            title: Text('Refresh'),
                            contentPadding: EdgeInsets.zero,
                          ),
                        ),
                      ],
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildModeToggle(BuildContext context) {
    final tokens = context.tokens;
    return ListenableBuilder(
      listenable: _orchestrator,
      builder: (context, _) {
        final activeJobs = _orchestrator.activeJobsCount;
        final creationsCount = _orchestrator.localShorts.length;
        final badgeCount = activeJobs > 0 ? activeJobs : creationsCount;
        final isCreations = _activeTab == ShortsViewTab.myCreations;

        Widget? trailingBadge;
        if (badgeCount > 0) {
          final isJob = activeJobs > 0;
          final badgeFg = isCreations
              ? tokens.surface
              : (isJob ? Theme.of(context).colorScheme.onPrimary : tokens.onSurface);
          final badgeBg = isCreations
              ? tokens.surface.withValues(alpha: 0.2)
              : (isJob ? tokens.accent : tokens.surface);
          trailingBadge = Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(
              color: badgeBg,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (isJob) ...[
                  Icon(Icons.bolt_rounded, size: 11, color: badgeFg),
                  const SizedBox(width: 2),
                ],
                Text(
                  '$badgeCount',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: badgeFg,
                  ),
                ),
              ],
            ),
          );
        }

        return MaxWidthBox(
          heightFactor: 1.0,
          padding: const EdgeInsets.fromLTRB(16, 2, 16, 6),
          alignment: Alignment.centerLeft,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Container(
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: tokens.surfaceBorder, width: 1),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SearchChipButton(
                    label: 'Feed',
                    selected: _activeTab == ShortsViewTab.community,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    onTap: () {
                      _closeShortPlayer();
                      if (_activeTab != ShortsViewTab.community) {
                        setState(() => _activeTab = ShortsViewTab.community);
                      }
                    },
                  ),
                  const SizedBox(width: 4),
                  SearchChipButton(
                    label: 'Creations',
                    icon: Icons.movie_creation_outlined,
                    trailing: trailingBadge,
                    selected: isCreations,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    onTap: () {
                      _closeShortPlayer();
                      if (!isCreations) {
                        setState(() => _activeTab = ShortsViewTab.myCreations);
                        _orchestrator.fetchCloudCreations();
                      }
                    },
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildFilterBar() {
    return ListenableBuilder(
      listenable: Listenable.merge([
        _communityController,
        _groupsService,
        _orchestrator,
        UserSyncService.instance,
        UserService(),
      ]),
      builder: (context, _) {
        final userService = UserService();
        final freq = <String, int>{};
        final seenIds = <String>{};
        for (final s in _communityController.displayShorts) {
          if (!seenIds.add(s.id) || s.channelId.isEmpty) continue;
          final dur = s.durationSeconds > 0 ? s.durationSeconds : null;
          final engaged = userService.isWatched(
                s.id,
                duration: s.duration,
                durationSeconds: dur,
              ) ||
              userService.progressFraction(
                    s.id,
                    duration: s.duration,
                    durationSeconds: dur,
                  ) >
                  0;
          if (engaged) {
            freq[s.channelId] = (freq[s.channelId] ?? 0) + 1;
          }
        }
        final topChannels = rankFrequentChannels(_channelOptions, freq);
        final selectedIds = _communityController.selectedChannelIds;
        final selectedGroups = _communityController.selectedGroupIds;
        final watchStatus = _communityController.watchStatusFilter;
        final favouriteOnly = _communityController.favouriteOnly;
        final activeFilterCount = selectedIds.length +
            selectedGroups.length +
            (watchStatus != 'all' ? 1 : 0);

        return ContentFilterBar(
          activeFilterCount: activeFilterCount,
          onOpenFilters: _openShortsFilterSheet,
          isAllSelected: !favouriteOnly && activeFilterCount == 0,
          onSelectAll: () {
            _resetScrollForUserFilter();
            _communityController.resetFilters();
          },
          quickChips: [
            FilterQuickChip(
              id: 'favourite',
              label: 'Favourite',
              icon: favouriteOnly
                  ? Icons.favorite_rounded
                  : Icons.favorite_border_rounded,
              selected: favouriteOnly,
              onTap: () {
                _resetScrollForUserFilter();
                _communityController.setFavouriteOnly(!favouriteOnly);
              },
            ),
          ],
          groups: _groupOptions,
          selectedGroupIds: selectedGroups,
          onToggleGroup: (groupId) {
            _resetScrollForUserFilter();
            final next = Set<String>.from(selectedGroups);
            if (!next.add(groupId)) {
              next.remove(groupId);
            }
            _communityController.setGroupFilter(next);
          },
          frequentChannels: topChannels,
          selectedChannelIds: selectedIds,
          onToggleChannel: (channelId) {
            _resetScrollForUserFilter();
            final next = Set<String>.from(selectedIds);
            if (!next.add(channelId)) {
              next.remove(channelId);
            }
            _communityController.setChannelFilter(next);
          },
        );
      },
    );
  }

  Widget _buildCommunityFeed(bool isTabVisible) {
    return ListenableBuilder(
      listenable: Listenable.merge([
        _communityController,
        UserSyncService.instance,
        UserService(),
      ]),
      builder: (context, _) {
        if (_communityController.isLoading) {
          return Center(
            child: CircularProgressIndicator(color: context.accent),
          );
        }

        final isUnfiltered = _communityController.selectedChannelIds.isEmpty &&
            !_communityController.favouriteOnly &&
            _communityController.watchStatusFilter == 'all';
        if (_communityController.displayShorts.isEmpty && isUnfiltered) {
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
            onResetFilters: () {
              _resetScrollForUserFilter();
              _communityController.resetFilters();
            },
          );
        } else {
          currentView = FullscreenShortsPlayer(
            shorts: _selectedCommunityShorts ?? _communityController.filteredShorts,
            initialIndex: _selectedCommunityIndex!,
            targetVersion: _playerTargetVersion,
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
            targetVersion: _playerTargetVersion,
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
