import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

/// Token-compliant square artwork tile with optional hairline progress bar and
/// played checkmark badge.
class AudioArtwork extends StatelessWidget {
  final String? imageUrl;
  final double size;
  final double borderRadius;
  final double? progress;
  final bool isPlayed;
  final IconData fallbackIcon;
  final Widget? overlay;

  const AudioArtwork({
    super.key,
    required this.imageUrl,
    this.size = 56,
    this.borderRadius = 10,
    this.progress,
    this.isPlayed = false,
    this.fallbackIcon = Icons.headphones_rounded,
    this.overlay,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final hasImage = imageUrl != null && imageUrl!.trim().isNotEmpty;

    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: SizedBox(
        width: size,
        height: size,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ColoredBox(
              color: tokens.surfaceVariant,
              child: hasImage
                  ? CachedNetworkImage(
                      imageUrl: imageUrl!,
                      fit: BoxFit.cover,
                      errorWidget: (_, __, ___) => _Placeholder(
                        icon: fallbackIcon,
                        size: size,
                      ),
                      placeholder: (_, __) => _Placeholder(
                        icon: fallbackIcon,
                        size: size,
                      ),
                    )
                  : _Placeholder(icon: fallbackIcon, size: size),
            ),
            if (overlay != null) overlay!,
            if (isPlayed)
              Positioned(
                top: 6,
                right: 6,
                child: Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(
                    color: colorScheme.primary,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.check_rounded,
                    size: 12,
                    color: colorScheme.onPrimary,
                  ),
                ),
              ),
            if (progress != null && progress! > 0.01 && progress! < 0.99)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: LinearProgressIndicator(
                  value: progress!.clamp(0.0, 1.0),
                  minHeight: 3,
                  backgroundColor: tokens.scrim.withValues(alpha: 0.35),
                  valueColor: AlwaysStoppedAnimation<Color>(colorScheme.primary),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _Placeholder extends StatelessWidget {
  final IconData icon;
  final double size;

  const _Placeholder({required this.icon, required this.size});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Center(
      child: Icon(
        icon,
        size: (size * 0.42).clamp(18.0, 48.0),
        color: tokens.onSurfaceMuted,
      ),
    );
  }
}
