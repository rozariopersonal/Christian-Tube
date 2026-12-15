import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';

/// Step 3: Language-filtered visual channel cards (no raw language code badges).
class OnboardingChannelsCard extends StatelessWidget {
  final List<Channel> channels;
  final Set<String> selectedChannelIds;
  final String languageNames;
  final bool isLoading;
  final ValueChanged<String> onToggleChannel;
  final VoidCallback onToggleAll;

  const OnboardingChannelsCard({
    super.key,
    required this.channels,
    required this.selectedChannelIds,
    required this.languageNames,
    required this.isLoading,
    required this.onToggleChannel,
    required this.onToggleAll,
  });

  String _formatSubscribers(int count) {
    if (count >= 1000000) {
      return '${(count / 1000000).toStringAsFixed(1)}M followers';
    }
    if (count >= 1000) {
      return '${(count / 1000).round()}K followers';
    }
    if (count > 0) return '$count followers';
    return 'Ministry channel';
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final screenClass = ScreenClass.of(context);
    final allSelected = channels.isNotEmpty &&
        channels.every((c) => selectedChannelIds.contains(c.id));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: AppDimens.sm,
          runSpacing: AppDimens.sm,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Channels in $languageNames',
                  style: textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurface,
                  ),
                ),
                Text(
                  'All ${channels.length} ${channels.length == 1 ? 'ministry' : 'ministries'} in your selected languages.',
                  style: textTheme.bodyMedium?.copyWith(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppDimens.md,
                    vertical: AppDimens.xs + 2,
                  ),
                  decoration: BoxDecoration(
                    color: context.primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                  ),
                  child: Text(
                    '${selectedChannelIds.length} following',
                    style: textTheme.labelMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: context.primary,
                    ),
                  ),
                ),
                if (channels.isNotEmpty) ...[
                  const SizedBox(width: AppDimens.sm),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      backgroundColor: tokens.surface,
                      foregroundColor: tokens.onSurface,
                      side: BorderSide(color: tokens.surfaceBorder),
                    ),
                    onPressed: onToggleAll,
                    child: Text(allSelected ? 'Clear all' : 'Follow all'),
                  ),
                ],
              ],
            ),
          ],
        ),
        const SizedBox(height: AppDimens.md),
        if (isLoading && channels.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: AppDimens.xl),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (channels.isEmpty)
          Container(
            padding: const EdgeInsets.all(AppDimens.xl),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(AppDimens.radiusLg),
              border: Border.all(color: tokens.surfaceBorder),
            ),
            child: Column(
              children: [
                Icon(
                  Icons.video_collection_outlined,
                  size: 32,
                  color: tokens.onSurfaceMuted,
                ),
                const SizedBox(height: AppDimens.sm),
                Text(
                  'No starter channels in $languageNames yet',
                  textAlign: TextAlign.center,
                  style: textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: tokens.onSurface,
                  ),
                ),
                const SizedBox(height: AppDimens.xs),
                Text(
                  'You can still explore all videos or go back to add another language.',
                  textAlign: TextAlign.center,
                  style: textTheme.bodyMedium?.copyWith(
                    fontSize: 13,
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ],
            ),
          )
        else
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: screenClass == ScreenClass.compact ? 1 : 2,
              mainAxisSpacing: AppDimens.sm,
              crossAxisSpacing: AppDimens.sm,
              mainAxisExtent: 76,
            ),
            itemCount: channels.length,
            itemBuilder: (context, index) {
              final channel = channels[index];
              final isFollowed = selectedChannelIds.contains(channel.id);
              final subtitle = channel.description?.trim().isNotEmpty == true
                  ? '${channel.description!.trim()} · ${_formatSubscribers(channel.subscriberCount)}'
                  : _formatSubscribers(channel.subscriberCount);

              return _ChannelTile(
                channel: channel,
                subtitle: subtitle,
                isFollowed: isFollowed,
                onTap: () => onToggleChannel(channel.id),
              );
            },
          ),
      ],
    );
  }
}

class _ChannelTile extends StatelessWidget {
  final Channel channel;
  final String subtitle;
  final bool isFollowed;
  final VoidCallback onTap;

  const _ChannelTile({
    required this.channel,
    required this.subtitle,
    required this.isFollowed,
    required this.onTap,
  });

  String _initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    if (parts.isEmpty || parts.first.isEmpty) return 'C';
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return InkWell(
      borderRadius: BorderRadius.circular(AppDimens.radiusLg),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppDimens.md,
          vertical: AppDimens.sm,
        ),
        decoration: BoxDecoration(
          color: isFollowed
              ? context.primary.withValues(alpha: 0.08)
              : tokens.surface,
          borderRadius: BorderRadius.circular(AppDimens.radiusLg),
          border: Border.all(
            color: isFollowed ? context.primary : tokens.surfaceBorder,
          ),
        ),
        child: Row(
          children: [
            CircleAvatar(
              radius: 21,
              backgroundColor:
                  isFollowed ? context.primary : tokens.surfaceVariant,
              foregroundColor:
                  isFollowed ? colorScheme.onPrimary : context.primary,
              backgroundImage: channel.avatarUrl.isNotEmpty
                  ? CachedNetworkImageProvider(channel.avatarUrl)
                  : null,
              child: channel.avatarUrl.isEmpty
                  ? Text(
                      _initials(channel.title),
                      style: textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: isFollowed
                            ? colorScheme.onPrimary
                            : context.primary,
                      ),
                    )
                  : null,
            ),
            const SizedBox(width: AppDimens.md),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    channel.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: tokens.onSurface,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: textTheme.bodySmall?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: AppDimens.sm),
            Container(
              width: 24,
              height: 24,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: isFollowed ? context.primary : null,
                border: Border.all(
                  color: isFollowed ? context.primary : tokens.surfaceBorder,
                ),
              ),
              child: isFollowed
                  ? Icon(
                      Icons.check_rounded,
                      size: 15,
                      color: colorScheme.onPrimary,
                    )
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}
