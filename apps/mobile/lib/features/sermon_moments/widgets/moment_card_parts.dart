import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../services/moment_ranker.dart';

/// Thumbnail with timestamp badge.
class MomentThumbnail extends StatelessWidget {
  final RankedMoment ranked;
  final double width;
  final bool compact;

  const MomentThumbnail({
    super.key,
    required this.ranked,
    required this.width,
    this.compact = false,
  });

  static final _youtubeVideoId = RegExp(r'^[A-Za-z0-9_-]{11}

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final badgeBg = tokens.scrim.withValues(alpha: 0.8);
    final videoId = ranked.moment.videoId;
    const compactFallback = Center(
      key: ValueKey('compact-moment-thumbnail-fallback'),
      child: Icon(Icons.play_arrow_rounded),
    );
    final fallback = compact ? compactFallback : const SizedBox.shrink();
    final thumbnail = (!_youtubeVideoId.hasMatch(videoId) && compact)
        ? fallback
        : Image.network(
            'https://img.youtube.com/vi/$videoId/hqdefault.jpg',
            fit: BoxFit.cover,
            excludeFromSemantics: true,
            errorBuilder: (_, __, ___) => fallback,
          );
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        width: width,
        child: AspectRatio(
          aspectRatio: compact ? width / 44 : 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(
                color: tokens.surfaceVariant,
                child: thumbnail,
              ),
              if (!compact) Positioned(
                right: 4,
                bottom: 4,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                  decoration: BoxDecoration(
                    color: badgeBg,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.play_arrow_rounded,
                          size: 11, color: tokens.onScrim),
                      const SizedBox(width: 2),
                      Text(
                        ranked.moment.timestamp,
                        textScaler: TextScaler.noScaling,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          color: tokens.onScrim,
                        ),
                      ),
                    ],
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

/// Clean transcript quote block.
class MomentQuote extends StatelessWidget {
  final String quote;
  const MomentQuote({super.key, required this.quote});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final base = Theme.of(context)
        .textTheme
        .bodyMedium
        ?.copyWith(color: tokens.onSurface, height: 1.45);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        '“${quote.trim()}”',
        style: base,
        maxLines: 6,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}
);

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final badgeBg = tokens.scrim.withValues(alpha: 0.8);
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        width: width,
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(
                color: tokens.surfaceVariant,
                child: Image.network(
                  'https://img.youtube.com/vi/${ranked.moment.videoId}/hqdefault.jpg',
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                ),
              ),
              Positioned(
                right: 4,
                bottom: 4,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                  decoration: BoxDecoration(
                    color: badgeBg,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.play_arrow_rounded,
                          size: 11, color: tokens.onScrim),
                      const SizedBox(width: 2),
                      Text(
                        ranked.moment.timestamp,
                        textScaler: TextScaler.noScaling,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          color: tokens.onScrim,
                        ),
                      ),
                    ],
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

/// Clean transcript quote block.
class MomentQuote extends StatelessWidget {
  final String quote;
  const MomentQuote({super.key, required this.quote});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final base = Theme.of(context)
        .textTheme
        .bodyMedium
        ?.copyWith(color: tokens.onSurface, height: 1.45);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        '“${quote.trim()}”',
        style: base,
        maxLines: 6,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}
