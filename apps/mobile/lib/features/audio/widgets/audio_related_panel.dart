import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_track.dart';
import '../services/audio_catalog_service.dart';

/// In-place `RELATED` tab panel inside [FullAudioPlayerSheet].
///
/// Surfaces related tracks from the same series/channel for 1-tap playback or
/// adding to queue.
class AudioRelatedPanel extends StatefulWidget {
  final AudioTrack track;
  final AudioPlayerController controller;
  final AudioCatalogService? catalogService;
  final List<AudioTrack>? initialRelatedTracks;

  const AudioRelatedPanel({
    super.key,
    required this.track,
    required this.controller,
    this.catalogService,
    this.initialRelatedTracks,
  });

  @override
  State<AudioRelatedPanel> createState() => _AudioRelatedPanelState();
}

class _AudioRelatedPanelState extends State<AudioRelatedPanel> {
  List<AudioTrack> _tracks = const [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadRelated();
  }

  @override
  void didUpdateWidget(covariant AudioRelatedPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.track.id != widget.track.id ||
        oldWidget.initialRelatedTracks != widget.initialRelatedTracks) {
      _loadRelated();
    }
  }

  Future<void> _loadRelated() async {
    if (widget.initialRelatedTracks != null) {
      final filtered = widget.initialRelatedTracks!
          .where((t) => t.id != widget.track.id)
          .toList(growable: false);
      if (mounted) {
        setState(() {
          _tracks = filtered;
          _loading = false;
        });
      }
      return;
    }

    if (mounted) {
      setState(() => _loading = true);
    }

    final found = <AudioTrack>[];
    final seenIds = <String>{widget.track.id};

    void addCandidate(AudioTrack candidate) {
      if (candidate.id.isEmpty || seenIds.contains(candidate.id)) return;
      seenIds.add(candidate.id);
      found.add(candidate);
    }

    // 1. Try loading sibling tracks from the same series
    final service = widget.catalogService ?? AudioCatalogService();
    if (widget.track.seriesId.isNotEmpty) {
      try {
        final series = await service.getSeries(widget.track.seriesId);
        if (series != null) {
          for (final t in series.tracks) {
            addCandidate(t);
          }
        }
      } catch (_) {
        // Non-blocking fallback below
      }
    }

    // 2. Fallback to other tracks in current queue (same series or channel)
    for (final q in widget.controller.state.queue) {
      addCandidate(q);
    }

    if (mounted) {
      setState(() {
        _tracks = List<AudioTrack>.unmodifiable(found);
        _loading = false;
      });
    }
  }

  String _subtitleFor(AudioTrack track) {
    final parts = <String>[
      if (track.seriesTitle.isNotEmpty)
        track.seriesTitle
      else if (track.channelName != null && track.channelName!.isNotEmpty)
        track.channelName!,
      if (track.durationSeconds > 0) track.formattedDuration,
    ];
    return parts.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    if (_loading) {
      return Center(
        child: CircularProgressIndicator(color: primary),
      );
    }

    if (_tracks.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.library_music_outlined,
                size: 40,
                color: tokens.onSurfaceMuted,
              ),
              const SizedBox(height: 12),
              Text(
                'No related tracks available',
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Explore more audio in the Audio tab to build your queue.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontSize: 13.5,
                  color: tokens.onSurfaceMuted,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
      itemCount: _tracks.length,
      separatorBuilder: (_, __) => Divider(
        height: 1,
        color: tokens.surfaceBorder.withValues(alpha: 0.5),
      ),
      itemBuilder: (context, index) {
        final item = _tracks[index];
        final subtitle = _subtitleFor(item);
        return InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () {
            widget.controller.playTrack(item, queue: _tracks);
          },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Container(
                      width: 44,
                      height: 44,
                      color: tokens.surfaceVariant,
                      child: item.displayImageUrl != null
                          ? CachedNetworkImage(
                              imageUrl: item.displayImageUrl!,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) => Icon(
                                Icons.headphones_rounded,
                                size: 20,
                                color: primary,
                              ),
                            )
                          : Icon(
                              Icons.headphones_rounded,
                              size: 20,
                              color: primary,
                            ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          item.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: tokens.onSurface,
                          ),
                        ),
                        if (subtitle.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            subtitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontSize: 13,
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Add to queue',
                    constraints:
                        const BoxConstraints(minWidth: 48, minHeight: 48),
                    icon: Icon(
                      Icons.playlist_add_rounded,
                      color: tokens.onSurfaceMuted,
                    ),
                    onPressed: () {
                      widget.controller.addToQueue(item);
                      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
                        SnackBar(
                          content: Text('Added "${item.title}" to queue'),
                          duration: const Duration(seconds: 2),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
