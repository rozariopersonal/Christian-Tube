import 'package:flutter/material.dart';

import '../../shared/ui/pill_search_field.dart';
import '../../core/layout/content_width.dart';
import '../../core/models/channel.dart';
import '../../core/models/channel_request.dart';
import '../../core/services/user_preference_service.dart';
import '../../core/theme/app_tokens.dart';
import '../../shared/ui/channel_card.dart';
import '../../shared/ui/channel_directory.dart';
import '../../shared/ui/channel_directory_filters.dart';
import '../../shared/ui/channel_selection_row.dart';
import '../admin/services/admin_pending_requests_service.dart';
import '../auth/auth_service.dart';

import 'channel_detail_screen.dart';
import 'channel_service.dart';
import 'widgets/add_channel_sheet.dart';
import 'widgets/request_channel_sheet.dart';

/// Fixed tile height for the channels grid.
///
/// [ChannelCard] lays out a banner, an overlapping avatar, title, metadata and
/// a footer action, so the extent has to clear the tallest of those at the
/// default text scale. Below ~280 the description is silently clipped.
const double kChannelCardGridExtent = 300;

class ChannelsScreen extends StatefulWidget {
  final String? initialTab;
  final String? initialRequestKind;
  final AuthService? authService;
  final ChannelService? channelService;
  @visibleForTesting
  final Future<void> Function()? refreshPendingRequests;

  const ChannelsScreen({
    super.key,
    this.initialTab,
    this.initialRequestKind,
    this.authService,
    this.channelService,
    this.refreshPendingRequests,
  });

  @override
  State<ChannelsScreen> createState() => _ChannelsScreenState();
}

class _ChannelsScreenState extends State<ChannelsScreen>
    with SingleTickerProviderStateMixin {
  late final ChannelService _channelService =
      widget.channelService ?? ChannelService();
  late final AuthService _authService = widget.authService ?? AuthService();
  final TextEditingController _searchController = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  late TabController _tabController;
  String _searchQuery = '';
  ChannelDirectoryStatus? _adminFilter = ChannelDirectoryStatus.following;
  ChannelDirectoryStatus? _browseFilter;
  String? _adminLanguage;
  String? _browseLanguage;
  bool _wasAdmin = false;
  final Set<String> _busyRequestIds = {};
  final Map<String, ChannelAdminAction> _channelActions = {};
  final Set<String> _confirmingRemovalIds = {};

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _wasAdmin = _authService.isAdmin;
    _applyInitialRouteSelection();
    ChannelDirectoryFavourite.instance.load();
    _channelService.loadSubscriptions();
    if (_wasAdmin) {
      _channelService.fetchAdminChannels();
      _channelService.fetchRequests();

      (widget.refreshPendingRequests ??
          AdminPendingRequestsService.instance.refresh)();
    } else {
      _channelService.fetchChannels();
    }
    _authService.addListener(_onAuthChanged);
  }

  void _applyInitialRouteSelection() {
    if (!_authService.isAdmin) return;
    if (widget.initialTab == 'requests') {
      _tabController.index = 1;
    }
  }

  @override
  void didUpdateWidget(covariant ChannelsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialTab != widget.initialTab ||
        oldWidget.initialRequestKind != widget.initialRequestKind) {
      _applyInitialRouteSelection();
    }
  }

  void _onAuthChanged() {
    final isAdminNow = _authService.isAdmin;
    if (isAdminNow && !_wasAdmin) {
      _channelService.fetchAdminChannels();
      _channelService.fetchRequests();
    }
    _wasAdmin = isAdminNow;
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _authService.removeListener(_onAuthChanged);
    _searchController.dispose();
    _searchFocus.dispose();
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isAdmin = _authService.isAdmin;
    final scrollAdminTabs = MediaQuery.sizeOf(context).width < 420 &&
        MediaQuery.textScalerOf(context).scale(14) > 18;

    return AnimatedBuilder(
      animation: Listenable.merge([
        _channelService,
        UserPreferenceService.instance,
        ChannelDirectoryFavourite.instance,
      ]),
      builder: (context, _) {
        final channels = _channelService.channels;
        final requests = _channelService.channelRequests;
        final pendingRequests =
            requests.where((r) => r['status'] == 'PENDING').toList();
        final totalPendingRequests = pendingRequests.length;

        return Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
            title: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                isAdmin ? 'Channel Administration' : 'Channels',
                maxLines: 1,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 20,
                ),
              ),
            ),
            actions: [
              if (isAdmin)
                IconButton(
                  icon: Icon(
                    Icons.add_circle_outline,
                    color: theme.colorScheme.primary,
                  ),
                  tooltip: 'Add Channel Directly',
                  onPressed: () => _showAddChannelDialog(context),
                ),
            ],
            bottom: isAdmin
                ? TabBar(
                    controller: _tabController,
                    indicatorColor: theme.colorScheme.primary,
                    isScrollable: scrollAdminTabs,
                    tabAlignment: scrollAdminTabs
                        ? TabAlignment.start
                        : TabAlignment.fill,
                    labelPadding: scrollAdminTabs
                        ? const EdgeInsets.symmetric(horizontal: 6)
                        : null,
                    tabs: [
                      Tab(
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Text('Channels'),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: context.tokens.surfaceVariant,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                '${channels.length}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Tab(
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Text('Requests'),
                            if (totalPendingRequests > 0) ...[
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: context.tokens.accent,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  '$totalPendingRequests',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                    color: context.tokens.onSurface,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  )
                : null,
          ),
          body: isAdmin
              ? TabBarView(
                  controller: _tabController,
                  children: [
                    _buildChannelsList(channels, isAdmin: true),
                    _buildChannelRequestsList(requests),
                  ],
                )
              : _buildChannelsList(channels, isAdmin: false),
          floatingActionButton: !isAdmin
              ? FloatingActionButton.extended(
                  onPressed: () => _showRequestChannelDialog(context),
                  icon: const Icon(Icons.playlist_add),
                  label: const Text('Request Channel'),
                )
              : null,
        );
      },
    );
  }

  Widget _buildChannelsList(List<Channel> channels, {required bool isAdmin}) {
    if (_channelService.isLoading && channels.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (channels.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.tv_off_outlined,
                size: 64,
                color: context.tokens.onSurfaceDisabled,
              ),
              const SizedBox(height: 16),
              const Text(
                'No channels added yet',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                isAdmin
                    ? 'As an Admin, you can search and add channels directly.'
                    : 'Submit a channel request to get it approved by the administrator.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: context.tokens.onSurfaceMuted,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: () => isAdmin
                    ? _showAddChannelDialog(context)
                    : _showRequestChannelDialog(context),
                icon: Icon(isAdmin ? Icons.add : Icons.send),
                label: Text(isAdmin ? 'Add Channel' : 'Request Channel'),
              ),
            ],
          ),
        ),
      );
    }

    if (isAdmin) return _buildAdminChannels(channels);

    final preferences = UserPreferenceService.instance;
    final matches = groupChannelDirectory(
      channels,
      preferredLanguages: preferences.hasSavedPreferences
          ? preferences.preferences.languages
          : const [],
      search: _searchQuery,
    ).expand((group) => group.channels);
    final visible = filterChannelDirectory(
      matches,
      status: _browseFilter,
      language: _browseLanguage,
      favourites: ChannelDirectoryFavourite.instance
          .ids(_authService.currentUser?.email),
    );
    final groups = groupChannelsByLanguage(
      visible,
      preferredLanguages: [
        if (_browseLanguage != null) _browseLanguage!,
        if (preferences.hasSavedPreferences)
          ...preferences.preferences.languages,
      ],
    );

    return RefreshIndicator(
      onRefresh: () async {
        if (isAdmin) {
          await _channelService.fetchAdminChannels();
        } else {
          await _channelService.fetchChannels();
        }
      },
      child: MaxWidthBox(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: PillSearchField(
                controller: _searchController,
                focusNode: _searchFocus,
                hintText: 'Search channels',
                onChanged: (value) => setState(() => _searchQuery = value),
                onSubmitted: (value) => setState(() => _searchQuery = value),
                onClear: () {
                  _searchController.clear();
                  setState(() => _searchQuery = '');
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: ChannelDirectoryFilters(
                status: _browseFilter,
                language: _browseLanguage,
                isAdmin: false,
                onStatusChanged: (value) =>
                    setState(() => _browseFilter = value),
                onLanguageChanged: (value) =>
                    setState(() => _browseLanguage = value),
              ),
            ),
            Expanded(
              child: groups.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              'No matching channels found',
                              style: TextStyle(
                                color: context.tokens.onSurfaceMuted,
                              ),
                            ),
                            if (_searchQuery.trim().length >= 2) ...[
                              const SizedBox(height: 12),
                              ElevatedButton.icon(
                                onPressed: () => isAdmin
                                    ? _showAddChannelDialog(
                                        context,
                                        initialQuery: _searchQuery.trim(),
                                      )
                                    : _showRequestChannelDialog(
                                        context,
                                        initialQuery: _searchQuery.trim(),
                                      ),
                                icon: Icon(
                                  isAdmin ? Icons.add : Icons.playlist_add,
                                  size: 18,
                                ),
                                label: Text(
                                  isAdmin
                                      ? 'Search "${_searchQuery.trim()}" on YouTube'
                                      : 'Request "${_searchQuery.trim()}" on YouTube',
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 88),
                      children: [
                        for (final group in groups) ...[
                          ChannelDirectoryHeading(group.label),
                          for (final channel in group.channels)
                            _buildChannelTile(context, channel, isAdmin),
                        ],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAdminChannels(List<Channel> channels) {
    final account = _authService.currentUser?.email;
    final favourites = ChannelDirectoryFavourite.instance;
    final ids = favourites.ids(account);
    final matches = groupChannelDirectory(
      channels,
      preferredLanguages: const [],
      search: _searchQuery,
    ).expand((group) => group.channels);
    final visible = filterChannelDirectory(
      matches,
      status: _adminFilter,
      language: _adminLanguage,
      favourites: ids,
    );
    final groups = groupChannelsByLanguage(
      visible,
      preferredLanguages: [if (_adminLanguage != null) _adminLanguage!],
    );
    return RefreshIndicator(
      onRefresh: _channelService.fetchAdminChannels,
      child: MaxWidthBox(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: PillSearchField(
                controller: _searchController,
                focusNode: _searchFocus,
                hintText: 'Search channels',
                onChanged: (value) => setState(() => _searchQuery = value),
                onSubmitted: (value) => setState(() => _searchQuery = value),
                onClear: () {
                  _searchController.clear();
                  setState(() => _searchQuery = '');
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: ChannelDirectoryFilters(
                status: _adminFilter,
                language: _adminLanguage,
                isAdmin: true,
                onStatusChanged: (value) =>
                    setState(() => _adminFilter = value),
                onLanguageChanged: (value) =>
                    setState(() => _adminLanguage = value),
              ),
            ),
            Expanded(
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                children: [
                  if (_channelService.isLoading && channels.isEmpty)
                    const Center(child: CircularProgressIndicator())
                  else if (visible.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: Text('No matching channels found')),
                    )
                  else
                    for (final group in groups) ...[
                      ChannelDirectoryHeading(group.label),
                      for (final channel in group.channels)
                        ChannelSelectionRow(
                          key: ValueKey(channel.id),
                          channel: channel,
                          following: channel.isSubscribed,
                          favourite: ids.contains(channel.id),
                          pending: _channelActions[channel.id],
                          onFavourite: () =>
                              favourites.toggle(account, channel.id),
                          onFollow: () =>
                              _channelService.toggleFollow(channel.id),
                          onToggleActive: () => _toggleChannelActive(channel),
                          onRemove: () =>
                              _confirmDeleteChannel(channel.id, channel.name),
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (_) =>
                                  ChannelDetailScreen(channelId: channel.id),
                            ),
                          ),
                        ),
                    ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildChannelTile(BuildContext context, Channel ch, bool isAdmin) {
    final account = _authService.currentUser?.email;
    final favourites = ChannelDirectoryFavourite.instance;
    return ChannelSelectionRow(
      key: ValueKey(ch.id),
      channel: ch,
      following: ch.isSubscribed,
      favourite: favourites.ids(account).contains(ch.id),
      onFavourite: () => favourites.toggle(account, ch.id),
      pending: _channelActions[ch.id],
      onToggleActive: isAdmin ? () => _toggleChannelActive(ch) : null,
      onRemove: isAdmin ? () => _confirmDeleteChannel(ch.id, ch.name) : null,
      onFollow: () => _channelService.toggleFollow(ch.id),
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (context) => ChannelDetailScreen(channelId: ch.id),
          ),
        );
      },
    );
  }

  Future<void> _toggleChannelActive(Channel channel) => _runChannelAction(
        channel.id,
        channel.isActive
            ? ChannelAdminAction.suspend
            : ChannelAdminAction.restore,
        () => _channelService.toggleChannelActive(channel),
      );

  Future<void> _runChannelAction(
    String id,
    ChannelAdminAction action,
    Future<bool> Function() execute,
  ) async {
    if (!_authService.isAdmin || _channelActions.containsKey(id)) return;
    setState(() => _channelActions[id] = action);
    var ok = false;
    try {
      ok = await execute();
    } catch (_) {
      // A request failure must not be reported as success or change the row.
    }
    if (!mounted) return;
    setState(() => _channelActions.remove(id));
    final message = switch ((action, ok)) {
      (ChannelAdminAction.remove, true) => 'Channel removed',
      (ChannelAdminAction.suspend, true) => 'Channel suspended',
      (ChannelAdminAction.restore, true) => 'Channel restored',
      (ChannelAdminAction.remove, false) =>
        'Could not remove the channel. Try again.',
      (ChannelAdminAction.suspend, false) =>
        'Could not suspend the channel. Try again.',
      (ChannelAdminAction.restore, false) =>
        'Could not restore the channel. Try again.',
    };
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  Widget _buildChannelRequestsList(List<Map<String, dynamic>> requests) {
    if (_channelService.isLoadingRequests && requests.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (requests.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.inbox_outlined,
                size: 64,
                color: context.tokens.onSurfaceDisabled,
              ),
              const SizedBox(height: 16),
              const Text(
                'No channel requests',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
              ),
              const SizedBox(height: 8),
              Text(
                'When users request new channels, they will appear here for review.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: context.tokens.onSurfaceMuted,
                  fontSize: 13,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () async => _channelService.fetchRequests(),
      child: MaxWidthBox(
        child: ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: requests.length,
          separatorBuilder: (_, __) => const SizedBox(height: 12),
          itemBuilder: (context, index) {
            final req = requests[index];
            final id = (req['id'] ?? '').toString();
            final channelUrl = (req['channelUrl'] ?? '').toString();
            final channelName = (req['channelName'] ?? '').toString();
            final notes = (req['notes'] ?? '').toString();
            final submittedBy = (req['submittedBy'] ?? 'Anonymous').toString();
            final status = (req['status'] ?? 'PENDING').toString();
            final displayTitle = channelName.isNotEmpty
                ? channelName
                : (notes.isNotEmpty ? notes : channelUrl);
            final isBusy = _busyRequestIds.contains(id);

            Color statusColor = context.tokens.accent;
            if (status == 'APPROVED') {
              statusColor = Theme.of(context).colorScheme.primary;
            }
            if (status == 'REJECTED') {
              statusColor = Theme.of(context).colorScheme.error;
            }

            return Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: context.tokens.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: context.tokens.surfaceBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          displayTitle,
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: statusColor.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          status,
                          style: TextStyle(
                            color: statusColor,
                            fontWeight: FontWeight.bold,
                            fontSize: 11,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'URL: $channelUrl',
                    style: TextStyle(
                      color: context.tokens.onSurfaceMuted,
                      fontSize: 13,
                    ),
                  ),
                  if (notes.isNotEmpty && notes != displayTitle) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Notes: $notes',
                      style: TextStyle(
                        color: context.tokens.onSurfaceMuted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                  const SizedBox(height: 4),
                  Text(
                    'Requested by: $submittedBy',
                    style: TextStyle(
                      color: context.tokens.onSurfaceMuted,
                      fontSize: 13,
                    ),
                  ),
                  if (status == 'PENDING') ...[
                    const SizedBox(height: 12),
                    Wrap(
                      alignment: WrapAlignment.end,
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        TextButton.icon(
                          onPressed: isBusy
                              ? null
                              : () => _confirmRejectRequest(context, id),
                          icon: Icon(
                            Icons.close,
                            color: Theme.of(context).colorScheme.error,
                            size: 18,
                          ),
                          label: Text(
                            'Reject',
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor:
                                Theme.of(context).colorScheme.primary,
                            foregroundColor:
                                Theme.of(context).colorScheme.onPrimary,
                          ),
                          onPressed: isBusy
                              ? null
                              : () => _handleApproveRequest(context, id),
                          icon: isBusy
                              ? SizedBox(
                                  width: 14,
                                  height: 14,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color:
                                        Theme.of(context).colorScheme.onPrimary,
                                  ),
                                )
                              : const Icon(Icons.check, size: 18),
                          label: Text(
                            isBusy ? 'Working...' : 'Approve & Ingest',
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Future<void> _handleApproveRequest(BuildContext context, String id) async {
    setState(() => _busyRequestIds.add(id));
    try {
      final success = await _channelService.approveRequest(
        id,
        _authService.currentUser?.email,
      );
      if (success) {
        AdminPendingRequestsService.instance.refresh();
      }
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success
                  ? 'Channel approved & video ingestion started!'
                  : (_channelService.lastRequestError ?? 'Approval failed'),
            ),
            backgroundColor: success
                ? Theme.of(context).colorScheme.primary
                : Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _busyRequestIds.remove(id));
      }
    }
  }

  void _showAddChannelDialog(BuildContext context, {String? initialQuery}) {
    showAdaptiveBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => AddChannelBottomSheet(
        initialQuery: initialQuery,
        onAddDirect: (url, name) async {
          final success = await _channelService.addChannel(
            channelUrl: url,
            name: name,
            adminEmail: _authService.currentUser?.email,
          );
          return (
            ok: success,
            error: success
                ? null
                : (_channelService.lastRequestError ?? 'Failed to add channel'),
          );
        },
        onSearch: _channelService.searchYouTubeChannels,
        getLastSearchError: () => _channelService.lastSearchError,
      ),
    ).then((added) {
      if (added == true && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Channel added successfully!'),
            backgroundColor: Theme.of(context).colorScheme.primary,
          ),
        );
      }
    });
  }

  void _showRequestChannelDialog(BuildContext context, {String? initialQuery}) {
    showAdaptiveBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => RequestChannelBottomSheet(
        initialQuery: initialQuery,
        onSubmitRequest: (url, name) async {
          final req = ChannelRequest(
            channelUrl: url,
            channelName: name,
            language: 'en',
            submittedBy: _authService.currentUser?.email,
            createdAt: DateTime.now(),
          );
          final success = await _channelService.submitChannelRequest(req);
          return (
            ok: success,
            error: success ? null : _channelService.lastRequestError,
          );
        },
        onSearch: _channelService.searchYouTubeChannels,
        getLastSearchError: () => _channelService.lastSearchError,
      ),
    ).then((submitted) {
      if (submitted == true && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Channel request submitted to admin!'),
            backgroundColor: Theme.of(context).colorScheme.primary,
          ),
        );
      }
    });
  }

  Future<void> _confirmDeleteChannel(String channelId, String name) async {
    if (!_authService.isAdmin ||
        _channelActions.containsKey(channelId) ||
        !_confirmingRemovalIds.add(channelId)) {
      return;
    }
    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Remove Channel?'),
          content: Text(
            'Are you sure you want to remove "$name"? All its videos will also be deleted.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Theme.of(ctx).colorScheme.error,
                foregroundColor: Theme.of(ctx).colorScheme.onError,
              ),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Remove'),
            ),
          ],
        ),
      );
      if (!mounted || confirmed != true) return;
      await _runChannelAction(
        channelId,
        ChannelAdminAction.remove,
        () => _channelService.removeChannel(channelId),
      );
    } finally {
      _confirmingRemovalIds.remove(channelId);
    }
  }

  void _confirmRejectRequest(BuildContext context, String requestId) {
    final reasonController = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reject Channel Request'),
        content: TextField(
          controller: reasonController,
          decoration: const InputDecoration(
            hintText: 'Reason for rejection (optional)',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
              foregroundColor: Theme.of(context).colorScheme.onError,
            ),
            onPressed: () async {
              final reason = reasonController.text.trim();
              Navigator.pop(ctx);
              setState(() => _busyRequestIds.add(requestId));
              try {
                final ok = await _channelService.rejectRequest(
                  requestId,
                  reason,
                );
                if (ok) {
                  AdminPendingRequestsService.instance.refresh();
                }
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        ok
                            ? 'Channel request rejected'
                            : (_channelService.lastRequestError ??
                                'Rejection failed'),
                      ),
                    ),
                  );
                }
              } finally {
                if (mounted) {
                  setState(() => _busyRequestIds.remove(requestId));
                }
              }
            },
            child: const Text('Reject'),
          ),
        ],
      ),
    ).whenComplete(reasonController.dispose);
  }
}
