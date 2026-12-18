import 'package:flutter/material.dart';
import '../../../shared/ui/widgets/rounded_action_button.dart';

import '../../../core/dimens.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_directory.dart';
import '../../../shared/ui/channel_card_surface.dart';

class OnboardingChannelsCard extends StatefulWidget {
  final List<Channel> channels;
  final Set<String> selectedChannelIds;
  final String languageNames;
  final bool isLoading;
  final ValueChanged<String> onToggleChannel;
  final VoidCallback onToggleAll;
  final Set<String>? bulkChannelIds;
  final Iterable<String> preferredLanguages;
  final String? account;

  const OnboardingChannelsCard({
    super.key,
    required this.channels,
    required this.selectedChannelIds,
    required this.languageNames,
    required this.isLoading,
    required this.onToggleChannel,
    required this.onToggleAll,
    this.bulkChannelIds,
    this.preferredLanguages = const [],
    this.account,
  });

  @override
  State<OnboardingChannelsCard> createState() => _OnboardingChannelsCardState();
}

class _OnboardingChannelsCardState extends State<OnboardingChannelsCard> {
  final favourites = ChannelDirectoryFavourite.instance;

  @override
  void initState() {
    super.initState();
    favourites.load();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: favourites,
    builder: (context, _) {
      final tokens = context.tokens;
      final theme = Theme.of(context);
      final bulkIds =
          widget.bulkChannelIds ?? widget.channels.map((c) => c.id).toSet();
      final selected = widget.selectedChannelIds;
      final allSelected =
          bulkIds.isNotEmpty && bulkIds.every(selected.contains);
      final favouriteIds = favourites.ids(widget.account);
      final groups = groupChannelDirectory(
        widget.channels,
        preferredLanguages: widget.preferredLanguages,
        favourites: favouriteIds,
      );

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Channels in ${widget.languageNames}',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: AppDimens.xs),
          Text(
            'Choose channels to follow. You can change these later.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: tokens.onSurfaceMuted,
            ),
          ),
          const SizedBox(height: AppDimens.sm),
          Wrap(
            spacing: AppDimens.sm,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                '${selected.length} following',
                style: theme.textTheme.labelMedium?.copyWith(
                  color: context.primary,
                ),
              ),
              if (bulkIds.isNotEmpty)
                RoundedActionButton(
                  variant: RoundedActionVariant.secondary,
                  onPressed: widget.onToggleAll,
                  child: Text(allSelected ? 'Clear all' : 'Follow all'),
                ),
            ],
          ),
          if (widget.isLoading && widget.channels.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: AppDimens.xl),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (widget.channels.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppDimens.xl),
              child: Text(
                'No starter channels in ${widget.languageNames} yet',
                textAlign: TextAlign.center,
                style: theme.textTheme.titleSmall,
              ),
            )
          else
            for (final group in groups) ...[
              ChannelDirectoryHeading(group.label),
              for (final channel in group.channels)
                ChannelCardSurface(
                  key: ValueKey(channel.id),
                  channel: channel,
                  onTap: () => widget.onToggleChannel(channel.id),
                  actions: _OnboardingChannelActions(
                    selected: selected.contains(channel.id),
                    favourite: favouriteIds.contains(channel.id),
                    onFollow: () => widget.onToggleChannel(channel.id),
                    onFavourite: () =>
                        favourites.toggle(widget.account, channel.id),
                  ),
                ),
            ],
        ],
      );
    },
  );
}

class _OnboardingChannelActions extends StatelessWidget {
  final bool selected;
  final bool favourite;
  final VoidCallback onFollow;
  final VoidCallback onFavourite;

  const _OnboardingChannelActions({
    required this.selected,
    required this.favourite,
    required this.onFollow,
    required this.onFavourite,
  });

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 8,
    runSpacing: 4,
    children: [
      Semantics(
        toggled: favourite,
        child: FilledButton.icon(
          onPressed: onFavourite,
          icon: Icon(favourite ? Icons.favorite : Icons.favorite_border),
          label: const Text('Favorite'),
        ),
      ),
      Semantics(
        toggled: selected,
        child: FilledButton.tonalIcon(
          onPressed: onFollow,
          icon: Icon(selected ? Icons.check : Icons.add),
          label: Text(selected ? 'Following' : 'Follow'),
        ),
      ),
    ],
  );
}
