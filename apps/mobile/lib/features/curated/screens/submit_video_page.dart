import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../controllers/curated_videos_controller.dart';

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

  final TextEditingController _urlOrSearchCtrl = TextEditingController();
  final TextEditingController _suggestedGroupCtrl = TextEditingController();
  final TextEditingController _noteCtrl = TextEditingController();

  late String _mediaKind;
  String? _selectedGroupId;
  bool _suggestNewGroup = false;
  bool _submitted = false;

  @override
  void initState() {
    super.initState();
    final k = widget.initialKind?.toUpperCase();
    _mediaKind = (k == 'SHORT' || k == 'SONG') ? k! : 'VIDEO';
    _controller.loadInitial(includeAdminGroups: false);
  }

  @override
  void dispose() {
    _urlOrSearchCtrl.dispose();
    _suggestedGroupCtrl.dispose();
    _noteCtrl.dispose();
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

  Future<void> _submit() async {
    final input = _urlOrSearchCtrl.text.trim();
    if (input.isEmpty) return;

    final ok = await _controller.submitVideoRequest(
      youtubeUrl: input,
      mediaKind: _mediaKind,
      groupId: _suggestNewGroup ? null : _selectedGroupId,
      suggestedGroupName:
          _suggestNewGroup ? _suggestedGroupCtrl.text.trim() : null,
      note: _noteCtrl.text.trim(),
    );
    if (!mounted) return;
    if (ok) {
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
                      'An admin will review your video before it goes live.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: tokens.onSurfaceMuted),
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: () {
                        _urlOrSearchCtrl.clear();
                        _noteCtrl.clear();
                        _suggestedGroupCtrl.clear();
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

          return MaxWidthBox(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  'Search YouTube or paste a YouTube URL to submit a video, short, or song for review.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _urlOrSearchCtrl,
                        decoration: InputDecoration(
                          labelText: 'YouTube URL or search query',
                          filled: true,
                          fillColor: tokens.surfaceVariant,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(10),
                            borderSide: BorderSide(color: tokens.surfaceBorder),
                          ),
                        ),
                        onSubmitted: (val) {
                          if (!_looksLikeUrlOrId(val)) {
                            _controller.searchYoutube(val);
                          }
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      tooltip: 'Search YouTube',
                      onPressed: state.isSearchingYoutube
                          ? null
                          : () => _controller.searchYoutube(_urlOrSearchCtrl.text),
                      icon: state.isSearchingYoutube
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.search_rounded),
                    ),
                  ],
                ),
                if (state.youtubeResults.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Material(
                    color: tokens.surface,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(color: tokens.surfaceBorder),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: state.youtubeResults.take(5).map((r) {
                        return ListTile(
                          leading: ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: CachedNetworkImage(
                              imageUrl: r.thumbnail,
                              width: 64,
                              height: 36,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) =>
                                  Container(color: tokens.surfaceVariant),
                            ),
                          ),
                          title: Text(
                            r.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          subtitle: Text(
                            r.channelName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          onTap: () {
                            _urlOrSearchCtrl.text =
                                r.url ?? 'https://www.youtube.com/watch?v=${r.id}';
                            if (r.isShort) {
                              setState(() => _mediaKind = 'SHORT');
                            }
                            _controller.clearYoutubeResults();
                          },
                        );
                      }).toList(),
                    ),
                  ),
                ],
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
                  'Group (Optional)',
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
                      selected: !_suggestNewGroup && _selectedGroupId == null,
                      onSelected: (_) => setState(() {
                        _suggestNewGroup = false;
                        _selectedGroupId = null;
                      }),
                    ),
                    ...state.groups.map(
                      (g) => ChoiceChip(
                        avatar: GroupAvatar(
                          iconName: g.iconName,
                          iconColor: g.iconColor,
                          size: 18,
                        ),
                        label: Text(g.name),
                        selected: !_suggestNewGroup && _selectedGroupId == g.id,
                        onSelected: (_) => setState(() {
                          _suggestNewGroup = false;
                          _selectedGroupId = g.id;
                        }),
                      ),
                    ),
                    ChoiceChip(
                      label: const Text('Suggest New'),
                      selected: _suggestNewGroup,
                      onSelected: (_) => setState(() {
                        _suggestNewGroup = true;
                        _selectedGroupId = null;
                      }),
                    ),
                  ],
                ),
                if (_suggestNewGroup) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: _suggestedGroupCtrl,
                    decoration: InputDecoration(
                      labelText: 'Suggested Group Name',
                      filled: true,
                      fillColor: tokens.surfaceVariant,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: BorderSide(color: tokens.surfaceBorder),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                TextField(
                  controller: _noteCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: 'Note for Admin (optional)',
                    filled: true,
                    fillColor: tokens.surfaceVariant,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide(color: tokens.surfaceBorder),
                    ),
                  ),
                ),
                if (state.errorMessage != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    state.errorMessage!,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ],
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: state.isSubmitting ? null : _submit,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(double.infinity, 48),
                  ),
                  child: Text(state.isSubmitting ? 'Submitting...' : 'Submit'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
