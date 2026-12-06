import 'package:flutter/material.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_avatar.dart';

/// Single-line horizontally scrollable filter & mode chip bar for the Shorts screen.
///
/// Includes `My Creations` alongside the community feed filters (`Favourite`,
/// `Channels`, `Watched`, `Unwatched`, `In Progress`) using [AppTokens].
class ShortsFilterBar extends StatelessWidget {
  final bool isMyCreationsSelected;
  final int myCreationsCount;
  final int activeCreationJobs;
  final VoidCallback? onMyCreationsTap;

  final bool favouriteOnly;
  final ValueChanged<bool> onFavouriteOnlyChanged;

  final List<Channel> filterChannels;
  final Set<String> selectedChannelIds;
  final VoidCallback onChannelFilterTap;

  final String watchStatusFilter;
  final ValueChanged<String>? onWatchStatusChanged;

  const ShortsFilterBar({
    super.key,
    this.isMyCreationsSelected = false,
    this.myCreationsCount = 0,
    this.activeCreationJobs = 0,
    this.onMyCreationsTap,
    required this.favouriteOnly,
    required this.onFavouriteOnlyChanged,
    required this.filterChannels,
    required this.selectedChannelIds,
    required this.onChannelFilterTap,
    this.watchStatusFilter = 'all',
    this.onWatchStatusChanged,
  });

  @override
  Widget build(BuildContext context) {
    final bool isCommunity = !isMyCreationsSelected;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (onMyCreationsTap != null) ...[
            _ShortsFilterChipPill(
              label: 'My Creations',
              icon: Icons.movie_creation_outlined,
              selected: isMyCreationsSelected,
              badgeCount: activeCreationJobs > 0
                  ? activeCreationJobs
                  : (myCreationsCount > 0 ? myCreationsCount : null),
              isActiveJobBadge: activeCreationJobs > 0,
              onTap: onMyCreationsTap!,
            ),
            const SizedBox(width: 8),
          ],
          _ShortsFilterChipPill(
            label: 'Favourite',
            icon: isCommunity && favouriteOnly
                ? Icons.favorite_rounded
                : Icons.favorite_border_rounded,
            selected: isCommunity && favouriteOnly,
            onTap: () => onFavouriteOnlyChanged(!(isCommunity && favouriteOnly)),
          ),
          const SizedBox(width: 8),
          _ShortsFilterChipPill(
            label: selectedChannelIds.isEmpty
                ? 'Channels'
                : 'Channels · ${selectedChannelIds.length}',
            icon: Icons.tune,
            selected: isCommunity && selectedChannelIds.isNotEmpty,
            onTap: onChannelFilterTap,
          ),
          if (onWatchStatusChanged != null) ...[
            const SizedBox(width: 8),
            _ShortsFilterChipPill(
              label: 'Watched',
              selected: isCommunity && watchStatusFilter == 'watched',
              onTap: () => onWatchStatusChanged!('watched'),
            ),
            const SizedBox(width: 8),
            _ShortsFilterChipPill(
              label: 'Unwatched',
              selected: isCommunity && watchStatusFilter == 'unwatched',
              onTap: () => onWatchStatusChanged!('unwatched'),
            ),
            const SizedBox(width: 8),
            _ShortsFilterChipPill(
              label: 'In Progress',
              selected: isCommunity && watchStatusFilter == 'in_progress',
              onTap: () => onWatchStatusChanged!('in_progress'),
            ),
          ],
          if (isCommunity && selectedChannelIds.isNotEmpty) ...[
            const SizedBox(width: 8),
            for (final channel in filterChannels
                .where((c) => selectedChannelIds.contains(c.id))
                .take(3)) ...[
              ChannelAvatar(
                avatarUrl: channel.avatarUrl,
                channelTitle: channel.name,
                radius: 12,
              ),
              const SizedBox(width: 4),
            ],
            if (selectedChannelIds.length > 3)
              Text(
                '+${selectedChannelIds.length - 3}',
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      color: context.tokens.onSurfaceMuted,
                    ),
              ),
          ],
        ],
      ),
    );
  }
}

class _ShortsFilterChipPill extends StatelessWidget {
  final String label;
  final IconData? icon;
  final bool selected;
  final int? badgeCount;
  final bool isActiveJobBadge;
  final VoidCallback onTap;

  const _ShortsFilterChipPill({
    required this.label,
    this.icon,
    required this.selected,
    this.badgeCount,
    this.isActiveJobBadge = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final accent = context.accent;

    final Color bg = selected
        ? accent.withValues(alpha: context.isDark ? 0.20 : 0.12)
        : tokens.surface;
    final Color border = selected
        ? accent.withValues(alpha: 0.55)
        : (isActiveJobBadge ? accent : tokens.surfaceBorder);
    final Color fg = selected ? accent : tokens.onSurface;

    return Material(
      color: bg,
      shape: StadiumBorder(
        side: BorderSide(color: border, width: 1.0),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 34),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: fg,
                      fontSize: 13,
                      fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
                    ),
              ),
              if (badgeCount != null && badgeCount! > 0) ...[
                const SizedBox(width: 6),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(
                    color: selected ? accent : tokens.surfaceVariant,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (isActiveJobBadge) ...[
                        Icon(
                          Icons.bolt,
                          size: 11,
                          color: selected ? tokens.onScrim : accent,
                        ),
                      ],
                      Text(
                        '$badgeCount',
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                              color:
                                  selected ? tokens.onScrim : tokens.onSurface,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
