import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/video.dart';
import '../../../core/models/video_group.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../auth/auth_service.dart';
import '../services/curated_videos_service.dart';
import '../services/video_groups_service.dart';

enum CuratedDetailMode { curated, search, request, submit }

class CuratedVideoDetailArgs {
  final CuratedDetailMode mode;
  final Video? video;
  final YoutubeSearchResult? searchResult;
  final VideoRequestItem? requestItem;
  final String? initialKind;
  final String? initialGroupId;

  const CuratedVideoDetailArgs({
    this.mode = CuratedDetailMode.curated,
    this.video,
    this.searchResult,
    this.requestItem,
    this.initialKind,
    this.initialGroupId,
  });
}

class CuratedVideoDetailPage extends StatefulWidget {
  final String videoId;
  final Video? initialVideo;
  final CuratedVideoDetailArgs? args;
  final CuratedVideosService? service;
  final VideoGroupsService? groupsService;
  final AuthService? authService;
  final WidgetBuilder? playerBuilder;

  const CuratedVideoDetailPage({
    super.key,
    required this.videoId,
    this.initialVideo,
    this.args,
    this.service,
    this.groupsService,
    this.authService,
    this.playerBuilder,
  });

  @override
  State<CuratedVideoDetailPage> createState() => _CuratedVideoDetailPageState();
}

class _CuratedVideoDetailPageState extends State<CuratedVideoDetailPage> {
  late final CuratedVideosService _service =
      widget.service ?? CuratedVideosService();
  late final VideoGroupsService _groupsService =
      widget.groupsService ?? VideoGroupsService();
  late final AuthService _authService = widget.authService ?? AuthService();

  late CuratedDetailMode _mode;
  Video? _video;
  YoutubeSearchResult? _searchResult;
  VideoRequestItem? _requestItem;
  List<VideoGroup> _groups = const [];
  bool _loading = true;
  bool _saving = false;

  late YoutubePlayerController _ytController;
  String _mediaKind = 'VIDEO';
  String? _selectedGroupId;
  bool _showNewGroupInline = false;
  final TextEditingController _newGroupNameCtrl = TextEditingController();
  final TextEditingController _notesCtrl = TextEditingController();
  String _inlineIcon = 'menu_book';
  String _inlineColor = 'secondary';
  String? _suggestedGroupName;

  @override
  void initState() {
    super.initState();
    final args = widget.args;
    _mode = args?.mode ??
        (widget.initialVideo != null
            ? CuratedDetailMode.curated
            : CuratedDetailMode.curated);
    _video = args?.video ?? widget.initialVideo;
    _searchResult = args?.searchResult;
    _requestItem = args?.requestItem;

    final k = (args?.initialKind ??
            _video?.mediaKind ??
            _requestItem?.mediaKind ??
            (_searchResult?.isShort == true ? 'SHORT' : null))
        ?.toUpperCase();
    _mediaKind = (k == 'SHORT' || k == 'SONG') ? k! : 'VIDEO';
    _selectedGroupId = args?.initialGroupId ?? _video?.groupId ?? _requestItem?.groupId;
    if (_requestItem?.suggestedGroupName != null &&
        _requestItem!.suggestedGroupName!.isNotEmpty) {
      _suggestedGroupName = _requestItem!.suggestedGroupName;
    }

    final ytId = _effectiveVideoId;
    _ytController = YoutubePlayerController(
      initialVideoId: ytId,
      flags: const YoutubePlayerFlags(
        autoPlay: false,
        mute: false,
      ),
    );
    _load();
  }

  String get _effectiveVideoId {
    if (_searchResult != null && _searchResult!.id.isNotEmpty) {
      return _searchResult!.id;
    }
    if (_requestItem?.videoId != null && _requestItem!.videoId!.isNotEmpty) {
      return _requestItem!.videoId!;
    }
    if (_video != null && _video!.id.isNotEmpty) {
      return _video!.id;
    }
    return widget.videoId;
  }

  String get _displayTitle =>
      _searchResult?.title ??
      _requestItem?.title ??
      _video?.title ??
      'YouTube Video';

  String get _displayChannel =>
      _searchResult?.channelName ??
      _requestItem?.channelName ??
      _video?.channelTitle ??
      'YouTube';

  String get _displaySubtitle {
    if (_mode == CuratedDetailMode.request) {
      final by = _requestItem?.requesterEmail;
      return by != null && by.isNotEmpty
          ? 'Pending request · $by'
          : 'Pending request';
    }
    if (_searchResult?.isChannelSynced == true ||
        (_video != null && _video!.channelId.isNotEmpty)) {
      return 'Source channel synced';
    }
    return 'Source channel not synced';
  }

  String? get _displayStats {
    if (_searchResult?.duration != null && _searchResult!.duration!.isNotEmpty) {
      return _searchResult!.duration;
    }
    if (_requestItem?.duration != null && _requestItem!.duration!.isNotEmpty) {
      return _requestItem!.duration;
    }
    return _video?.duration;
  }

  @override
  void dispose() {
    _ytController.dispose();
    _newGroupNameCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final isAdmin = _authService.isAdmin && _mode != CuratedDetailMode.submit;
      final groupsFuture = isAdmin
          ? _groupsService.fetchAdminGroups()
          : _groupsService.fetchPublicGroups(forceRefresh: true);

      Video? loadedVideo = _video;
      if (loadedVideo == null &&
          _mode == CuratedDetailMode.curated &&
          widget.videoId.isNotEmpty) {
        loadedVideo = await _service.fetchVideoById(widget.videoId);
      }
      final groups = await groupsFuture;

      if (!mounted) return;
      setState(() {
        _video = loadedVideo;
        _groups = groups;
        if (loadedVideo != null && _mode == CuratedDetailMode.curated) {
          _mediaKind = loadedVideo.mediaKind ??
              (loadedVideo.type == 'SHORT'
                  ? 'SHORT'
                  : (loadedVideo.category == 'Songs' ? 'SONG' : 'VIDEO'));
          _selectedGroupId = loadedVideo.groupId;
        }
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createOrAttachInlineGroup() async {
    final name = _newGroupNameCtrl.text.trim();
    if (name.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a group name')),
      );
      return;
    }
    if (_mode == CuratedDetailMode.submit) {
      setState(() {
        _suggestedGroupName = name;
        _selectedGroupId = null;
        _showNewGroupInline = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Suggested group "$name" attached — tap Submit')),
      );
      return;
    }

    setState(() => _saving = true);
    try {
      final created = await _groupsService.createGroup(
        name: name,
        iconName: _inlineIcon,
        iconColor: _inlineColor,
      );
      if (!mounted) return;
      final refreshed = await _groupsService.fetchAdminGroups();
      if (!mounted) return;
      setState(() {
        _groups = refreshed;
        _selectedGroupId = created.id;
        _showNewGroupInline = false;
        _newGroupNameCtrl.clear();
        _saving = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Created "${created.name}"')),
      );
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to create group: $e')),
        );
      }
    }
  }

  Future<void> _commitPrimaryAction() async {
    setState(() => _saving = true);
    try {
      if (_mode == CuratedDetailMode.submit) {
        final ytId = _effectiveVideoId;
        await _service.submitVideoRequest(
          youtubeUrl: _searchResult?.url ?? 'https://www.youtube.com/watch?v=$ytId',
          youtubeVideoId: ytId,
          title: _searchResult?.title,
          thumbnail: _searchResult?.thumbnail,
          channelName: _searchResult?.channelName,
          duration: _searchResult?.duration,
          mediaKind: _mediaKind,
          groupId: _selectedGroupId,
          suggestedGroupName: _suggestedGroupName,
          requestedGroupIcon: _suggestedGroupName != null ? _inlineIcon : null,
          note: _notesCtrl.text.trim(),
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Submitted for admin approval')),
        );
        context.pop(true);
        return;
      }

      if (_mode == CuratedDetailMode.search) {
        await _service.addCuratedVideo(
          urlOrId: _effectiveVideoId,
          mediaKind: _mediaKind,
          groupId: _selectedGroupId,
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Added to Curated Videos')),
        );
        context.pop(true);
        return;
      }

      if (_mode == CuratedDetailMode.request && _requestItem != null) {
        await _service.approveVideoRequest(
          _requestItem!.id,
          mediaKind: _mediaKind,
          groupId: _selectedGroupId,
          newGroupName: _selectedGroupId == null ? _suggestedGroupName : null,
          newGroupIconName: _selectedGroupId == null && _suggestedGroupName != null
              ? _inlineIcon
              : null,
          newGroupIconColor: _selectedGroupId == null && _suggestedGroupName != null
              ? _inlineColor
              : null,
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Request approved')),
        );
        context.pop(true);
        return;
      }

      final updated = await _service.updateCuratedVideo(
        _effectiveVideoId,
        mediaKind: _mediaKind,
        groupId: _selectedGroupId,
        clearGroup: _selectedGroupId == null,
      );
      if (!mounted) return;
      setState(() {
        _video = updated;
        _saving = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Saved changes')),
      );
      context.pop(true);
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Action failed: $e')),
        );
      }
    }
  }

  Future<void> _rejectRequest() async {
    if (_requestItem == null) return;
    setState(() => _saving = true);
    try {
      await _service.rejectVideoRequest(_requestItem!.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Request rejected')),
      );
      context.pop(true);
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Reject failed: $e')),
        );
      }
    }
  }

  Future<void> _removeCurated() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove curated video?'),
        content: const Text(
          'This removes the video from feeds, groups, and curated audio series.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
              foregroundColor: Theme.of(ctx).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _saving = true);
    try {
      await _service.deleteCuratedVideo(_effectiveVideoId);
      if (mounted) context.pop(true);
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Remove failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final screenClass = ScreenClass.of(context);
    final isWide = screenClass != ScreenClass.compact;

    if (!_authService.isAdmin && _mode != CuratedDetailMode.submit) {
      return Scaffold(
        backgroundColor: tokens.background,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          title: const Text('Curated Video'),
        ),
        body: Center(
          child: FilledButton(
            onPressed: () => context.go('/feed'),
            child: const Text('Back to Home'),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: tokens.background,
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : isWide
                ? _buildWideLayout(context)
                : _buildCompactLayout(context),
      ),
    );
  }

  Widget _buildPlayer(BuildContext context, {bool rounded = false}) {
    final child = AspectRatio(
      aspectRatio: 16 / 9,
      child: widget.playerBuilder != null
          ? widget.playerBuilder!(context)
          : YoutubePlayer(controller: _ytController),
    );
    if (!rounded) return child;
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: child,
    );
  }

  Widget _buildMetaAndActions(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final stats = _displayStats;
    final initial =
        _displayChannel.isNotEmpty ? _displayChannel[0].toUpperCase() : 'Y';

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _displayTitle,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
              fontSize: 18,
              color: tokens.onSurface,
            ),
          ),
          if (stats != null && stats.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              stats,
              style: theme.textTheme.bodySmall?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              CircleAvatar(
                radius: 19,
                backgroundColor: context.primary.withValues(alpha: 0.14),
                child: Text(
                  initial,
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: context.primary,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _displayChannel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: tokens.onSurface,
                      ),
                    ),
                    Text(
                      _displaySubtitle,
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
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _DetailActionPill(
                  icon: Icons.play_circle_outline_rounded,
                  label: 'Video',
                  active: _mediaKind == 'VIDEO',
                  onTap: () => setState(() => _mediaKind = 'VIDEO'),
                ),
                const SizedBox(width: 8),
                _DetailActionPill(
                  icon: Icons.bolt_rounded,
                  label: 'Short',
                  active: _mediaKind == 'SHORT',
                  onTap: () => setState(() => _mediaKind = 'SHORT'),
                ),
                const SizedBox(width: 8),
                _DetailActionPill(
                  icon: Icons.music_note_rounded,
                  label: 'Song',
                  active: _mediaKind == 'SONG',
                  onTap: () => setState(() => _mediaKind = 'SONG'),
                ),
                const SizedBox(width: 8),
                _DetailActionPill(
                  icon: _primaryIcon,
                  label: _saving ? 'Working...' : _primaryLabel,
                  primary: true,
                  onTap: _saving ? null : _commitPrimaryAction,
                ),
                if (_mode == CuratedDetailMode.curated) ...[
                  const SizedBox(width: 8),
                  _DetailActionPill(
                    icon: Icons.delete_outline_rounded,
                    label: 'Remove',
                    onTap: _saving ? null : _removeCurated,
                  ),
                ] else if (_mode == CuratedDetailMode.request) ...[
                  const SizedBox(width: 8),
                  _DetailActionPill(
                    icon: Icons.close_rounded,
                    label: 'Reject',
                    onTap: _saving ? null : _rejectRequest,
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  IconData get _primaryIcon {
    switch (_mode) {
      case CuratedDetailMode.submit:
        return Icons.send_rounded;
      case CuratedDetailMode.request:
        return Icons.check_rounded;
      case CuratedDetailMode.curated:
        return Icons.check_rounded;
      case CuratedDetailMode.search:
        return Icons.add_rounded;
    }
  }

  String get _primaryLabel {
    switch (_mode) {
      case CuratedDetailMode.submit:
        return 'Submit';
      case CuratedDetailMode.request:
        return 'Approve';
      case CuratedDetailMode.curated:
        return 'Save';
      case CuratedDetailMode.search:
        return 'Add';
    }
  }

  Widget _buildGroupSection(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final isSubmit = _mode == CuratedDetailMode.submit;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  isSubmit ? 'Suggest Group' : 'Group',
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.4,
                  ),
                ),
              ),
              _DetailActionPill(
                icon: Icons.add_rounded,
                label: isSubmit ? 'Suggest New' : 'New Group',
                compact: true,
                onTap: () =>
                    setState(() => _showNewGroupInline = !_showNewGroupInline),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (_showNewGroupInline) ...[
            Material(
              color: tokens.surface,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: tokens.surfaceBorder),
              ),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextField(
                      controller: _newGroupNameCtrl,
                      decoration: InputDecoration(
                        hintText: isSubmit
                            ? 'Suggested group name...'
                            : 'Group name...',
                        isDense: true,
                        filled: true,
                        fillColor: tokens.surfaceVariant,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: BorderSide(color: tokens.surfaceBorder),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: kGroupIcons.entries.take(8).map((entry) {
                        final selected = entry.key == _inlineIcon;
                        return InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: () => setState(() => _inlineIcon = entry.key),
                          child: Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: selected
                                  ? tokens.accent.withValues(alpha: 0.14)
                                  : tokens.surfaceVariant,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: selected
                                    ? tokens.accent
                                    : tokens.surfaceBorder,
                              ),
                            ),
                            child: Icon(
                              entry.value,
                              size: 18,
                              color: selected ? tokens.accent : tokens.onSurface,
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: kGroupColorKeys.map((c) {
                          final selected = c == _inlineColor;
                          return Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              avatar: GroupAvatar(
                                iconName: _inlineIcon,
                                iconColor: c,
                                size: 18,
                              ),
                              label: Text(c),
                              selected: selected,
                              onSelected: (_) =>
                                  setState(() => _inlineColor = c),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                    const SizedBox(height: 10),
                    FilledButton(
                      onPressed: _saving ? null : _createOrAttachInlineGroup,
                      child: Text(
                        isSubmit ? 'Use Suggested Group' : 'Create Group',
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
          ],
          if (_suggestedGroupName != null && _selectedGroupId == null) ...[
            _GroupOptionRow(
              icon: GroupAvatar(
                iconName: _inlineIcon,
                iconColor: _inlineColor,
                size: 32,
              ),
              label: 'Suggested: $_suggestedGroupName',
              selected: true,
              onTap: () => setState(() => _suggestedGroupName = null),
            ),
            const SizedBox(height: 6),
          ],
          _GroupOptionRow(
            icon: GroupAvatar(
              iconName: 'folder',
              iconColor: 'accent',
              size: 32,
            ),
            label: 'Ungrouped',
            selected: _selectedGroupId == null && _suggestedGroupName == null,
            onTap: () => setState(() {
              _selectedGroupId = null;
              _suggestedGroupName = null;
            }),
          ),
          const SizedBox(height: 6),
          ..._groups.map((g) {
            final selected = _selectedGroupId == g.id;
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: _GroupOptionRow(
                icon: GroupAvatar(
                  iconName: g.iconName,
                  iconColor: g.iconColor,
                  size: 32,
                ),
                label: g.name,
                selected: selected,
                onTap: () => setState(() {
                  _selectedGroupId = g.id;
                  _suggestedGroupName = null;
                }),
              ),
            );
          }),
          if (isSubmit) ...[
            const SizedBox(height: 10),
            TextField(
              controller: _notesCtrl,
              maxLines: 2,
              decoration: InputDecoration(
                labelText: 'Note for admin (optional)',
                filled: true,
                fillColor: tokens.surfaceVariant,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: BorderSide(color: tokens.surfaceBorder),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildCompactLayout(BuildContext context) {
    return ListView(
      children: [
        _buildPlayer(context, rounded: false),
        _buildMetaAndActions(context),
        Divider(height: 1, color: context.tokens.surfaceBorder),
        _buildGroupSection(context),
      ],
    );
  }

  Widget _buildWideLayout(BuildContext context) {
    return MaxWidthBox(
      maxWidth: 1680,
      padding: const EdgeInsets.all(20),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 3,
            child: ListView(
              children: [
                _buildPlayer(context, rounded: true),
                _buildMetaAndActions(context),
              ],
            ),
          ),
          const SizedBox(width: 24),
          SizedBox(
            width: 360,
            child: SingleChildScrollView(
              child: _buildGroupSection(context),
            ),
          ),
        ],
      ),
    );
  }
}

class _DetailActionPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final bool primary;
  final bool compact;
  final VoidCallback? onTap;

  const _DetailActionPill({
    required this.icon,
    required this.label,
    this.active = false,
    this.primary = false,
    this.compact = false,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final bg = primary
        ? tokens.accent
        : (active ? tokens.accent.withValues(alpha: 0.14) : tokens.surfaceVariant);
    final fg = primary
        ? Theme.of(context).colorScheme.onPrimary
        : (active ? tokens.accent : tokens.onSurface);
    final side = active && !primary
        ? BorderSide(color: tokens.accent.withValues(alpha: 0.5))
        : BorderSide.none;

    return Material(
      color: bg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: side,
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(
            horizontal: compact ? 10 : 14,
            vertical: compact ? 6 : 8,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: compact ? 15 : 17, color: fg),
              const SizedBox(width: 6),
              Text(
                label,
                style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      fontSize: compact ? 12 : 13,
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

class _GroupOptionRow extends StatelessWidget {
  final Widget icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _GroupOptionRow({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Material(
      color: selected
          ? tokens.accent.withValues(alpha: 0.12)
          : tokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: selected ? tokens.accent : tokens.surfaceBorder,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              icon,
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: tokens.onSurface,
                      ),
                ),
              ),
              if (selected)
                Icon(Icons.check_rounded, size: 18, color: tokens.accent),
            ],
          ),
        ),
      ),
    );
  }
}
