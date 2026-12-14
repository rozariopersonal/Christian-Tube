import 'dart:async';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/analytics/analytics_service.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/models/channel.dart';
import '../../core/models/short.dart';
import '../../core/theme/app_tokens.dart';
import '../../shared/ui/content_filter_bar.dart';
import '../../shared/ui/content_filter_sheet.dart';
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
  final ShortsOrchestratorService? orchestrator;

  const ShortsFeedScreen({
    super.key,
    this.initialShortId,
    this.initialIndex,
    this.initialShorts,
    this.authService,
    this.channelService,
    this.communityController,
    this.orchestrator,
  });

  @override
  State<ShortsFeedScreen> createState() => _ShortsFeedScreenState();
}

class _ShortsFeedScreenState extends State<ShortsFeedScreen> {
  late final ShortsOrchestratorService _orchestrator =
      widget.orchestrator ?? ShortsOrchestratorService();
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
    _orchestrator.addListener(_onOrchestratorChanged);
    _orchestrator.fetchCloudCreations();
    _communityScrollController.addListener(_onCommunityScroll);

    // Reset to grid when the Shorts bottom-nav tab is re-tapped
    _shortsResetSub = BottomBarVisibilityService.instance.onShortsResetRequested
        .listen((_) => _handleTabReset());
  }

  void _onOrchestratorChanged() {
    if (!mounted) return;
    if (_orchestrator.localShorts.isEmpty &&
        _activeTab == ShortsViewTab.myCreations) {
      setState(() {
        _activeTab = ShortsViewTab.community;
        _selectedCreationIndex = null;
      });
    }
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
    AnalyticsService.instance.trackFeatureAction(
      'shorts',
      'short_swipe',
      metadata: {'shortId': shorts[index].id},
    );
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
    final item = list[index];
    if (!item.isPlayable) {
      ShortsDialogService.showContributionDetailsSheet(
        context,
        item,
        _orchestrator,
      );
      return;
    }
    final playableItems = list.where((i) => i.isPlayable).toList();
    final playableIndex = playableItems.indexWhere((i) => i.id == item.id);
    AudioPlayerController.instance.pause();
    setState(() {
      _selectedCreationIndex = playableIndex >= 0 ? playableIndex : 0;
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
    _orchestrator.removeListener(_onOrchestratorChanged);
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

    return ListenableBuilder(
      listenable: _orchestrator,
      builder: (context, _) {
        final hasContributions = _orchestrator.localShorts.isNotEmpty;
        final ShortsViewTab effectiveTab =
            hasContributions ? _activeTab : ShortsViewTab.community;
        final bool isPlayerOpen = _selectedCommunityIndex != null ||
            (_selectedCreationIndex != null && hasContributions);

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
                  _buildTopBar(context, effectiveTab),
                  if (effectiveTab == ShortsViewTab.community) _buildFilterBar(),
                ],
                Expanded(
                  child: effectiveTab == ShortsViewTab.community
                      ? _buildCommunityFeed(isTabVisible)
                      : _buildMyCreationsFeed(isTabVisible),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildTopBar(BuildContext context, ShortsViewTab effectiveTab) {
    final tokens = context.tokens;
    final width = MediaQuery.sizeOf(context).width;
    final collapse = needsCollapsedActions(width);

    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        MediaQuery.paddingOf(context).top + 8,
        8,
        4,
      ),
      child: Row(
        children: [
          Expanded(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final scaledMinWidth =
                    MediaQuery.textScalerOf(context).scale(130);
                final showCount = constraints.maxWidth >= scaledMinWidth;
                return Row(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Flexible(
                      flex: 2,
                      child: Text(
                        'Shorts',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                              color: tokens.onSurface,
                              fontWeight: FontWeight.w700,
                            ),
                      ),
                    ),
                    if (showCount) ...[
                      const SizedBox(width: 8),
                      Flexible(
                        flex: 1,
                        child: ListenableBuilder(
                          listenable: Listenable.merge([
                            _communityController,
                            _orchestrator,
                            UserSyncService.instance,
                          ]),
                          builder: (context, _) {
                            final count = effectiveTab ==
                                    ShortsViewTab.myCreations
                                ? _orchestrator.localShorts.length
                                : _communityController.filteredShorts.length;
                            final String countLabel =
                                effectiveTab == ShortsViewTab.myCreations
                                    ? '$count ${count == 1 ? 'Contribution' : 'Contributions'}'
                                    : '$count Shorts';
                            return Text(
                              countLabel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context)
                                  .textTheme
                                  .labelMedium
                                  ?.copyWith(
                                    color: tokens.onSurfaceMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                            );
                          },
                        ),
                      ),
                    ],
                  ],
                );
              },
            ),
          ),
          const SizedBox(width: 4),
          ListenableBuilder(
            listenable: Listenable.merge([_authService, _orchestrator]),
            builder: (context, _) {
              final hasContributions = _orchestrator.localShorts.isNotEmpty;
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (hasContributions) ...[
                    _buildContributionsPill(
                      context,
                      isActive: effectiveTab == ShortsViewTab.myCreations,
                      collapse: collapse,
                    ),
                    const SizedBox(width: 4),
                  ],
                  IconButton(
                    icon: Icon(Icons.search, color: tokens.onSurface, size: 22),
                    tooltip: 'Search Shorts',
                    padding: const EdgeInsets.all(8),
                    constraints: collapse
                        ? const BoxConstraints(minWidth: 40, minHeight: 40)
                        : null,
                    onPressed: () => context.push('/search?filter=shorts'),
                  ),
                  if (!collapse)
                    IconButton(
                      icon: Icon(
                        Icons.refresh,
                        color: tokens.onSurface,
                        size: 22,
                      ),
                      tooltip: 'Refresh',
                      onPressed: () {
                        if (effectiveTab == ShortsViewTab.myCreations) {
                          _orchestrator.fetchCloudCreations();
                        } else {
                          _communityController.fetchShorts();
                        }
                      },
                    )
                  else
                    PopupMenuButton<String>(
                      icon: Icon(
                        Icons.more_vert,
                        color: tokens.onSurface,
                        size: 20,
                      ),
                      tooltip: 'More',
                      padding: const EdgeInsets.all(8),
                      constraints: const BoxConstraints(
                        minWidth: 40,
                        minHeight: 40,
                      ),
                      onSelected: (value) {
                        if (value == 'refresh') {
                          if (effectiveTab == ShortsViewTab.myCreations) {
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

  Widget _buildContributionsPill(
    BuildContext context, {
    required bool isActive,
    required bool collapse,
  }) {
    final tokens = context.tokens;
    final onPrimary = Theme.of(context).colorScheme.onPrimary;
    final bgColor = isActive ? context.accent : tokens.surfaceVariant;
    final fgColor = isActive ? onPrimary : tokens.onSurface;
    final borderColor = isActive ? context.accent : tokens.surfaceBorder;
    final count = _orchestrator.localShorts.length;

    return Semantics(
      button: true,
      selected: isActive,
      label: 'Contributions',
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: collapse ? 140 : 200),
        child: Material(
          color: bgColor,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: BorderSide(color: borderColor, width: 1),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () {
              setState(() {
                _selectedCommunityIndex = null;
                _selectedCommunityShorts = null;
                _selectedCreationIndex = null;
                if (_activeTab == ShortsViewTab.myCreations) {
                  _activeTab = ShortsViewTab.community;
                } else {
                  _activeTab = ShortsViewTab.myCreations;
                  _orchestrator.fetchCloudCreations();
                }
              });
            },
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: collapse ? 10 : 12,
                vertical: 6,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.movie_creation_outlined,
                    size: 14,
                    color: fgColor,
                  ),
                  const SizedBox(width: 5),
                  Flexible(
                    child: Text(
                      'Contributions',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: isActive ? FontWeight.w700 : FontWeight.w600,
                        color: fgColor,
                      ),
                    ),
                  ),
                  if (count > 0) ...[
                    const SizedBox(width: 5),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 5,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: isActive
                            ? onPrimary.withValues(alpha: 0.2)
                            : tokens.surface,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '$count',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: fgColor,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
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
            shorts:
                _selectedCommunityShorts ?? _communityController.filteredShorts,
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
    final items = _orchestrator.localShorts;

    if (items.isEmpty) {
      return const EmptyMyCreations();
    }

    final playableItems = items.where((i) => i.isPlayable).toList();

    final Widget currentView;
    if (_selectedCreationIndex == null || playableItems.isEmpty) {
      currentView = MyCreationsGrid(
        items: items,
        onRefresh: () async {
          await _orchestrator.fetchCloudCreations();
        },
        onShortTap: _openCreationShortAt,
        onDeleteTap: (item) => ShortsDialogService.confirmDeleteCreation(
          context,
          item,
          _orchestrator,
        ),
        onBackToShorts: () {
          setState(() {
            _activeTab = ShortsViewTab.community;
            _selectedCreationIndex = null;
          });
        },
        showHeader: true,
      );
    } else {
      currentView = FullscreenShortsPlayer(
        localItems: playableItems,
        initialIndex: _selectedCreationIndex!.clamp(0, playableItems.length - 1),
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
  }
}
