import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../models/audio_track.dart';

/// Album cover art in the full player, capped at [maxExtent] (default 300dp)
/// with a headphones fallback when no cover is available.
class FullPlayerCoverArt extends StatelessWidget {
  final AudioTrack track;
  final double maxExtent;

  const FullPlayerCoverArt({
    super.key,
    required this.track,
    this.maxExtent = 300,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: maxExtent, maxWidth: maxExtent),
      child: AspectRatio(
        aspectRatio: 1,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: Container(
            decoration: BoxDecoration(
              color: tokens.surfaceVariant,
              boxShadow: [
                BoxShadow(
                  color: tokens.scrim.withValues(alpha: 0.28),
                  blurRadius: 18,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: track.displayImageUrl != null
                ? CachedNetworkImage(
                    imageUrl: track.displayImageUrl!,
                    fit: BoxFit.cover,
                    errorWidget: (_, __, ___) => const _CoverFallback(),
                  )
                : const _CoverFallback(),
          ),
        ),
      ),
    );
  }
}

class _CoverFallback extends StatelessWidget {
  const _CoverFallback();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Icon(
        Icons.headphones_rounded,
        size: 80,
        color: context.primary.withValues(alpha: 0.5),
      ),
    );
  }
}
