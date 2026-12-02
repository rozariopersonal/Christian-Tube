import 'package:flutter/material.dart';

import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../controllers/audio_library_controller.dart';
import '../controllers/audio_player_controller.dart';
import '../models/audio_series.dart';
import '../models/audio_track.dart';
import '../services/audio_local_store.dart';
import 'audio_artwork.dart';
import 'audio_track_list_tile.dart';

/// Single horizontal pill row for Audio Home & Library:
/// `All · Following · Sermons · Teaching · Songs · Library`.
class AudioScopePillRow extends StatelessWidget {
  final AudioHomeView view;
  final AudioHomeScope scope;
  final ValueChanged<AudioHomeScope> onSelectScope;
  final VoidCallback onSelectLibrary;

  const AudioScopePillRow({
    super.key,
    required this.view,
    required this.scope,
    required this.onSelectScope,
    required this.onSelectLibrary,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    Widget buildPill({
      required String label,
      required bool selected,
      required VoidCallback onTap,
    }) {
      return Padding(
        padding: const EdgeInsets.only(right: 8),
        child: ChoiceChip(
          label: Text(
            label,
            style: theme.textTheme.labelLarge?.copyWith(
              fontSize: 13.5,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              color: selected ? theme.colorScheme.onPrimary : tokens.onSurface,
            ),
          ),
          selected: selected,
          showCheckmark: false,
          selectedColor: theme.colorScheme.primary,
          backgroundColor: tokens.surfaceVariant,
          side: BorderSide(
            color: selected ? theme.colorScheme.primary : tokens.surfaceBorder,
          ),
          shape: const StadiumBorder(),
          materialTapTargetSize: MaterialTapTargetSize.padded,
          onSelected: (_) => onTap(),
        ),
      );
    }

    return SizedBox(
      height: 48,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(
          children: [
            for (final s in AudioHomeScope.values)
              buildPill(
                label: s.label,
                selected: view == AudioHomeView.home && scope == s,
                onTap: () => onSelectScope(s),
              ),
            buildPill(
              label: 'Library',
              selected: view == AudioHomeView.library,
              onTap: onSelectLibrary,
            ),
          ],
        ),
      ),
    );
  }
}

/// Calm offline-first banner promoting verified local downloads.
class AudioOfflineBanner extends StatelessWidget {
  final int downloadCount;
  final VoidCallback onOpenDownloads;

  const AudioOfflineBanner({
    super.key,
    required this.downloadCount,
    required this.onOpenDownloads,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Material(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: onOpenDownloads,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                Icon(
                  Icons.cloud_off_rounded,
                  size: 20,
                  color: theme.colorScheme.primary,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "You're offline · Showing downloads",
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.w700,
                          fontSize: 13.5,
                        ),
                      ),
                      if (downloadCount > 0)
                        Text(
                          '$downloadCount downloaded ${downloadCount == 1 ? 'track' : 'tracks'} ready to play',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                            fontSize: 13,
                          ),
                        ),
                    ],
                  ),
                ),
                Icon(
                  Icons.chevron_right_rounded,
                  color: tokens.onSurfaceMuted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Listen Again shelf: compact square artwork tiles with hairline progress bars.
class AudioListenAgainShelf extends StatelessWidget {
  final List<AudioHistoryEntry> entries;

  const AudioListenAgainShelf({super.key, required this.entries});

  @override
  Widget build(BuildContext context) {
    if (entries.isEmpty) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = context.tokens;
    final tracks = entries
        .map((e) => e.trackSnapshot)
        .whereType<AudioTrack>()
        .toList(growable: false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _ShelfHeader(title: 'Listen again'),
        SizedBox(
          height: 178,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: entries.length,
            separatorBuilder: (_, __) => const SizedBox(width: 12),
            itemBuilder: (context, index) {
              final entry = entries[index];
              final track = entry.trackSnapshot;
              if (track == null) return const SizedBox.shrink();
              final dur = entry.durationSeconds > 0
                  ? entry.durationSeconds
                  : track.durationSeconds;
              final progress = dur > 0
                  ? (entry.positionSeconds / dur).clamp(0.0, 1.0)
                  : 0.0;
              final isPlayed = entry.completed || progress >= 0.95;

              return SizedBox(
                width: 128,
                child: InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => AudioPlayerController.instance.playTrack(
                    track,
                    queue: tracks,
                    resumePositionSec:
                        (!isPlayed && entry.positionSeconds > 5)
                            ? entry.positionSeconds
                            : null,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AudioArtwork(
                        imageUrl: track.displayImageUrl,
                        size: 128,
                        borderRadius: 10,
                        progress: isPlayed ? null : progress,
                        isPlayed: isPlayed,
                      ),
                      const SizedBox(height: 6),
                      Text(
                        track.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: tokens.onSurface,
                          height: 1.2,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

/// YT Music Quick Picks: 4-row track list with "Play all", 1-tap play,
/// animated equalizer on active track, and `⋮` menu.
class AudioQuickPicksSection extends StatelessWidget {
  final String title;
  final List<AudioTrack> tracks;
  final bool Function(String trackId) isLiked;
  final bool Function(String trackId) isWatchLater;
  final ValueChanged<AudioTrack> onToggleLike;
  final ValueChanged<AudioTrack> onToggleWatchLater;

  const AudioQuickPicksSection({
    super.key,
    this.title = 'Quick picks',
    required this.tracks,
    required this.isLiked,
    required this.isWatchLater,
    required this.onToggleLike,
    required this.onToggleWatchLater,
  });

  @override
  Widget build(BuildContext context) {
    if (tracks.isEmpty) return const SizedBox.shrink();

    final screenClass = ScreenClass.of(context);
    final isWide = screenClass != ScreenClass.compact;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _ShelfHeader(
          title: title,
          actionLabel: 'Play all',
          onAction: () => AudioPlayerController.instance.playTrack(
            tracks.first,
            queue: tracks,
          ),
        ),
        if (isWide)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: _TwoColumnQuickPicks(
              tracks: tracks.take(8).toList(growable: false),
              fullQueue: tracks,
              isLiked: isLiked,
              isWatchLater: isWatchLater,
              onToggleLike: onToggleLike,
              onToggleWatchLater: onToggleWatchLater,
            ),
          )
        else
          _PagedFourRowQuickPicks(
            tracks: tracks,
            isLiked: isLiked,
            isWatchLater: isWatchLater,
            onToggleLike: onToggleLike,
            onToggleWatchLater: onToggleWatchLater,
          ),
      ],
    );
  }
}

class _PagedFourRowQuickPicks extends StatelessWidget {
  final List<AudioTrack> tracks;
  final bool Function(String trackId) isLiked;
  final bool Function(String trackId) isWatchLater;
  final ValueChanged<AudioTrack> onToggleLike;
  final ValueChanged<AudioTrack> onToggleWatchLater;

  const _PagedFourRowQuickPicks({
    required this.tracks,
    required this.isLiked,
    required this.isWatchLater,
    required this.onToggleLike,
    required this.onToggleWatchLater,
  });

  @override
  Widget build(BuildContext context) {
    final columnCount = (tracks.length / 4).ceil();
    if (columnCount <= 1) {
      return Column(
        children: [
          for (var i = 0; i < tracks.length; i++)
            AudioTrackListTile(
              track: tracks[i],
              index: i,
              queue: tracks,
              showArtwork: true,
              isLiked: isLiked(tracks[i].id),
              isWatchLater: isWatchLater(tracks[i].id),
              onToggleLike: () => onToggleLike(tracks[i]),
              onToggleWatchLater: () => onToggleWatchLater(tracks[i]),
            ),
        ],
      );
    }

    final width = MediaQuery.sizeOf(context).width;
    final pageWidth = (width - 36).clamp(260.0, 420.0);

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.only(right: 16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var col = 0; col < columnCount; col++)
            SizedBox(
              width: pageWidth,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var row = 0; row < 4; row++)
                    if (col * 4 + row < tracks.length)
                      AudioTrackListTile(
                        track: tracks[col * 4 + row],
                        index: col * 4 + row,
                        queue: tracks,
                        showArtwork: true,
                        isLiked: isLiked(tracks[col * 4 + row].id),
                        isWatchLater: isWatchLater(tracks[col * 4 + row].id),
                        onToggleLike: () =>
                            onToggleLike(tracks[col * 4 + row]),
                        onToggleWatchLater: () =>
                            onToggleWatchLater(tracks[col * 4 + row]),
                      ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _TwoColumnQuickPicks extends StatelessWidget {
  final List<AudioTrack> tracks;
  final List<AudioTrack> fullQueue;
  final bool Function(String trackId) isLiked;
  final bool Function(String trackId) isWatchLater;
  final ValueChanged<AudioTrack> onToggleLike;
  final ValueChanged<AudioTrack> onToggleWatchLater;

  const _TwoColumnQuickPicks({
    required this.tracks,
    required this.fullQueue,
    required this.isLiked,
    required this.isWatchLater,
    required this.onToggleLike,
    required this.onToggleWatchLater,
  });

  @override
  Widget build(BuildContext context) {
    final half = (tracks.length / 2).ceil();
    final left = tracks.take(half).toList(growable: false);
    final right = tracks.skip(half).toList(growable: false);

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            children: [
              for (var i = 0; i < left.length; i++)
                AudioTrackListTile(
                  track: left[i],
                  index: i,
                  queue: fullQueue,
                  showArtwork: true,
                  isLiked: isLiked(left[i].id),
                  isWatchLater: isWatchLater(left[i].id),
                  onToggleLike: () => onToggleLike(left[i]),
                  onToggleWatchLater: () => onToggleWatchLater(left[i]),
                ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            children: [
              for (var i = 0; i < right.length; i++)
                AudioTrackListTile(
                  track: right[i],
                  index: half + i,
                  queue: fullQueue,
                  showArtwork: true,
                  isLiked: isLiked(right[i].id),
                  isWatchLater: isWatchLater(right[i].id),
                  onToggleLike: () => onToggleLike(right[i]),
                  onToggleWatchLater: () => onToggleWatchLater(right[i]),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Horizontal artwork shelf for From followed channels, Featured series, and
/// Recently added.
class AudioSeriesShelf extends StatelessWidget {
  final String title;
  final List<AudioSeries> seriesList;
  final ValueChanged<AudioSeries> onOpenSeries;
  final VoidCallback? onSeeAll;

  const AudioSeriesShelf({
    super.key,
    required this.title,
    required this.seriesList,
    required this.onOpenSeries,
    this.onSeeAll,
  });

  @override
  Widget build(BuildContext context) {
    if (seriesList.isEmpty) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _ShelfHeader(
          title: title,
          actionLabel: onSeeAll != null ? 'See all' : null,
          onAction: onSeeAll,
        ),
        SizedBox(
          height: 214,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: seriesList.length,
            separatorBuilder: (_, __) => const SizedBox(width: 14),
            itemBuilder: (context, index) {
              final series = seriesList[index];
              final subtitleParts = <String>[
                if (series.channelName != null &&
                    series.channelName!.trim().isNotEmpty)
                  series.channelName!.trim(),
                if (series.trackCount > 0)
                  '${series.trackCount} ${series.trackCount == 1 ? 'track' : 'tracks'}',
              ];

              return SizedBox(
                width: 152,
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => onOpenSeries(series),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AudioArtwork(
                        imageUrl: series.coverUrl ?? series.channelThumbnail,
                        size: 152,
                        borderRadius: 12,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        series.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: tokens.onSurface,
                        ),
                      ),
                      if (subtitleParts.isNotEmpty)
                        Text(
                          subtitleParts.join(' · '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            fontSize: 13,
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class _ShelfHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  const _ShelfHeader({
    required this.title,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 10),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w800,
                color: tokens.onSurface,
                fontSize: 18,
              ),
            ),
          ),
          if (actionLabel != null && onAction != null)
            OutlinedButton(
              onPressed: onAction,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(48, 36),
                padding: const EdgeInsets.symmetric(horizontal: 14),
                side: BorderSide(color: tokens.surfaceBorder),
                shape: const StadiumBorder(),
              ),
              child: Text(
                actionLabel!,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: tokens.onSurface,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
