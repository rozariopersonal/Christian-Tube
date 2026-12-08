import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../auth/auth_service.dart';
import '../controllers/curated_videos_controller.dart';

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
  late String _addKind;
  String? _addGroupId;

  @override
  void initState() {
    super.initState();
    final k = widget.initialKind?.toUpperCase();
    _addKind = (k == 'SHORT' || k == 'SONG') ? k! : 'VIDEO';
    if (_authService.isAdmin) {
      _controller.loadInitial(includeAdminGroups: true);
    }
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  bool _looksLikeUrlOrId(String value) {
    final t = value.trim();
    return t.contains('youtube.com') ||
        t.contains('youtu.be') ||
        RegExp(r'^[a-zA-Z0-9_-]{11}$').hasMatch(t);
  }

  Future<void> _addDirect(String urlOrId, {String? overrideKind}) async {
    final created = await _controller.addCuratedVideo(
      urlOrId: urlOrId,
      mediaKind: overrideKind ?? _addKind,
      groupId: _addGroupId,
    );
    if (!mounted) return;
    if (created != null) {
      _inputCtrl.clear();
      _controller.clearYoutubeResults();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Added "${created.title}"')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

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
          IconButton(
            icon: const Icon(Icons.folder_outlined),
            tooltip: 'Manage Groups',
            onPressed: () async {
              await context.push('/video-groups/edit');
              if (mounted) {
                _controller.loadInitial(includeAdminGroups: true);
              }
            },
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

          return RefreshIndicator(
            onRefresh: () => _controller.loadInitial(includeAdminGroups: true),
            child: MaxWidthBox(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: tokens.surface,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: tokens.surfaceBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _inputCtrl,
                                decoration: InputDecoration(
                                  labelText: 'Search YouTube or paste URL / ID',
                                  filled: true,
                                  fillColor: tokens.surfaceVariant,
                                  border: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(10),
                                    borderSide:
                                        BorderSide(color: tokens.surfaceBorder),
                                  ),
                                ),
                                onSubmitted: (v) {
                                  if (_looksLikeUrlOrId(v)) {
                                    _addDirect(v);
                                  } else {
                                    _controller.searchYoutube(v);
                                  }
                                },
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton.filledTonal(
                              tooltip: 'Search YouTube',
                              onPressed: state.isSearchingYoutube
                                  ? null
                                  : () => _controller
                                      .searchYoutube(_inputCtrl.text),
                              icon: state.isSearchingYoutube
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                          strokeWidth: 2),
                                    )
                                  : const Icon(Icons.search_rounded),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        SegmentedButton<String>(
                          segments: const [
                            ButtonSegment(value: 'VIDEO', label: Text('Video')),
                            ButtonSegment(value: 'SHORT', label: Text('Short')),
                            ButtonSegment(value: 'SONG', label: Text('Song')),
                          ],
                          selected: {_addKind},
                          onSelectionChanged: (sel) =>
                              setState(() => _addKind = sel.first),
                        ),
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            ChoiceChip(
                              label: const Text('No Group'),
                              selected: _addGroupId == null,
                              onSelected: (_) =>
                                  setState(() => _addGroupId = null),
                            ),
                            ...state.groups.map(
                              (g) => ChoiceChip(
                                avatar: GroupAvatar(
                                  iconName: g.iconName,
                                  iconColor: g.iconColor,
                                  size: 18,
                                ),
                                label: Text(g.name),
                                selected: _addGroupId == g.id,
                                onSelected: (_) =>
                                    setState(() => _addGroupId = g.id),
                              ),
                            ),
                            ActionChip(
                              avatar: const Icon(Icons.add_rounded, size: 16),
                              label: const Text('Edit Groups'),
                              onPressed: () async {
                                await context.push('/video-groups/edit');
                                if (mounted) {
                                  _controller.loadInitial(
                                      includeAdminGroups: true);
                                }
                              },
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        FilledButton.icon(
                          onPressed: state.isSubmitting
                              ? null
                              : () {
                                  final v = _inputCtrl.text.trim();
                                  if (v.isEmpty) return;
                                  if (_looksLikeUrlOrId(v)) {
                                    _addDirect(v);
                                  } else {
                                    _controller.searchYoutube(v);
                                  }
                                },
                          icon: const Icon(Icons.add_rounded),
                          label: Text(state.isSubmitting ? 'Adding...' : 'Add'),
                        ),
                      ],
                    ),
                  ),
                  if (state.errorMessage != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      state.errorMessage!,
                      style: TextStyle(color: theme.colorScheme.error),
                    ),
                  ],
                  if (state.youtubeResults.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(
                      'YouTube Search Results',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    ...state.youtubeResults.map(
                      (r) => Card(
                        color: tokens.surface,
                        child: ListTile(
                          leading: ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: CachedNetworkImage(
                              imageUrl: r.thumbnail,
                              width: 68,
                              height: 38,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) =>
                                  Container(color: tokens.surfaceVariant),
                            ),
                          ),
                          title: Text(
                            r.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          subtitle: Text(
                            '${r.channelName}${r.duration != null ? ' · ${r.duration}' : ''}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: FilledButton.tonal(
                            onPressed: state.isSubmitting
                                ? null
                                : () => _addDirect(
                                      r.id,
                                      overrideKind: r.isShort ? 'SHORT' : _addKind,
                                    ),
                            child: const Text('Add'),
                          ),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  Text(
                    'Curated Library (${state.videos.length})',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (state.isLoading && state.videos.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (state.videos.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Center(
                        child: Text(
                          'No curated videos yet',
                          style: TextStyle(color: tokens.onSurfaceMuted),
                        ),
                      ),
                    )
                  else
                    ...state.videos.map(
                      (v) => Card(
                        color: tokens.surface,
                        child: ListTile(
                          leading: ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: CachedNetworkImage(
                              imageUrl: v.thumbnailUrl,
                              width: 68,
                              height: 38,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) =>
                                  Container(color: tokens.surfaceVariant),
                            ),
                          ),
                          title: Text(
                            v.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          subtitle: Text(
                            [
                              v.mediaKind ?? v.type ?? 'VIDEO',
                              if (v.groupName != null) v.groupName!,
                              v.channelTitle,
                            ].join(' · '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: const Icon(Icons.chevron_right_rounded),
                          onTap: () async {
                            final changed = await context.push<bool>(
                              '/curated-videos/${v.id}',
                              extra: v,
                            );
                            if (changed == true && mounted) {
                              _controller.loadInitial(includeAdminGroups: true);
                            }
                          },
                        ),
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
