import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_admin_actions.dart';
import '../../../shared/ui/channel_avatar.dart';

enum ChannelAdminFilter { favorites, following, suspended, all }

List<Channel> filterAdminChannels(
  Iterable<Channel> channels,
  ChannelAdminFilter filter,
  Set<String> favorites,
) => channels
    .where(
      (channel) => switch (filter) {
        ChannelAdminFilter.favorites => favorites.contains(channel.id),
        ChannelAdminFilter.following => channel.isSubscribed,
        ChannelAdminFilter.suspended => !channel.isActive,
        ChannelAdminFilter.all => true,
      },
    )
    .toList();

class ChannelAdminFilters extends StatelessWidget {
  final ChannelAdminFilter selected;
  final ValueChanged<ChannelAdminFilter> onChanged;
  const ChannelAdminFilters({
    super.key,
    required this.selected,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Wrap(
      spacing: 8,
      children: [
        for (final filter in ChannelAdminFilter.values)
          FilterChip(
            label: Text(switch (filter) {
              ChannelAdminFilter.favorites => 'Favorites',
              ChannelAdminFilter.following => 'Following',
              ChannelAdminFilter.suspended => 'Suspended',
              ChannelAdminFilter.all => 'All',
            }),
            selected: selected == filter,
            showCheckmark: true,
            checkmarkColor: scheme.primary,
            labelStyle: Theme.of(context).textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
              color: selected == filter
                  ? scheme.primary
                  : context.tokens.onSurface,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimens.radiusPill),
            ),
            side: selected == filter
                ? BorderSide(color: scheme.primary)
                : BorderSide(color: context.tokens.surfaceBorder),
            backgroundColor: context.tokens.surfaceVariant,
            selectedColor: scheme.primaryContainer.withValues(alpha: .5),
            onSelected: (_) => onChanged(filter),
          ),
      ],
    );
  }
}

enum _MenuAction { toggleActive, remove }

class ChannelAdminCard extends StatelessWidget {
  final Channel channel;
  final bool favorite;
  final VoidCallback onTap;
  final VoidCallback onFavorite;
  final VoidCallback onFollow;
  final VoidCallback onToggleActive;
  final VoidCallback onRemove;
  final ChannelAdminAction? pending;

  const ChannelAdminCard({
    super.key,
    required this.channel,
    required this.favorite,
    required this.onTap,
    required this.onFavorite,
    required this.onFollow,
    required this.onToggleActive,
    required this.onRemove,
    this.pending,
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
            crossAxisAlignment: CrossAxisAlignment.start,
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
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              '${channel.videoCount} videos',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                              ),
                            ),
                            if (!channel.isActive)
                              DecoratedBox(
                                decoration: BoxDecoration(
                                  color: theme.colorScheme.errorContainer,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 3,
                                  ),
                                  child: Text(
                                    'Suspended',
                                    style: theme.textTheme.labelLarge?.copyWith(
                                      color: theme.colorScheme.onErrorContainer,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        Semantics(
                          toggled: favorite,
                          child: FilledButton.icon(
                            onPressed: onFavorite,
                            icon: Icon(
                              favorite ? Icons.favorite : Icons.favorite_border,
                            ),
                            label: const Text('Favorite'),
                          ),
                        ),
                        Semantics(
                          toggled: channel.isSubscribed,
                          child: FilledButton.tonalIcon(
                            onPressed: onFollow,
                            icon: Icon(
                              channel.isSubscribed ? Icons.check : Icons.add,
                            ),
                            label: Text(
                              channel.isSubscribed ? 'Following' : 'Follow',
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 4),
                  PopupMenuButton<_MenuAction>(
                    tooltip: 'Channel options',
                    enabled: pending == null,
                    icon: pending == null
                        ? const Icon(Icons.more_vert)
                        : SizedBox.square(
                            dimension: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              semanticsLabel: switch (pending) {
                                ChannelAdminAction.suspend =>
                                  'Suspending channel',
                                ChannelAdminAction.restore =>
                                  'Restoring channel',
                                ChannelAdminAction.remove => 'Removing channel',
                                null => null,
                              },
                            ),
                          ),
                    onSelected: (action) {
                      switch (action) {
                        case _MenuAction.toggleActive:
                          onToggleActive();
                        case _MenuAction.remove:
                          onRemove();
                      }
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(
                        value: _MenuAction.toggleActive,
                        child: Text(channel.isActive ? 'Suspend' : 'Restore'),
                      ),
                      const PopupMenuItem(
                        value: _MenuAction.remove,
                        child: Text('Remove'),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
