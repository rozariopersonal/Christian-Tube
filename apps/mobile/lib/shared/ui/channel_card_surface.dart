import 'package:flutter/material.dart';

import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_avatar.dart';
import 'channel_directory.dart' show channelLanguageLabels;

/// Shared channel card surface and information layout.
class ChannelCardSurface extends StatelessWidget {
  final Channel channel;
  final VoidCallback? onTap;
  final Widget actions;
  final Widget? status;

  const ChannelCardSurface({
    super.key,
    required this.channel,
    required this.actions,
    this.onTap,
    this.status,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: tokens.surface,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: tokens.surfaceBorder),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ChannelAvatar(
                    avatarUrl: channel.avatarUrl,
                    channelTitle: channel.title,
                    radius: 24,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(channel.title, style: theme.textTheme.titleMedium),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              '${channel.videoCount} ${channel.videoCount == 1 ? 'video' : 'videos'}',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                            for (final language in channelLanguageLabels(
                              channel,
                            ))
                              Text(
                                language.nativeName,
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            if (status != null) status!,
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              actions,
            ],
          ),
        ),
      ),
    );
  }
}
