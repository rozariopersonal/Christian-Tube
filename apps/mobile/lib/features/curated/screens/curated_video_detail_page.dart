import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:youtube_player_flutter/youtube_player_flutter.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/video.dart';
import '../../../core/models/video_group.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../auth/auth_service.dart';
import '../services/curated_videos_service.dart';
import '../services/video_groups_service.dart';

class CuratedVideoDetailPage extends StatefulWidget {
  final String videoId;
  final Video? initialVideo;

  const CuratedVideoDetailPage({
    super.key,
    required this.videoId,
    this.initialVideo,
  });

  @override
  State<CuratedVideoDetailPage> createState() => _CuratedVideoDetailPageState();
}

class _CuratedVideoDetailPageState extends State<CuratedVideoDetailPage> {
  final CuratedVideosService _service = CuratedVideosService();
  final VideoGroupsService _groupsService = VideoGroupsService();
  final AuthService _authService = AuthService();

  Video? _video;
  List<VideoGroup> _groups = const [];
  bool _loading = true;
  bool _saving = false;

  late YoutubePlayerController _ytController;
  final TextEditingController _titleCtrl = TextEditingController();
  String _mediaKind = 'VIDEO';
  String? _selectedGroupId;

  @override
  void initState() {
    super.initState();
    _video = widget.initialVideo;
    _ytController = YoutubePlayerController(
      initialVideoId: widget.videoId,
      flags: const YoutubePlayerFlags(
        autoPlay: false,
        mute: false,
      ),
    );
    _load();
  }

  @override
  void dispose() {
    _ytController.dispose();
    _titleCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _video != null
            ? Future.value(_video)
            : _service.fetchVideoById(widget.videoId),
        _groupsService.fetchAdminGroups(),
      ]);
      final video = results[0] as Video?;
      final groups = results[1] as List<VideoGroup>;
      if (mounted) {
        setState(() {
          _video = video;
          _groups = groups;
          if (video != null) {
            _titleCtrl.text = video.title;
            _mediaKind = video.mediaKind ??
                (video.type == 'SHORT'
                    ? 'SHORT'
                    : (video.category == 'Songs' ? 'SONG' : 'VIDEO'));
            _selectedGroupId = video.groupId;
          }
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final updated = await _service.updateCuratedVideo(
        widget.videoId,
        mediaKind: _mediaKind,
        groupId: _selectedGroupId,
        clearGroup: _selectedGroupId == null,
        titleOverride: _titleCtrl.text.trim(),
      );
      if (mounted) {
        setState(() {
          _video = updated;
          _saving = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Updated curated video')),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Update failed: $e')),
        );
      }
    }
  }

  Future<void> _delete() async {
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
    await _service.deleteCuratedVideo(widget.videoId);
    if (mounted) {
      context.pop(true);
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
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: const Text('Curated Video Details'),
        actions: [
          IconButton(
            icon: Icon(Icons.delete_outline, color: theme.colorScheme.error),
            tooltip: 'Remove',
            onPressed: _delete,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : MaxWidthBox(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: AspectRatio(
                      aspectRatio: 16 / 9,
                      child: YoutubePlayer(controller: _ytController),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_video != null) ...[
                    Text(
                      _video!.channelTitle,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  TextField(
                    controller: _titleCtrl,
                    decoration: InputDecoration(
                      labelText: 'Title',
                      filled: true,
                      fillColor: tokens.surfaceVariant,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: BorderSide(color: tokens.surfaceBorder),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Media Type',
                    style: theme.textTheme.labelMedium?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'VIDEO', label: Text('Video')),
                      ButtonSegment(value: 'SHORT', label: Text('Short')),
                      ButtonSegment(value: 'SONG', label: Text('Song')),
                    ],
                    selected: {_mediaKind},
                    onSelectionChanged: (sel) =>
                        setState(() => _mediaKind = sel.first),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'Group',
                    style: theme.textTheme.labelMedium?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: const Text('None'),
                        selected: _selectedGroupId == null,
                        onSelected: (_) =>
                            setState(() => _selectedGroupId = null),
                      ),
                      ..._groups.map(
                        (g) => ChoiceChip(
                          avatar: GroupAvatar(
                            iconName: g.iconName,
                            iconColor: g.iconColor,
                            size: 18,
                          ),
                          label: Text(g.name),
                          selected: _selectedGroupId == g.id,
                          onSelected: (_) =>
                              setState(() => _selectedGroupId = g.id),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _saving ? null : _save,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(double.infinity, 48),
                    ),
                    child: Text(_saving ? 'Saving...' : 'Save Changes'),
                  ),
                ],
              ),
            ),
    );
  }
}
