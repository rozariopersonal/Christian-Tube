import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../../../features/auth/auth_service.dart';
import '../../../features/channels/channel_service.dart';
import '../../../features/curated/controllers/curated_videos_controller.dart';
import '../../../shared/ui/channel_card.dart';
import '../../../shared/ui/video_card.dart';
import '../../../shared/ui/video_thumbnail_overlays.dart';
import '../../models/channel_request.dart';
import '../../models/video.dart';
import '../../models/video_group.dart';
import '../../theme/app_tokens.dart';
import '../share_intent_parser.dart';

/// Opens the centered [ShareYoutubeDialog] popup over the active screen.
Future<bool?> showShareYoutubeDialog(
  BuildContext context, {
  required ParsedShareTarget target,
  CuratedVideosController? curatedController,
  ChannelService? channelService,
  AuthService? authService,
}) {
  return showDialog<bool>(
    context: context,
    barrierDismissible: true,
    builder: (dialogContext) => ShareYoutubeDialog(
      target: target,
      curatedController: curatedController,
      channelService: channelService,
      authService: authService,
    ),
  );
}

/// Centered modal popup for previewing and submitting/adding a YouTube video,
/// Short, or channel shared into Christian Tube.
class ShareYoutubeDialog extends StatefulWidget {
  final ParsedShareTarget target;
  final CuratedVideosController? curatedController;
  final ChannelService? channelService;
  final AuthService? authService;

  const ShareYoutubeDialog({
    super.key,
    required this.target,
    this.curatedController,
    this.channelService,
    this.authService,
  });

  @visibleForTesting
  static String formatErrorMessage(Object error) {
    if (error is DioException) {
      final status = error.response?.statusCode;
      final data = error.response?.data;
      if (data is Map && data['message'] != null) {
        final msg = data['message'];
        if (msg is List && msg.isNotEmpty) return msg.first.toString();
        return msg.toString();
      }
      if (status == 429) {
        return 'Too many requests. Please wait a moment and try again.';
      }
      if (status == 404) {
        return 'This backend environment does not support YouTube link extraction yet.';
      }
      if (status != null) {
        return 'Server returned HTTP $status. Please try again.';
      }
      return 'Network error while extracting YouTube details.';
    }
    final raw = error.toString();
    if (raw.contains('status code of 429')) {
      return 'Too many requests. Please wait a moment and try again.';
    }
    if (raw.contains('status code of 500')) {
      return 'Server error (HTTP 500) while extracting YouTube details. Please try again.';
    }
    if (raw.contains('status code of 404')) {
      return 'This backend environment does not support YouTube link extraction yet (HTTP 404).';
    }
    final statusMatch = RegExp(r'status code of (\d{3})').firstMatch(raw);
    if (statusMatch != null) {
      return 'Server returned HTTP ${statusMatch.group(1)}. Please try again.';
    }
    return raw;
  }

  @override
  State<ShareYoutubeDialog> createState() => _ShareYoutubeDialogState();
}

class _ShareYoutubeDialogState extends State<ShareYoutubeDialog> {
  late final CuratedVideosController _curatedCtrl =
      widget.curatedController ?? CuratedVideosController();
  late final bool _ownsCuratedCtrl = widget.curatedController == null;
  late final ChannelService _channelSvc =
      widget.channelService ?? ChannelService();
  late final AuthService _auth = widget.authService ?? AuthService();

  bool _loading = true;
  bool _submitting = false;
  String? _error;

  YoutubeSearchResult? _videoResult;
  Map<String, dynamic>? _channelResult;
  late String _selectedKind;
  String? _selectedGroupId;

  bool get _isAdmin {
    try {
      return _auth.isAdmin;
    } catch (_) {
      return false;
    }
  }

  @override
  void initState() {
    super.initState();
    _selectedKind = widget.target.defaultMediaKind;
    _resolveTarget();
  }

  @override
  void dispose() {
    if (_ownsCuratedCtrl) {
      _curatedCtrl.dispose();
    }
    super.dispose();
  }

  Future<void> _resolveTarget() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (widget.target.isChannel) {
        final list = await _channelSvc.searchYouTubeChannels(
          widget.target.normalizedUrl,
        );
        if (!mounted) return;
        setState(() {
          _channelResult = list.isNotEmpty ? list.first : null;
          _loading = false;
          if (_channelResult == null) {
            _error = 'Could not load channel details for this link.';
          }
        });
      } else {
        await Future.wait([
          _curatedCtrl.loadGroupsOnly(includeAdminGroups: _isAdmin),
          _curatedCtrl.searchYoutube(widget.target.normalizedUrl),
        ]);
        if (!mounted) return;
        final results = _curatedCtrl.state.youtubeResults;
        final match = results.isNotEmpty ? results.first : null;
        setState(() {
          _videoResult = match;
          if (match != null &&
              (match.isShort || widget.target.isShort) &&
              _selectedKind == 'VIDEO') {
            _selectedKind = 'SHORT';
          }
          _selectedGroupId ??= _curatedCtrl.state.selectedGroupId;
          _loading = false;
          if (_videoResult == null) {
            _error = ShareYoutubeDialog.formatErrorMessage(
              _curatedCtrl.state.errorMessage ??
                  'Could not extract video details for this link.',
            );
          }
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = ShareYoutubeDialog.formatErrorMessage(e);
      });
    }
  }

  Future<void> _submitVideo() async {
    final r = _videoResult;
    if (r == null || _submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    bool ok = false;
    String feedback;
    final targetGroupId =
        (_selectedGroupId != null && _selectedGroupId != 'UNGROUPED')
            ? _selectedGroupId
            : null;

    if (_isAdmin) {
      final created = await _curatedCtrl.addCuratedVideo(
        urlOrId: r.id,
        mediaKind: _selectedKind,
        groupId: targetGroupId,
      );
      ok = created != null;
      feedback = ok
          ? 'Added "${created.title}" to ${_selectedKind == 'SHORT' ? 'Shorts Home' : 'Video Feed'}'
          : ShareYoutubeDialog.formatErrorMessage(
              _curatedCtrl.state.errorMessage ?? 'Failed to add video',
            );
    } else {
      ok = await _curatedCtrl.submitVideoRequest(
        youtubeUrl: r.url ?? widget.target.normalizedUrl,
        youtubeVideoId: r.id,
        title: r.title,
        thumbnail: r.thumbnail,
        channelName: r.channelName,
        duration: r.duration,
        mediaKind: _selectedKind,
        groupId: targetGroupId,
      );
      feedback = ok
          ? 'Request submitted! Admins will review it shortly.'
          : ShareYoutubeDialog.formatErrorMessage(
              _curatedCtrl.state.errorMessage ?? 'Failed to submit request',
            );
    }

    if (!mounted) return;
    setState(() => _submitting = false);
    if (ok) {
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(feedback)),
      );
    } else {
      setState(() => _error = feedback);
    }
  }

  Future<void> _submitChannel() async {
    final c = _channelResult;
    if (c == null || _submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    final id = (c['id'] ?? '').toString();
    final name = (c['name'] ?? 'YouTube Channel').toString();
    final url = id.startsWith('UC')
        ? 'https://www.youtube.com/channel/$id'
        : widget.target.normalizedUrl;

    bool ok;
    String feedback;
    if (_isAdmin) {
      ok = await _channelSvc.addChannel(channelUrl: url, name: name);
      feedback = ok
          ? 'Added "$name" and queued video sync'
          : (_channelSvc.lastRequestError ?? 'Failed to add channel');
    } else {
      ok = await _channelSvc.submitChannelRequest(
        ChannelRequest(
          channelUrl: url,
          channelName: name,
          language: 'en',
          createdAt: DateTime.now(),
        ),
      );
      feedback = ok
          ? 'Channel request submitted for "$name"'
          : (_channelSvc.lastRequestError ?? 'Failed to request channel');
    }

    if (!mounted) return;
    setState(() => _submitting = false);
    if (ok) {
      Navigator.of(context).pop(true);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(feedback)),
      );
    } else {
      setState(() => _error = feedback);
    }
  }

  String _headerTitle() {
    if (widget.target.isChannel) {
      return _isAdmin ? 'Add Channel Directly' : 'Request Channel';
    }
    if (_selectedKind == 'SHORT') {
      return _isAdmin ? 'Add Short Directly' : 'Request Short';
    }
    return _isAdmin ? 'Add Video Directly' : 'Request Video';
  }

  Video _toVideoModel(YoutubeSearchResult r) {
    return Video(
      id: r.id,
      title: r.title.isNotEmpty ? r.title : 'YouTube Video',
      thumbnailUrl: r.thumbnail,
      channelId: r.channelId ?? '',
      channelTitle: r.channelName,
      channelAvatarUrl: r.channelThumbnail,
      publishedAt: DateTime.now(),
      duration: r.duration,
      mediaKind: _selectedKind,
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final size = MediaQuery.sizeOf(context);
    final maxDialogHeight = math.max(280.0, size.height * 0.88);

    return Dialog(
      backgroundColor: tokens.surface,
      insetPadding: const EdgeInsets.all(16),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 560,
          maxHeight: maxDialogHeight,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Popup Header
              Row(
                children: [
                  Expanded(
                    child: Text(
                      _headerTitle(),
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: tokens.onSurface,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    onPressed: () => Navigator.of(context).pop(false),
                    icon: Icon(Icons.close, color: tokens.onSurfaceMuted),
                  ),
                ],
              ),
              const SizedBox(height: 8),

              if (_loading)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 32),
                  child: Column(
                    children: [
                      const CircularProgressIndicator(),
                      const SizedBox(height: 12),
                      Text(
                        'Extracting details from YouTube link…',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurfaceMuted,
                        ),
                      ),
                    ],
                  ),
                )
              else if (_error != null &&
                  _videoResult == null &&
                  _channelResult == null)
                _buildErrorState(theme, tokens)
              else if (widget.target.isChannel && _channelResult != null)
                _buildChannelBody(theme, tokens, _channelResult!)
              else if (_videoResult != null)
                _buildVideoBody(theme, tokens, _videoResult!),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildErrorState(ThemeData theme, AppTokens tokens) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: theme.colorScheme.error),
          ),
          child: Text(
            _error ?? 'Something went wrong.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Close'),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: _resolveTarget,
              child: const Text('Retry'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildVideoBody(
    ThemeData theme,
    AppTokens tokens,
    YoutubeSearchResult r,
  ) {
    final alreadyExists = r.isExisting;
    final alreadyPending = r.isPending && !_isAdmin;
    final disabled = alreadyExists || alreadyPending || _submitting;
    final groups = _curatedCtrl.state.groups;

    final statusText = alreadyExists
        ? 'Already in library (${r.existingMediaKind ?? 'VIDEO'})'
        : (alreadyPending
            ? 'Request already pending'
            : (r.isChannelSynced ? 'Channel synced' : 'Ready'));

    final actionLabel = alreadyExists
        ? 'Already Added'
        : (alreadyPending
            ? 'Pending Review'
            : (_isAdmin
                ? (_selectedKind == 'SHORT'
                    ? 'Add to Shorts Home'
                    : 'Add to Video Feed')
                : 'Submit Request'));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Status pill
        Align(
          alignment: Alignment.centerLeft,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Text(
              statusText,
              style: theme.textTheme.labelMedium?.copyWith(
                color: tokens.onSurfaceMuted,
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),

        // Full-thumbnail feed/home component preview
        if (_selectedKind == 'SHORT')
          _buildShortsHomeTile(theme, tokens, r)
        else
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: tokens.background,
                border: Border.all(color: tokens.surfaceBorder),
                borderRadius: BorderRadius.circular(12),
              ),
              child: VideoCard(
                video: _toVideoModel(r),
                onTap: () {},
                showActions: false,
              ),
            ),
          ),

        const SizedBox(height: 12),

        // Kind chips
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: ['VIDEO', 'SHORT', 'SONG'].map((kind) {
            final selected = _selectedKind == kind;
            return ChoiceChip(
              label: Text(kind),
              selected: selected,
              onSelected: _submitting
                  ? null
                  : (_) => setState(() => _selectedKind = kind),
            );
          }).toList(),
        ),

        if (groups.isNotEmpty) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String?>(
            initialValue: _selectedGroupId,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'Group (optional)',
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
              ),
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 10,
              ),
            ),
            items: [
              const DropdownMenuItem<String?>(
                value: null,
                child: Text('No group'),
              ),
              ...groups
                  .where((g) => g.id != 'UNGROUPED')
                  .map(
                    (g) => DropdownMenuItem<String?>(
                      value: g.id,
                      child: Text(g.name, overflow: TextOverflow.ellipsis),
                    ),
                  ),
            ],
            onChanged: _submitting
                ? null
                : (val) => setState(() => _selectedGroupId = val),
          ),
        ],

        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(
            _error!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ],

        const SizedBox(height: 16),
        Wrap(
          alignment: WrapAlignment.end,
          spacing: 8,
          runSpacing: 8,
          children: [
            TextButton(
              onPressed: _submitting ? null : () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: disabled ? null : _submitVideo,
              child: _submitting
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(actionLabel),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildShortsHomeTile(
    ThemeData theme,
    AppTokens tokens,
    YoutubeSearchResult r,
  ) {
    final poster = SizedBox(
      width: 136,
      child: AspectRatio(
        aspectRatio: 9 / 14,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Stack(
            fit: StackFit.expand,
            children: [
              CachedNetworkImage(
                imageUrl: r.thumbnail,
                fit: BoxFit.cover,
                placeholder: (ctx, url) =>
                    Container(color: tokens.surfaceVariant),
                errorWidget: (ctx, url, err) => Container(
                  color: tokens.surfaceVariant,
                  child: Icon(
                    Icons.broken_image,
                    color: tokens.onSurfaceDisabled,
                  ),
                ),
              ),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        tokens.scrim.withValues(alpha: 0.05),
                        tokens.scrim.withValues(alpha: 0.78),
                      ],
                    ),
                  ),
                ),
              ),
              Positioned(
                top: 8,
                left: 8,
                child: ThumbnailGlassBadge(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  borderRadius: 4,
                  child: Text(
                    'SHORTS',
                    style: TextStyle(
                      color: tokens.onScrim,
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
              if (r.duration != null &&
                  r.duration!.isNotEmpty &&
                  r.duration != '0:00')
                Positioned(
                  top: 8,
                  right: 8,
                  child: ThumbnailGlassBadge(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                    borderRadius: 4,
                    child: Text(
                      r.duration!,
                      style: TextStyle(
                        color: tokens.onScrim,
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              Positioned(
                left: 8,
                right: 8,
                bottom: 8,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      r.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: tokens.onScrim,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(
                      r.channelName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: tokens.onScrimMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );

    final details = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          r.title,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
            color: tokens.onSurface,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          r.channelName,
          style: theme.textTheme.bodySmall?.copyWith(
            color: tokens.onSurfaceMuted,
          ),
        ),
        if (r.duration != null && r.duration!.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            'Duration: ${r.duration}',
            style: theme.textTheme.bodySmall?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
        ],
      ],
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < 300) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(child: poster),
              const SizedBox(height: 12),
              details,
            ],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            poster,
            const SizedBox(width: 12),
            Expanded(child: details),
          ],
        );
      },
    );
  }

  Widget _buildChannelBody(
    ThemeData theme,
    AppTokens tokens,
    Map<String, dynamic> c,
  ) {
    final isExisting = c['isExisting'] == true;
    final name = (c['name'] ?? 'YouTube Channel').toString();
    final thumb = (c['thumbnail'] ?? '').toString();
    final banner = c['banner'] as String?;
    final desc = c['description'] as String?;
    final subs = (c['subscriberCount'] as num?)?.toInt() ?? 0;
    final videos = (c['videoCount'] as num?)?.toInt() ?? 0;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          height: 300,
          child: ChannelCard(
            title: name,
            description: desc,
            avatarUrl: thumb,
            bannerUrl: banner,
            subscriberCount: subs,
            videoCount: videos,
            isCompact: false,
            onTap: () {},
            actionButton: FilledButton(
              onPressed: (isExisting || _submitting) ? null : _submitChannel,
              child: _submitting
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(
                      isExisting
                          ? 'Already Added'
                          : (_isAdmin ? 'Add & Sync Channel' : 'Request Channel'),
                    ),
            ),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(
            _error!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.error,
            ),
          ),
        ],
      ],
    );
  }
}
