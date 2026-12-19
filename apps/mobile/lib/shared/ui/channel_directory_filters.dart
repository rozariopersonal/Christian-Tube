import 'package:flutter/material.dart';

import '../../core/models/channel.dart';
import 'app_choice_chip.dart';
import 'channel_directory.dart';
import 'language_meta.dart';

enum ChannelDirectoryStatus { favourites, following, suspended }

/// Filters preserve the directory's existing order.
List<Channel> filterChannelDirectory(
  Iterable<Channel> channels, {
  required ChannelDirectoryStatus? status,
  required String? language,
  required Set<String> favourites,
}) =>
    channels.where((channel) {
      final matchesStatus = switch (status) {
        ChannelDirectoryStatus.favourites => favourites.contains(channel.id),
        ChannelDirectoryStatus.following => channel.isSubscribed,
        ChannelDirectoryStatus.suspended => !channel.isActive,
        null => true,
      };
      return matchesStatus &&
          (language == null ||
              channelLanguageKeys(channel.languageCodes).contains(language));
    }).toList();

class ChannelDirectoryFilters extends StatelessWidget {
  final ChannelDirectoryStatus? status;
  final String? language;
  final bool isAdmin;
  final ValueChanged<ChannelDirectoryStatus?> onStatusChanged;
  final ValueChanged<String?> onLanguageChanged;

  const ChannelDirectoryFilters({
    super.key,
    required this.status,
    required this.language,
    required this.isAdmin,
    required this.onStatusChanged,
    required this.onLanguageChanged,
  });

  @override
  Widget build(BuildContext context) {
    final languages = LanguageMeta.allLanguages.values
        .where((language) => language.code.toLowerCase() != 'all');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          children: [
            for (final filter in [
              ChannelDirectoryStatus.following,
              ChannelDirectoryStatus.favourites,
              if (isAdmin) ChannelDirectoryStatus.suspended,
            ])
              AppChoiceChip(
                label: switch (filter) {
                  ChannelDirectoryStatus.following => 'Following',
                  ChannelDirectoryStatus.favourites => 'Favourites',
                  ChannelDirectoryStatus.suspended => 'Suspended',
                },
                selected: status == filter,
                showCheckmark: false,
                onSelected: (selected) =>
                    onStatusChanged(selected ? filter : null),
              ),
          ],
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final item in languages) ...[
                AppChoiceChip(
                  label: item.shortLabel,
                  selected: language == item.code,
                  showCheckmark: false,
                  onSelected: (selected) =>
                      onLanguageChanged(selected ? item.code : null),
                ),
                const SizedBox(width: 8),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
