import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

class ChannelAvatar extends StatelessWidget {
  final String? avatarUrl;
  final String channelTitle;
  final double radius;

  const ChannelAvatar({
    super.key,
    this.avatarUrl,
    required this.channelTitle,
    this.radius = 20,
  });

  @override
  Widget build(BuildContext context) {
    final url = avatarUrl?.trim() ?? '';
    final title = channelTitle.trim();
    final colors = Theme.of(context).colorScheme;
    final fallback = title.isEmpty
        ? Icon(Icons.tv_rounded, size: radius, color: colors.onPrimaryContainer)
        : Text(
            title.characters.first.toUpperCase(),
            style: TextStyle(
              fontWeight: FontWeight.bold,
              color: colors.onPrimaryContainer,
              fontSize: radius * 0.9,
            ),
          );

    return CircleAvatar(
      radius: radius,
      backgroundColor: colors.primaryContainer,
      // Keep the initial visible while loading or if the image fails. The
      // image overlays the fallback rather than replacing the avatar.
      foregroundImage: url.isEmpty ? null : CachedNetworkImageProvider(url),
      onForegroundImageError: url.isEmpty ? null : (_, __) {},
      child: fallback,
    );
  }
}
