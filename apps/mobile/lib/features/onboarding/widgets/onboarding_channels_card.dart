import 'package:flutter/material.dart';

import '../../../shared/ui/pill_search_field.dart';

import '../../../core/dimens.dart';
import '../../../core/models/channel.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_directory.dart';
import '../../../shared/ui/channel_selection_row.dart';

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
  String _query = "";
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
          final selected = widget.selectedChannelIds;
          final favouriteIds = favourites.ids(widget.account);
          final query = _query.trim().toLowerCase();
          final channels = widget.channels
              .where((c) =>
                  c.name.toLowerCase().contains(query) ||
                  c.languageCodes.any((l) => l.toLowerCase().contains(query)))
              .toList();
          final groups = groupChannelsByLanguage(
            channels,
            preferredLanguages: widget.preferredLanguages,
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
              PillSearchField(
                  hintText: 'Search channels',
                  onChanged: (q) => setState(() => _query = q)),
              const SizedBox(height: AppDimens.sm),
              if (widget.isLoading && widget.channels.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: AppDimens.xl),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (channels.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: AppDimens.xl),
                  child: Text(
                    query.isNotEmpty
                        ? 'No matching channels'
                        : 'No starter channels in ${widget.languageNames} yet',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.titleSmall,
                  ),
                )
              else
                for (final group in groups) ...[
                  ChannelDirectoryHeading(group.label),
                  for (final channel in group.channels)
                    ChannelSelectionRow(
                      key: ValueKey(channel.id),
                      channel: channel,
                      following: selected.contains(channel.id),
                      favourite: favouriteIds.contains(channel.id),
                      onTap: () => widget.onToggleChannel(channel.id),
                      onFollow: () => widget.onToggleChannel(channel.id),
                      onFavourite: () =>
                          favourites.toggle(widget.account, channel.id),
                    ),
                ],
            ],
          );
        },
      );
}
