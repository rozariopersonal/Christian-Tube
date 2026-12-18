import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/app_tokens.dart';
import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/models/video.dart';
import '../../core/services/user_sync_service.dart';
import '../../shared/ui/ai_search_icon.dart';
import '../../shared/ui/content_filter_bar.dart';
import '../../shared/ui/content_filter_sheet.dart';
import '../../shared/ui/sync_avatar_button.dart';
import '../../shared/ui/video_card.dart';
import '../auth/auth_service.dart';
import '../channels/channel_ranking.dart';
import '../channels/channel_service.dart';
import '../curated/services/video_groups_service.dart';
import '../discovery/controllers/feature_discovery_controller.dart';
import '../discovery/widgets/discover_feature_card.dart';
import '../help/controllers/help_tour_controller.dart';
import '../help/services/tour_target_registry.dart';
import '../playlists/services/watch_later_service.dart';
import '../profile/user_service.dart';
import '../../features/notifications/services/notifications_feed_service.dart';
import 'video_service.dart';

class VideoFeedScreen extends StatefulWidget {
  final AuthService? authService;
  final VideoService? videoService;
  final ChannelService? channelService;
  final WatchLaterService? watchLaterService;
  final FeatureDiscoveryController? discoveryController;
  final NotificationsFeedService? notificationsFeedService;

  const VideoFeedScreen({
    super.key,
    this.authService,
    this.videoService,
    this.channelService,
    this.watchLaterService,
    this.discoveryController,
    this.notificationsFeedService,
  });

  @override
  State<VideoFeedScreen> createState() => _VideoFeedScreenState();
}

class _VideoFeedScreenState extends State<VideoFeedScreen> {
  static double _savedScrollOffset = 0.0;
  static const double _headerVisualSize = 30.0;
  static const double _headerIconSize = 27.0;
  static const _headerActionConstraints = BoxConstraints(minWidth: kMinInteractiveDimension, minHeight: kMinInteractiveDimension);

  late final VideoService _videoService = widget.videoService ?? VideoService();
  late final ChannelService _channelService =
      widget.channelService ?? ChannelService();
  late final AuthService _authService = widget.authService ?? AuthService();
  late final WatchLaterService _watchLater =
      widget.watchLaterService ?? WatchLaterService.instance;
  bool get _showingSavedVideos =>
      _videoService.favouriteOnly || _videoService.watchLaterOnly;
  final VideoGroupsService _groupsService = VideoGroupsService();
  late final NotificationsFeedService _notifications =
      widget.notificationsFeedService ?? NotificationsFeedService.instance;
  late final FeatureDiscoveryController _discoveryController =
      widget.discoveryController ?? FeatureDiscoveryController();
  late final bool _ownsDiscoveryController =
      widget.discoveryController == null;

  late final ScrollController _scrollController = ScrollController(
    initialScrollOffset: _savedScrollOffset,
  );

  @override
  void initState() {
    super.initState();
    _channelService.addListener(_onChannelsChanged);
    _loadInitialFeed();
    _discoveryController.load('feed');
    _scrollController.addListener(_onScroll);
  }

  void _onChannelsChanged() {
    _videoService.updateSubscribedChannelIds(
      _channelService.subscribedChannelIds,
      triggerRefresh: true,
    );
  }

  Future<void> _loadInitialFeed() async {
    await Future.wait([
      _channelService.loadSubscriptions(),
      _channelService.fetchChannels(),
      _groupsService.fetchPublicGroups(),
    ]);
    _videoService.updateSubscribedChannelIds(
      _channelService.subscribedChannelIds,
      triggerRefresh: true,
    );
  }

  void _onScroll() {
    if (_scrollController.hasClients) {
      _savedScrollOffset = _scrollController.offset;
    }
    if (_showingSavedVideos) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 400) {
      _videoService.fetchVideos();
    }
  }

  void _resetScrollForUserFilter() {
    _savedScrollOffset = 0.0;
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(0.0);
    }
  }

  @override
  void dispose() {
    _channelService.removeListener(_onChannelsChanged);
    if (_ownsDiscoveryController) {
      _discoveryController.dispose();
    }
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _openFilterSheet(
    List<FilterChannelOption> channels,
    List<FilterGroupOption> groups,
  ) async {
    final result = await ContentFilterSheet.show(
      context,
      itemNoun: 'Videos',
      statusOptions: FilterStatusOption.videoAndShortDefaults,
      initialStatus: _videoService.watchStatus,
      channels: channels,
      initialChannelIds: _videoService.selectedChannelIds,
      groups: groups,
      initialGroupIds: _videoService.selectedGroupIds,
      onManageChannels: () => context.push('/channels'),
    );
    if (result == null || !mounted) return;
    _resetScrollForUserFilter();
    _videoService.setViewFilters(
      watchStatus: result.status,
      channelIds: result.channelIds,
      groupIds: result.groupIds,
    );
  }

  List<Video> _applyStatusFilter(List<Video> raw, String watchStatus) {
    final userService = UserService();
    switch (watchStatus) {
      case 'watched':
        return raw
            .where((v) => userService.isWatched(v.id, duration: v.duration))
            .toList();
      case 'unwatched':
        return raw
            .where((v) => !userService.isWatched(v.id, duration: v.duration))
            .toList();
      case 'in_progress':
        return raw
            .where((v) =>
                userService.progressFraction(v.id, duration: v.duration) > 0 &&
                !userService.isWatched(v.id, duration: v.duration))
            .toList();
      default:
        return raw;
    }
  }

  Widget _notificationBadge(Widget icon) => ListenableBuilder(
        listenable: _notifications,
        builder: (context, _) {
          final newCount = _notifications.unseenCount;
          return Badge.count(
            count: newCount,
            isLabelVisible: newCount > 0,
            child: icon,
          );
        },
      );

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: Listenable.merge([
        _videoService,
        _watchLater,
        UserService(),
        _channelService,
        _groupsService,
        _authService,
        _discoveryController,
        HelpTourController.instance,
        UserSyncService.instance,
        ChannelRanking.changes,
      ]),
      builder: (context, _) {
        final videos = _videoService.videos;
        final favouriteOnly = _videoService.favouriteOnly;
        final watchLaterOnly = _videoService.watchLaterOnly;
        final watchStatus = _videoService.watchStatus;
        final selectedChannelIds = _videoService.selectedChannelIds;
        final selectedGroupIds = _videoService.selectedGroupIds;
        final userService = UserService();
        final favouriteIds = userService.favouriteVideoIds;
        final favouriteById = <String, Video>{};
        for (final video in userService.getFavouriteVideoSnapshots()) {
          if (video.id.isNotEmpty &&
              video.type != 'SHORT' &&
              video.title.isNotEmpty) {
            favouriteById[video.id] = video;
          }
        }
        for (final video in videos) {
          if (favouriteIds.contains(video.id) && video.type != 'SHORT') {
            favouriteById[video.id] = video;
          }
        }
        final Iterable<Video> candidates = switch ((favouriteOnly, watchLaterOnly, watchStatus)) {
          (true, _, _) => favouriteById.values,
          (_, true, _) => _watchLater.videos,
          (_, _, 'in_progress') => <String, Video>{
              for (final video in userService.history) video.id: video,
              for (final video in videos) video.id: video,
            }.values,
          _ => videos,
        };
        final baseVideos = _showingSavedVideos || watchStatus == 'in_progress'
            ? candidates.where((v) =>
                    v.type != 'SHORT' &&
                    ((selectedChannelIds.isEmpty && selectedGroupIds.isEmpty) ||
                        selectedChannelIds.contains(v.channelId) ||
                        selectedGroupIds.contains(v.groupId)))
                .toList(growable: false)
            : videos;
        final displayVideos = _applyStatusFilter(baseVideos, watchStatus);
        final subscribedIds = _channelService.subscribedChannelIds;
        final subscribedChannels = ChannelRanking.current().channels(
          _channelService.channels.where((c) => subscribedIds.contains(c.id)),
        );

        final channelOptions = subscribedChannels
            .map(
              (c) => FilterChannelOption(
                id: c.id,
                name: c.name,
                avatarUrl: c.avatarUrl,
              ),
            )
            .toList(growable: false);
        final topChannels = channelOptions.take(3).toList(growable: false);
        final groupOptions = _groupsService.groups
            .where((g) => g.videoCount > 0)
            .map(
              (g) => FilterGroupOption(
                id: g.id,
                name: g.name,
                iconName: g.iconName,
                iconColor: g.iconColor,
              ),
            )
            .toList(growable: false);
        final activeFilterCount = selectedChannelIds.length +
            selectedGroupIds.length +
            (watchStatus != 'all' ? 1 : 0);

        final collapseActions =
            needsCollapsedActions(MediaQuery.sizeOf(context).width);

        return Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
            elevation: 0,
            titleSpacing: 12,
            title: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Image.asset(
                  'assets/logo.png',
                  height: _headerVisualSize,
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) =>
                      Icon(
                    Icons.menu_book_rounded,
                    size: _headerVisualSize,
                    color: context.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(
                  child: Text(
                    AppConfig.appName,
                    overflow: TextOverflow.ellipsis,
                    maxLines: 1,
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 22,
                        height: _headerVisualSize / 22,
                        letterSpacing: -0.5),
                  ),
                ),
              ],
            ),
            actions: [
              IconButton(
                iconSize: _headerIconSize,
                constraints: _headerActionConstraints,
                visualDensity: VisualDensity.standard,
                icon: Transform.translate(
                  offset: const Offset(4, 0),
                  transformHitTests: false,
                  child: _notificationBadge(
                    const Icon(Icons.notifications_outlined, size: _headerIconSize),
                  ),
                ),
                tooltip: 'Notifications',
                onPressed: () => context.push('/notifications'),
              ),
              IconButton(
                iconSize: _headerIconSize,
                constraints: _headerActionConstraints,
                visualDensity: VisualDensity.standard,
                icon: const Icon(Icons.subscriptions_outlined),
                tooltip: 'Channels',
                onPressed: () => context.push('/channels'),
              ),
              if (!collapseActions)
                IconButton(
                  key: TourTargetRegistry.instance.keyFor(TourKeySlot.feedSearchBtn),
                  iconSize: _headerIconSize,
                  constraints: _headerActionConstraints,
                  visualDensity: VisualDensity.standard,
                  icon: Transform.translate(
                    offset: const Offset(-4, 0),
                    transformHitTests: false,
                    child: const AiSearchIcon(size: _headerIconSize),
                  ),
                  tooltip: 'Search videos & moments',
                  onPressed: () => context.push('/search'),
                ),
              if (ScreenClass.of(context).isCompact)
                Padding(
                  padding: collapseActions
                      ? EdgeInsets.zero
                      : const EdgeInsets.only(right: 4),
                  child: KeyedSubtree(
                    key: TourTargetRegistry.instance.keyFor(TourKeySlot.feedSyncAvatar),
                    child: SyncAvatarButton(
                      authService: widget.authService,
                      radius: _headerVisualSize / 2,
                    ),
                  ),
                ),
              if (collapseActions)
                PopupMenuButton<String>(
                  key: TourTargetRegistry.instance.keyFor(TourKeySlot.feedOverflowMenu),
                  icon: const Icon(Icons.more_vert, size: _headerIconSize),
                  tooltip: 'More',
                  onSelected: (value) => context.push('/$value'),
                  itemBuilder: (context) => const [
                    PopupMenuItem(
                      value: 'search',
                      child: ListTile(
                        leading: AiSearchIcon(),
                        title: Text('Search'),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                    PopupMenuItem(
                      value: 'profile',
                      child: ListTile(
                        leading: Icon(Icons.account_circle),
                        title: Text('Profile'),
                        contentPadding: EdgeInsets.zero,
                      ),
                    ),
                  ],
                ),
            ],
            bottom: PreferredSize(
              preferredSize: const Size.fromHeight(48),
              child: ContentFilterBar(
                activeFilterCount: activeFilterCount,
                onOpenFilters: () =>
                    _openFilterSheet(channelOptions, groupOptions),
                isAllSelected: !_showingSavedVideos && activeFilterCount == 0,
                onSelectAll: () {
                  _resetScrollForUserFilter();
                  _videoService.resetAllFilters();
                },
                quickChips: [
                  FilterQuickChip(
                    id: 'favourite',
                    label: 'Favourites',
                    icon: favouriteOnly
                        ? Icons.favorite_rounded
                        : Icons.favorite_border_rounded,
                    selected: favouriteOnly,
                    onTap: () {
                      _resetScrollForUserFilter();
                      _videoService.setViewFilters(
                        favouriteOnly: !favouriteOnly,
                      );
                    },
                  ),
                  FilterQuickChip(
                    id: 'watch_later',
                    label: 'Watch Later',
                    icon: Icons.watch_later_outlined,
                    selected: watchLaterOnly,
                    onTap: () {
                      _resetScrollForUserFilter();
                      _videoService.setWatchLaterOnly(!watchLaterOnly);
                    },
                  ),
                  FilterQuickChip(
                    id: 'in_progress',
                    label: 'In Progress',
                    icon: Icons.timelapse_rounded,
                    selected: watchStatus == 'in_progress',
                    onTap: () {
                      _resetScrollForUserFilter();
                      _videoService.setViewFilters(
                        watchStatus: watchStatus == 'in_progress' ? 'all' : 'in_progress',
                      );
                    },
                  ),
                ],
                groups: groupOptions,
                selectedGroupIds: selectedGroupIds,
                onToggleGroup: (groupId) {
                  _resetScrollForUserFilter();
                  final next = Set<String>.from(selectedGroupIds);
                  if (!next.add(groupId)) {
                    next.remove(groupId);
                  }
                  _videoService.setViewFilters(groupIds: next);
                },
                frequentChannels: topChannels,
                selectedChannelIds: selectedChannelIds,
                onToggleChannel: (channelId) {
                  _resetScrollForUserFilter();
                  final next = Set<String>.from(selectedChannelIds);
                  if (!next.add(channelId)) {
                    next.remove(channelId);
                  }
                  _videoService.setViewFilters(channelIds: next);
                },
              ),
            ),
          ),
          body: _buildBody(
            displayVideos,
            subscribedIds.isEmpty &&
                !_showingSavedVideos &&
                watchStatus == 'all' &&
                displayVideos.isEmpty &&
                !_videoService.isLoading &&
                selectedGroupIds.isEmpty,
          ),
        );
      },
    );
  }

  Widget _buildBody(List<Video> videos, bool hasNoSubscriptions) {
    final favouriteOnly = _videoService.favouriteOnly;
    final watchStatus = _videoService.watchStatus;
    final watchLaterOnly = _videoService.watchLaterOnly;
    final isUnfiltered = !_showingSavedVideos &&
        watchStatus == 'all' &&
        _videoService.selectedChannelIds.isEmpty &&
        _videoService.selectedGroupIds.isEmpty;

    if (_videoService.isLoading && videos.isEmpty && !_showingSavedVideos) {
      return Center(child: CircularProgressIndicator(color: context.primary));
    }

    if (hasNoSubscriptions) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: context.tokens.surfaceVariant,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.subscriptions_outlined,
                  size: 56,
                  color: context.primary,
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'Your Feed is Empty',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                  color: context.tokens.onSurface,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Follow channels in our curated library to build your personalized feed.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 14,
                  color: context.tokens.onSurfaceMuted,
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: context.primary,
                  foregroundColor: Theme.of(context).colorScheme.onPrimary,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: () => context.push('/channels'),
                icon: const Icon(Icons.explore_outlined, size: 18),
                label: const Text('Explore Channels',
                    style: TextStyle(fontWeight: FontWeight.bold)),
              ),
            ],
          ),
        ),
      );
    }

    if (videos.isEmpty) {
      final canLoadMoreFiltered =
          !_showingSavedVideos && watchStatus != 'all' && _videoService.hasMore;
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                favouriteOnly
                    ? Icons.favorite_border_rounded
                    : watchLaterOnly
                        ? Icons.watch_later_outlined
                        : Icons.video_library_outlined,
                size: 56,
                color: context.tokens.onSurfaceMuted,
              ),
              const SizedBox(height: 16),
              Text(
                favouriteOnly
                    ? 'No favourite videos yet.'
                    : watchLaterOnly
                        ? 'No saved videos match these filters.'
                        : (canLoadMoreFiltered
                            ? 'No matching videos in loaded batch'
                            : 'No videos found for selected filter'),
                textAlign: TextAlign.center,
                style:
                    const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
              ),
              const SizedBox(height: 16),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.center,
                children: [
                  if (canLoadMoreFiltered)
                    FilledButton(
                      onPressed: _videoService.fetchVideos,
                      child: const Text('Load more videos'),
                    ),
                  OutlinedButton(
                    onPressed: () {
                      _resetScrollForUserFilter();
                      _videoService.resetAllFilters();
                    },
                    child: Text(
                      isUnfiltered ? 'Show Followed Channels' : 'Reset filters',
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      color: context.primary,
      onRefresh: () async {
        await _channelService.loadSubscriptions();
        _videoService
            .updateSubscribedChannelIds(_channelService.subscribedChannelIds);
        await Future.wait([
          _videoService.refreshVideos(),
          _notifications.refresh(),
        ]);
      },
      child: ScreenClass.of(context).isCompact
          ? _buildFeedList(videos, isUnfiltered: isUnfiltered)
          : _buildFeedGrid(videos),
    );
  }

  bool get _hasDiscoveryCard =>
      _discoveryController.state.recommendation != null &&
      !_discoveryController.state.dismissed;

  Widget _buildDiscoveryCard() {
    final state = _discoveryController.state;
    return DiscoverFeatureCard(
      recommendation: state.recommendation,
      dismissed: state.dismissed,
      onAccept: () => _discoveryController.accept(
        (route) {
          if (mounted) context.push(route);
        },
      ),
      onDismiss: () => _discoveryController.dismiss(),
    );
  }

  Widget _buildFeedList(List<Video> videos, {required bool isUnfiltered}) {
    final hasCard = _hasDiscoveryCard;
    final headerCount = hasCard ? 1 : 0;
    final footerCount = !_showingSavedVideos ? 1 : 0;
    return MaxWidthBox(
      child: ListView.separated(
        controller: _scrollController,
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: headerCount + videos.length + footerCount,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (context, index) {
          if (hasCard && index == 0) {
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: _buildDiscoveryCard(),
            );
          }

          final videoIndex = index - headerCount;
          if (videoIndex == videos.length) {
            if (_videoService.hasMore &&
                _videoService.isLoading &&
                !_showingSavedVideos) {
              return const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              );
            }
            if (isUnfiltered) {
              return _buildAllCaughtUpFooter();
            }
            return Padding(
              padding: const EdgeInsets.symmetric(vertical: 24),
              child: Center(
                child: OutlinedButton(
                  onPressed: () {
                    _resetScrollForUserFilter();
                    _videoService.resetAllFilters();
                  },
                  child: const Text('Reset filters'),
                ),
              ),
            );
          }

          final video = videos[videoIndex];
          return VideoCard(
            video: video,
            onTap: () {
              context.push('/watch/${video.id}', extra: {
                'video': video,
              });
            },
          );
        },
      ),
    );
  }

  Widget _buildFeedGrid(List<Video> videos) {
    final hasCard = _hasDiscoveryCard;
    final showLoadingFooter =
        !_showingSavedVideos && _videoService.hasMore && _videoService.isLoading;
    return MaxWidthBox(
      child: CustomScrollView(
        controller: _scrollController,
        slivers: [
          if (hasCard)
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
              sliver: SliverToBoxAdapter(
                child: _buildDiscoveryCard(),
              ),
            ),
          SliverPadding(
            padding: const EdgeInsets.all(12),
            sliver: SliverGrid(
              gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                // Scales the column count with the available width so the feed
                // fills wide web windows instead of leaving large side gutters.
                maxCrossAxisExtent: GridExtents.feed * 1.15,
                crossAxisSpacing: 12,
                mainAxisSpacing: 16,
                childAspectRatio: 1.0,
              ),
              delegate: SliverChildBuilderDelegate(
                (context, index) {
                  final video = videos[index];
                  return VideoGridCard(
                    video: video,
                    onTap: () {
                      context.push('/watch/${video.id}', extra: {
                        'video': video,
                      });
                    },
                  );
                },
                childCount: videos.length,
              ),
            ),
          ),
          if (showLoadingFooter)
            const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildAllCaughtUpFooter() {
    final tokens = context.tokens;
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: tokens.surfaceBorder,
          width: 1,
        ),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              shape: BoxShape.circle,
            ),
            child: Icon(
              Icons.check_circle_outline_rounded,
              size: 32,
              color: tokens.accent,
            ),
          ),
          const SizedBox(height: 14),
          Text(
            "You're all caught up!",
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: tokens.onSurface,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            "You've scrolled through all available videos from your followed channels.",
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              color: tokens.onSurfaceMuted,
              height: 1.4,
            ),
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: tokens.onSurfaceMuted,
              side: BorderSide(color: tokens.surfaceBorder),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10)),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            ),
            onPressed: () => context.push('/channels'),
            icon: const Icon(Icons.explore_outlined, size: 16),
            label: const Text('Discover More Channels',
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}

