import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/video_group.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../search/widgets/search_chip_button.dart';
import '../../search/widgets/search_header_bar.dart';
import '../controllers/curated_videos_controller.dart';
import 'curated_video_detail_page.dart';

class SubmitVideoPage extends StatefulWidget {
  final String? initialKind;
  final CuratedVideosController? controller;

  const SubmitVideoPage({
    super.key,
    this.initialKind,
    this.controller,
  });

  @override
  State<SubmitVideoPage> createState() => _SubmitVideoPageState();
}

class _SubmitVideoPageState extends State<SubmitVideoPage> {
  late final CuratedVideosController _controller =
      widget.controller ?? CuratedVideosController();
  late final bool _ownsController = widget.controller == null;

  final TextEditingController _searchCtrl = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  late String _defaultKind;
  bool _submitted = false;

  @override
  void initState() {
    super.initState();
    final k = widget.initialKind?.toUpperCase();
    _defaultKind = (k == 'SHORT' || k == 'SONG') ? k! : 'VIDEO';
    _controller.loadInitial(includeAdminGroups: false);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _searchFocus.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _quickSubmit(YoutubeSearchResult r, String kind) async {
    final state = _controller.state;
    final ok = await _controller.submitVideoRequest(
      youtubeUrl: r.url ?? 'https://www.youtube.com/watch?v=${r.id}',
      youtubeVideoId: r.id,
      title: r.title,
      thumbnail: r.thumbnail,
      channelName: r.channelName,
      duration: r.duration,
      mediaKind: kind,
      groupId: state.selectedGroupId,
    );
    if (!mounted) return;
    if (ok) {
      setState(() => _submitted = true);
    }
  }

  Future<void> _openSubmitDetail(YoutubeSearchResult r) async {
    final state = _controller.state;
    final submitted = await context.push<bool>(
      '/curated-videos/${r.id}',
      extra: CuratedVideoDetailArgs(
        mode: CuratedDetailMode.submit,
        searchResult: r,
        initialKind: _defaultKind,
        initialGroupId: state.selectedGroupId,
      ),
    );
    if (submitted == true && mounted) {
      setState(() => _submitted = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: const Text('Submit Video'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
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
        ],
      ),
      body: ListenableBuilder(
        listenable: _controller,
        builder: (context, _) {
          final state = _controller.state;

          if (_submitted) {
            return Center(
              child: MaxWidthBox(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.check_circle_outline_rounded,
                      size: 56,
                      color: tokens.accent,
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'Submission Received',
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'An admin will review your submission before it goes live.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: tokens.onSurfaceMuted),
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: () {
                        _searchCtrl.clear();
                        _controller.clearYoutubeResults();
                        setState(() => _submitted = false);
                      },
                      child: const Text('Submit Another'),
                    ),
                  ],
                ),
              ),
            );
          }

          return Column(
            children: [
              SearchHeaderBar(
                controller: _searchCtrl,
                focusNode: _searchFocus,
                autofocus: false,
                hintText: 'Search YouTube or paste URL...',
                onSubmitted: (q) => _controller.searchYoutube(q),
                onClear: () => _controller.clearYoutubeResults(),
              ),
              if (state.groups.isNotEmpty)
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
                            label: 'Any Group',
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
                child: _buildResultsBody(context, state),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildResultsBody(BuildContext context, CuratedVideosState state) {
    final tokens = context.tokens;

    if (state.isSearchingYoutube) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.youtubeResults.isEmpty) {
      return Center(
        child: MaxWidthBox(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.video_library_outlined,
                size: 48,
                color: tokens.onSurfaceMuted,
              ),
              const SizedBox(height: 12),
              Text(
                'Search YouTube or paste a YouTube URL above to submit a video, short, or song for review.',
                textAlign: TextAlign.center,
                style: TextStyle(color: tokens.onSurfaceMuted),
              ),
            ],
          ),
        ),
      );
    }

    final screenClass = ScreenClass.of(context);
    final cols = screenClass == ScreenClass.compact
        ? 1
        : (screenClass == ScreenClass.medium ? 2 : 3);

    return MaxWidthBox(
      child: LayoutBuilder(
        builder: (context, constraints) {
          const padding = 12.0;
          const gap = 10.0;
          final available =
              (constraints.maxWidth - padding * 2).clamp(260.0, 1200.0);
          final cardWidth =
              cols == 1 ? available : (available - gap * (cols - 1)) / cols;
          return SingleChildScrollView(
            padding: const EdgeInsets.all(padding),
            child: Wrap(
              spacing: gap,
              runSpacing: gap,
              children: state.youtubeResults.map((r) {
                return SizedBox(
                  width: cardWidth,
                  child: _SubmitSearchCard(
                    result: r,
                    defaultKind: _defaultKind,
                    isSubmitting: state.isSubmitting,
                    onQuickSubmit: (kind) => _quickSubmit(r, kind),
                    onOpenDetail: () => _openSubmitDetail(r),
                  ),
                );
              }).toList(),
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

class _SubmitSearchCard extends StatelessWidget {
  final YoutubeSearchResult result;
  final String defaultKind;
  final bool isSubmitting;
  final ValueChanged<String> onQuickSubmit;
  final VoidCallback onOpenDetail;

  const _SubmitSearchCard({
    required this.result,
    required this.defaultKind,
    required this.isSubmitting,
    required this.onQuickSubmit,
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
        side: BorderSide(color: tokens.surfaceBorder),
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
                  SizedBox(
                    width: 132,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: AspectRatio(
                        aspectRatio: 16 / 9,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            CachedNetworkImage(
                              imageUrl: result.thumbnail,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) =>
                                  Container(color: tokens.surfaceVariant),
                            ),
                            if (result.duration != null &&
                                result.duration!.isNotEmpty &&
                                result.duration != '0:00')
                              Positioned(
                                right: 5,
                                bottom: 5,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 5,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: tokens.scrim.withValues(alpha: 0.78),
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Text(
                                    result.duration!,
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
                      _SubmitKindPill(
                        icon: Icons.play_circle_outline_rounded,
                        label: 'Submit Video',
                        hinted: defaultKind == 'VIDEO',
                        onTap: isSubmitting ? null : () => onQuickSubmit('VIDEO'),
                      ),
                      _SubmitKindPill(
                        icon: Icons.bolt_rounded,
                        label: 'Submit Short',
                        hinted: defaultKind == 'SHORT',
                        onTap: isSubmitting ? null : () => onQuickSubmit('SHORT'),
                      ),
                      _SubmitKindPill(
                        icon: Icons.music_note_rounded,
                        label: 'Submit Song',
                        hinted: defaultKind == 'SONG',
                        onTap: isSubmitting ? null : () => onQuickSubmit('SONG'),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Play & Suggest Group',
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

class _SubmitKindPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool hinted;
  final VoidCallback? onTap;

  const _SubmitKindPill({
    required this.icon,
    required this.label,
    this.hinted = false,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final fg = hinted ? tokens.accent : tokens.onSurface;
    return Material(
      color: hinted
          ? tokens.accent.withValues(alpha: 0.12)
          : tokens.surfaceVariant,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(
          color: hinted
              ? tokens.accent.withValues(alpha: 0.45)
              : Colors.transparent,
        ),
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
