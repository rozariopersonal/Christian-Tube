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
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final filter in [
            ChannelDirectoryStatus.favourites,
            ChannelDirectoryStatus.following,
          ]) ...[
            _StatusChip(
              filter: filter,
              selected: status == filter,
              onChanged: onStatusChanged,
            ),
            const SizedBox(width: 8),
          ],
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
          if (isAdmin)
            _StatusChip(
              filter: ChannelDirectoryStatus.suspended,
              selected: status == ChannelDirectoryStatus.suspended,
              onChanged: onStatusChanged,
            ),
        ],
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({
    required this.filter,
    required this.selected,
    required this.onChanged,
  });

  final ChannelDirectoryStatus filter;
  final bool selected;
  final ValueChanged<ChannelDirectoryStatus?> onChanged;

  @override
  Widget build(BuildContext context) => AppChoiceChip(
        label: switch (filter) {
          ChannelDirectoryStatus.following => 'Following',
          ChannelDirectoryStatus.favourites => 'Favourites',
          ChannelDirectoryStatus.suspended => 'Suspended',
        },
        selected: selected,
        showCheckmark: false,
        onSelected: (value) => onChanged(value ? filter : null),
      );
}
