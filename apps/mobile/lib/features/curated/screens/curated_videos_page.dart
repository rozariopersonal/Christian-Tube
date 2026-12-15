import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/video.dart';
import '../../../core/models/video_group.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../auth/auth_service.dart';
import '../../search/widgets/search_chip_button.dart';
import '../../search/widgets/search_header_bar.dart';
import '../controllers/curated_videos_controller.dart';
import 'curated_video_detail_page.dart';

class CuratedVideosPage extends StatefulWidget {
  final String? initialKind;
  final CuratedVideosController? controller;
  final AuthService? authService;

  const CuratedVideosPage({
    super.key,
    this.initialKind,
    this.controller,
    this.authService,
  });

  @override
  State<CuratedVideosPage> createState() => _CuratedVideosPageState();
}

class _CuratedVideosPageState extends State<CuratedVideosPage> {
  late final CuratedVideosController _controller =
      widget.controller ?? CuratedVideosController();
  late final bool _ownsController = widget.controller == null;
  late final AuthService _authService = widget.authService ?? AuthService();

  final TextEditingController _inputCtrl = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  late String _defaultKind;

  bool _loadedAdminInitial = false;

  @override
  void initState() {
    super.initState();
    final k = widget.initialKind?.toUpperCase();
    _defaultKind = (k == 'SHORT' || k == 'SONG') ? k! : 'VIDEO';
    _authService.addListener(_onAuthChanged);
    if (_authService.isAdmin) {
      _loadedAdminInitial = true;
      _controller.loadInitial(includeAdminGroups: true);
    }
  }

  void _onAuthChanged() {
    if (_authService.isAdmin && !_loadedAdminInitial) {
      _loadedAdminInitial = true;
      _controller.loadInitial(includeAdminGroups: true);
    }
  }

  @override
  void dispose() {
    _authService.removeListener(_onAuthChanged);
    _inputCtrl.dispose();
    _searchFocus.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _quickAdd(YoutubeSearchResult r, String kind) async {
    final state = _controller.state;
    final targetGroupId = (state.selectedGroupId != null &&
            state.selectedGroupId != 'UNGROUPED')
        ? state.selectedGroupId
        : null;
    final created = await _controller.addCuratedVideo(
      urlOrId: r.id,
      mediaKind: kind,
      groupId: targetGroupId,
    );
    if (!mounted) return;
    if (created != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Added "${created.title}" as $kind')),
      );
    }
  }

  Future<void> _openDetail(CuratedVideoDetailArgs args, String videoId) async {
    final changed = await context.push<bool>(
      '/curated-videos/$videoId',
      extra: args,
    );
    if (changed == true && mounted) {
      _controller.loadInitial(includeAdminGroups: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return ListenableBuilder(
      listenable: _authService,
      builder: (context, _) {
        if (!_authService.isAdmin) {
          return Scaffold(
            backgroundColor: tokens.background,
            appBar: AppBar(
              automaticallyImplyLeading: false,
              title: const Text('Curated Videos'),
            ),
            body: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.lock_outline, size: 48, color: tokens.onSurfaceMuted),
                  const SizedBox(height: 12),
                  const Text('Admin access required'),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: () => context.go('/feed'),
                    child: const Text('Back to Home'),
                  ),
                ],
              ),
            ),
          );
        }

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: const Text('Curated Videos'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: Center(
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: tokens.accent.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: tokens.accent.withValues(alpha: 0.45),
                  ),
                ),
                child: Text(
                  'Default: ${_kindLabel(_defaultKind)}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: tokens.accent,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh',
            onPressed: () => _controller.loadInitial(includeAdminGroups: true),
          ),
        ],
      ),
      body: ListenableBuilder(
        listenable: _controller,
        builder: (context, _) {
          final state = _controller.state;
          final selectedGroup = state.selectedGroupId != null &&
                  state.selectedGroupId != 'UNGROUPED'
              ? state.groups
                  .where((g) => g.id == state.selectedGroupId)
                  .firstOrNull
              : null;

          return Column(
            children: [
              SearchHeaderBar(
                controller: _inputCtrl,
                focusNode: _searchFocus,
                autofocus: false,
                hintText: 'Search YouTube or paste URL...',
                onSubmitted: (q) => _controller.searchYoutube(q),
                onClear: () => _controller.clearYoutubeResults(),
              ),
              Container(
                decoration: BoxDecoration(
                  border: Border(
                    bottom: BorderSide(color: tokens.surfaceBorder, width: 1),
                  ),
                ),
                child: MaxWidthBox(
                  heightFactor: 1.0,
                  padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        SearchChipButton(
                          label: 'All (${state.videos.length})',
                          selected: state.selectedGroupId == null,
                          onTap: () => _controller.setFilters(clearGroup: true),
                        ),
                        const SizedBox(width: 8),
                        for (final g in state.groups) ...[
                          SearchChipButton(
                            label: g.name,
                            leading: GroupAvatar(
                              iconName: g.iconName,
                              iconColor: g.iconColor,
                              size: 18,
                            ),
                            selected: state.selectedGroupId == g.id,
                            onTap: () => _controller.setFilters(groupId: g.id),
                          ),
                          const SizedBox(width: 8),
                        ],
                        if (selectedGroup != null) ...[
                          SearchChipButton(
                            label: 'Edit',
                            icon: Icons.edit_outlined,
                            outlined: true,
                            onTap: () async {
                              await context.push(
                                '/video-groups/edit?id=${selectedGroup.id}',
                              );
                              if (mounted) {
                                _controller.loadInitial(
                                  includeAdminGroups: true,
                                );
                              }
                            },
                          ),
                          const SizedBox(width: 8),
                        ],
                        SearchChipButton(
                          label: 'Ungrouped',
                          selected: state.selectedGroupId == 'UNGROUPED',
                          onTap: () =>
                              _controller.setFilters(groupId: 'UNGROUPED'),
                        ),
                        const SizedBox(width: 8),
                        SearchChipButton(
                          label: 'New',
                          icon: Icons.add_rounded,
                          outlined: true,
                          onTap: () async {
                            await context.push('/video-groups/edit');
                            if (mounted) {
                              _controller.loadInitial(
                                includeAdminGroups: true,
                              );
                            }
                          },
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (state.errorMessage != null)
                MaxWidthBox(
                  heightFactor: 1.0,
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                  child: Text(
                    state.errorMessage!,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: () =>
                      _controller.loadInitial(includeAdminGroups: true),
                  child: _buildBody(context, state),
                ),
              ),
            ],
          );
        },
      ),
        );
      },
    );
  }

  Widget _buildBody(BuildContext context, CuratedVideosState state) {
    final tokens = context.tokens;

    if (state.isSearchingYoutube) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.youtubeResults.isNotEmpty) {
      return _buildResponsiveCards(
        context,
        state.youtubeResults.map((r) {
          final existing = state.videos.where((v) => v.id == r.id).firstOrNull;
          final activeKind = existing?.mediaKind ?? (r.isExisting ? r.existingMediaKind : null);
          return _CuratedSearchCard(
            result: r,
            defaultKind: _defaultKind,
            existingKind: activeKind,
            existingGroupName: existing?.groupName ?? r.existingGroupName,
            isSubmitting: state.isSubmitting,
            onQuickAction: (kind) => _quickAdd(r, kind),
            onOpenDetail: () => _openDetail(
              CuratedVideoDetailArgs(
                mode: CuratedDetailMode.search,
                searchResult: r,
                initialKind: _defaultKind,
                initialGroupId: (state.selectedGroupId != null &&
                        state.selectedGroupId != 'UNGROUPED')
                    ? state.selectedGroupId
                    : null,
              ),
              r.id,
            ),
          );
        }).toList(),
      );
    }

    if (state.isLoading && state.videos.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.videos.isEmpty) {
      return ListView(
        children: [
          Padding(
            padding: const EdgeInsets.all(32),
            child: Center(
              child: Text(
                'No curated videos here yet. Search YouTube above or tap + from Videos, Shorts, or Songs.',
                textAlign: TextAlign.center,
                style: TextStyle(color: tokens.onSurfaceMuted),
              ),
            ),
          ),
        ],
      );
    }

    return _buildResponsiveCards(
      context,
      state.videos.map((v) {
        return _CuratedSavedCard(
          video: v,
          onTap: () => _openDetail(
            CuratedVideoDetailArgs(
              mode: CuratedDetailMode.curated,
              video: v,
            ),
            v.id,
          ),
        );
      }).toList(),
    );
  }

  Widget _buildResponsiveCards(BuildContext context, List<Widget> cards) {
    final screenClass = ScreenClass.of(context);
    final cols = screenClass == ScreenClass.compact
        ? 1
        : (screenClass == ScreenClass.medium ? 2 : 3);

    return MaxWidthBox(
      child: LayoutBuilder(
        builder: (context, constraints) {
          const padding = 12.0;
          const gap = 10.0;
          final available = (constraints.maxWidth - padding * 2).clamp(260.0, 1200.0);
          final cardWidth = cols == 1
              ? available
              : (available - gap * (cols - 1)) / cols;
          return SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(padding),
            child: Wrap(
              spacing: gap,
              runSpacing: gap,
              children: cards
                  .map((c) => SizedBox(width: cardWidth, child: c))
                  .toList(),
            ),
          );
        },
      ),
    );
  }

  String _kindLabel(String kind) {
    switch (kind) {
      case 'SHORT':
        return 'Short';
      case 'SONG':
        return 'Song';
      default:
        return 'Video';
    }
  }
}

class _CuratedSearchCard extends StatelessWidget {
  final YoutubeSearchResult result;
  final String defaultKind;
  final String? existingKind;
  final String? existingGroupName;
  final bool isSubmitting;
  final ValueChanged<String> onQuickAction;
  final VoidCallback onOpenDetail;

  const _CuratedSearchCard({
    required this.result,
    required this.defaultKind,
    this.existingKind,
    this.existingGroupName,
    required this.isSubmitting,
    required this.onQuickAction,
    required this.onOpenDetail,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: existingKind != null
              ? tokens.accent.withValues(alpha: 0.45)
              : tokens.surfaceBorder,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: onOpenDetail,
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Thumb140(
                    url: result.thumbnail,
                    duration: result.duration,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          result.title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                            color: tokens.onSurface,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          result.channelName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                        if (existingKind != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            '${existingGroupName ?? 'Ungrouped'} · $existingKind',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: tokens.accent,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          Divider(height: 1, color: tokens.surfaceBorder),
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 6, 6, 8),
            child: Row(
              children: [
                Expanded(
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      _KindPill(
                        icon: Icons.play_circle_outline_rounded,
                        label: 'Video',
                        active: existingKind == 'VIDEO',
                        hinted: existingKind == null && defaultKind == 'VIDEO',
                        onTap: isSubmitting ? null : () => onQuickAction('VIDEO'),
                      ),
                      _KindPill(
                        icon: Icons.bolt_rounded,
                        label: 'Short',
                        active: existingKind == 'SHORT',
                        hinted: existingKind == null && defaultKind == 'SHORT',
                        onTap: isSubmitting ? null : () => onQuickAction('SHORT'),
                      ),
                      _KindPill(
                        icon: Icons.music_note_rounded,
                        label: 'Song',
                        active: existingKind == 'SONG',
                        hinted: existingKind == null && defaultKind == 'SONG',
                        onTap: isSubmitting ? null : () => onQuickAction('SONG'),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Play & Choose Group',
                  icon: Icon(
                    Icons.chevron_right_rounded,
                    color: tokens.onSurfaceMuted,
                  ),
                  onPressed: onOpenDetail,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CuratedSavedCard extends StatelessWidget {
  final Video video;
  final VoidCallback onTap;

  const _CuratedSavedCard({
    required this.video,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final kind = video.mediaKind ?? video.type ?? 'VIDEO';

    return Material(
      color: tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _Thumb140(url: video.thumbnailUrl, duration: video.duration),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      video.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: tokens.onSurface,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      video.channelTitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        if (video.groupName != null) ...[
                          GroupAvatar(
                            iconName: video.groupIconName,
                            iconColor: video.groupIconColor,
                            size: 16,
                          ),
                          const SizedBox(width: 5),
                        ],
                        Expanded(
                          child: Text(
                            '${video.groupName ?? 'Ungrouped'} · $kind',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Thumb140 extends StatelessWidget {
  final String url;
  final String? duration;

  const _Thumb140({required this.url, this.duration});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return SizedBox(
      width: 132,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              CachedNetworkImage(
                imageUrl: url,
                fit: BoxFit.cover,
                errorWidget: (_, __, ___) =>
                    Container(color: tokens.surfaceVariant),
              ),
              if (duration != null &&
                  duration!.isNotEmpty &&
                  duration != '0:00')
                Positioned(
                  right: 5,
                  bottom: 5,
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                    decoration: BoxDecoration(
                      color: tokens.scrim.withValues(alpha: 0.78),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      duration!,
                      style: TextStyle(
                        color: tokens.onScrim,
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _KindPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final bool hinted;
  final VoidCallback? onTap;

  const _KindPill({
    required this.icon,
    required this.label,
    this.active = false,
    this.hinted = false,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final bg = active
        ? tokens.accent.withValues(alpha: 0.14)
        : tokens.surfaceVariant;
    final fg = active ? tokens.accent : tokens.onSurface;
    final border = active
        ? tokens.accent.withValues(alpha: 0.6)
        : (hinted ? tokens.accent.withValues(alpha: 0.35) : Colors.transparent);

    return Material(
      color: bg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 15, color: fg),
              const SizedBox(width: 4),
              Text(
                label,
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: fg,
                    ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
