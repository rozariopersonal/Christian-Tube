import 'package:flutter/material.dart';

import '../../core/dimens.dart';
import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_admin_actions.dart';
import 'channel_avatar.dart';
import 'channel_directory.dart' show channelLanguageLabels;

/// Shared presentation for browsing and choosing channels during onboarding.
/// State and persistence remain with the caller.
class ChannelSelectionRow extends StatelessWidget {
  const ChannelSelectionRow({
    super.key,
    required this.channel,
    required this.following,
    required this.favourite,
    this.onFollow,
    this.onFavourite,
    this.onTap,
    this.onToggleActive,
    this.onRemove,
    this.pending,
  });

  final Channel channel;
  final bool following;
  final bool favourite;
  final VoidCallback? onFollow;
  final VoidCallback? onFavourite;
  final VoidCallback? onTap;
  final VoidCallback? onToggleActive;
  final VoidCallback? onRemove;
  final ChannelAdminAction? pending;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final admin = onToggleActive != null || onRemove != null;
    final count = channel.videoCount;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppDimens.radiusPill),
          overlayColor: _channelOverlay(tokens.accent),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: AppDimens.sm),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                ChannelAvatar(
                  avatarUrl: channel.avatarUrl,
                  channelTitle: channel.title,
                  radius: 20,
                ),
                const SizedBox(width: AppDimens.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        channel.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: AppDimens.xs),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Expanded(
                            child: Wrap(
                              spacing: AppDimens.sm,
                              runSpacing: AppDimens.xs,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  '$count ${count == 1 ? 'video' : 'videos'}',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: tokens.onSurfaceMuted,
                                  ),
                                ),
                                for (final language
                                    in channelLanguageLabels(channel))
                                  Text(
                                    language.nativeName,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: tokens.onSurfaceMuted,
                                    ),
                                  ),
                                if (following) const ChannelFollowingBadge(),
                                if (!channel.isActive)
                                  Text(
                                    'Suspended',
                                    style: theme.textTheme.labelSmall?.copyWith(
                                      color: theme.colorScheme.error,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          if (onFavourite != null || onFollow != null)
                            const SizedBox(width: AppDimens.xs),
                          if (onFavourite != null)
                            _SelectionIcon(
                              label: 'Favourite',
                              icon: favourite
                                  ? Icons.favorite
                                  : Icons.favorite_border,
                              selected: favourite,
                              isFavourite: true,
                              onPressed: onFavourite,
                            ),
                          if (onFollow != null)
                            _SelectionIcon(
                              label: 'Follow',
                              icon: following ? Icons.check : Icons.add,
                              selected: following,
                              onPressed: onFollow,
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        if (admin)
          Padding(
            padding:
                const EdgeInsets.only(top: AppDimens.xs, bottom: AppDimens.xs),
            child: ChannelAdminActions(
              channel: channel,
              favourite: favourite,
              onFavourite: onFavourite,
              onFollow: onFollow,
              onToggleActive: onToggleActive,
              onRemove: onRemove,
              pending: pending,
              following: following,
              showSelectionActions: false,
            ),
          ),
        Divider(
          height: 1,
          color: tokens.surfaceBorder.withValues(
            alpha: tokens.surfaceBorder.a * 0.45,
          ),
        ),
      ],
    );
  }
}

WidgetStateProperty<Color?> _channelOverlay(Color color) =>
    WidgetStateProperty.resolveWith((states) {
      if (states.contains(WidgetState.pressed))
        return color.withValues(alpha: 0.12);
      if (states.contains(WidgetState.focused))
        return color.withValues(alpha: 0.10);
      if (states.contains(WidgetState.hovered))
        return color.withValues(alpha: 0.06);
      return null;
    });

class ChannelFollowingBadge extends StatelessWidget {
  const ChannelFollowingBadge({super.key});

  static Color background(BuildContext context) =>
      context.primary.withValues(alpha: 0.12);

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: background(context),
          borderRadius: BorderRadius.circular(AppDimens.radiusPill),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppDimens.sm,
            vertical: 2,
          ),
          child: Text(
            'Following',
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: context.tokens.accentText,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ),
      );
}

class _SelectionIcon extends StatelessWidget {
  const _SelectionIcon({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onPressed,
    this.isFavourite = false,
  });
  final String label;
  final IconData icon;
  final bool selected;
  final bool isFavourite;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final scheme = Theme.of(context).colorScheme;
    final fill = isFavourite
        ? ChannelFollowingBadge.background(context)
        : scheme.primary;
    final ink = selected
        ? (isFavourite ? tokens.favourite : scheme.onPrimary)
        : tokens.onSurfaceMuted;
    return Semantics(
      toggled: selected,
      child: Tooltip(
        message: label,
        child: InkResponse(
          onTap: onPressed,
          radius: 24,
          overlayColor:
              _channelOverlay(isFavourite ? tokens.favourite : tokens.accent),
          child: SizedBox.square(
            dimension: 40,
            child: Center(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: selected ? fill : null,
                ),
                child: SizedBox.square(
                  dimension: 24,
                  child: Center(child: Icon(icon, size: 18, color: ink)),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
