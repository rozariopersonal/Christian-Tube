import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_avatar.dart';
import 'channel_selection_indicator.dart';
import 'language_meta.dart';

enum ChannelRowMode { browse, onboarding }

typedef ChannelSection = ({String label, List<Channel> channels});

Set<String> channelLanguageKeys(Iterable<String> values) => values
    .map((value) => LanguageMeta.canonicalCode(value.trim()).split(RegExp('[-_]')).first)
    .where((key) => key.isNotEmpty && key != 'all')
    .toSet();

List<LanguageMeta> channelLanguageLabels(Channel channel) =>
    channelLanguageKeys(channel.languageCodes)
        .map((code) => LanguageMeta.allLanguages[code])
        .whereType<LanguageMeta>()
        .where((meta) => meta.nativeName.isNotEmpty)
        .toList();

List<ChannelSection> groupChannelDirectory(
  Iterable<Channel> channels, {
  required Iterable<String> preferredLanguages,
  Set<String> favourites = const {},
  String search = '',
}) {
  final preferred = preferredLanguages.any(
    (value) => LanguageMeta.canonicalCode(value) == 'all',
  ) ? <String>{} : channelLanguageKeys(preferredLanguages);
  final seen = <String>{};
  final query = search.trim().toLowerCase();
  final matches = channels.where((channel) {
    if (!seen.add(channel.id)) return false;
    return query.isEmpty ||
        channel.title.toLowerCase().contains(query) ||
        (channel.description?.toLowerCase().contains(query) ?? false) ||
        channelLanguageLabels(channel).any((language) =>
            language.nativeName.toLowerCase().contains(query) ||
            language.englishName.toLowerCase().contains(query));
  }).toList()
    ..sort((a, b) {
      final count = b.videoCount.compareTo(a.videoCount);
      if (count != 0) return count;
      final title = a.title.toLowerCase().compareTo(b.title.toLowerCase());
      return title == 0 ? a.id.compareTo(b.id) : title;
    });
  final favourite = <Channel>[];
  final recommended = <Channel>[];
  final other = <Channel>[];
  for (final channel in matches) {
    if (favourites.contains(channel.id)) {
      favourite.add(channel);
    } else if (channelLanguageKeys(channel.languageCodes).any(preferred.contains)) {
      recommended.add(channel);
    } else {
      other.add(channel);
    }
  }
  return [
    if (favourite.isNotEmpty) (label: 'Favourites', channels: favourite),
    if (recommended.isNotEmpty) (label: 'Recommended', channels: recommended),
    if (other.isNotEmpty) (label: 'Other channels', channels: other),
  ];
}

class ChannelDirectoryFavourite extends ChangeNotifier {
  ChannelDirectoryFavourite._();
  static final instance = ChannelDirectoryFavourite._();
  SharedPreferences? _prefs;
  Future<void>? _loading;
  final Map<String, Set<String>> _pending = {};

  Future<void> load() => _loading ??= _load();

  Future<void> _load() async {
    _prefs = await SharedPreferences.getInstance();
    notifyListeners();
  }

  String _key(String? account) => account == null
      ? 'channel_directory_favourites_guest'
      : 'channel_directory_favourites_account_${account.toLowerCase()}';

  Set<String> ids(String? account) {
    final key = _key(account);
    return _pending[key] ?? _prefs?.getStringList(key)?.toSet() ?? {};
  }

  Future<void> toggle(String? account, String id) async {
    await load();
    final key = _key(account);
    final value = {...ids(account)};
    if (!value.add(id)) value.remove(id);
    _pending[key] = value;
    notifyListeners();
    try {
      await _prefs!.setStringList(key, value.toList());
    } finally {
      if (identical(_pending[key], value)) _pending.remove(key);
      notifyListeners();
    }
  }
}

class ChannelDirectoryHeading extends StatelessWidget {
  final String label;
  const ChannelDirectoryHeading(this.label, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Semantics(
          header: true,
          child: Text(label, style: Theme.of(context).textTheme.titleMedium),
        ),
      );
}

class ChannelDirectoryRow extends StatelessWidget {
  final Channel channel;
  final ChannelRowMode mode;
  final bool selected;
  final bool favourite;
  final VoidCallback onTap;
  final VoidCallback? onFollow;
  final VoidCallback? onFavourite;
  final Widget? menu;

  const ChannelDirectoryRow({
    super.key,
    required this.channel,
    required this.mode,
    required this.onTap,
    this.selected = false,
    this.favourite = false,
    this.onFollow,
    this.onFavourite,
    this.menu,
  });

  @override
  Widget build(BuildContext context) {
    final onboarding = mode == ChannelRowMode.onboarding;
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final title = channel.isActive ? channel.title : '${channel.title} (Suspended)';
    final count = channel.videoCount;
    final metadata = theme.textTheme.bodySmall?.copyWith(color: tokens.onSurfaceMuted);

    return Material(
      color: Colors.transparent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            checked: onboarding ? selected : null,
            button: !onboarding,
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ChannelAvatar(avatarUrl: channel.avatarUrl, channelTitle: channel.title, radius: 22),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(title, maxLines: 2, overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 10,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Text('$count ${count == 1 ? 'video' : 'videos'}', style: metadata),
                              for (final language in channelLanguageLabels(channel))
                                Text(language.nativeName, style: metadata?.copyWith(fontWeight: FontWeight.w600)),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsetsDirectional.only(start: 56),
            child: Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (onFavourite != null)
                  Semantics(
                    toggled: favourite,
                    child: TextButton.icon(
                      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                      onPressed: onFavourite,
                      icon: Icon(
                        favourite ? Icons.favorite : Icons.favorite_border,
                        color: Colors.red,
                        size: 18,
                      ),
                      label: Text('Favourite', style: TextStyle(color: tokens.onSurface)),
                    ),
                  ),
                if (onboarding)
                  Semantics(
                    checked: selected,
                    child: TextButton(
                      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                      onPressed: onTap,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          ChannelSelectionIndicator(selected: selected),
                          const SizedBox(width: 8),
                          Flexible(child: Text(selected ? 'Following' : 'Follow')),
                        ],
                      ),
                    ),
                  )
                else
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: channel.isSubscribed ? context.accent : tokens.surfaceVariant,
                      foregroundColor: channel.isSubscribed ? tokens.onScrim : tokens.onSurface,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                      minimumSize: const Size(48, 36),
                      tapTargetSize: MaterialTapTargetSize.padded,
                      visualDensity: VisualDensity.standard,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                    ),
                    onPressed: onFollow,
                    child: Text(channel.isSubscribed ? 'Following' : 'Follow',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                  ),
                if (menu != null) menu!,
              ],
            ),
          ),
          Divider(indent: 56, height: 1, color: tokens.surfaceBorder),
        ],
      ),
    );
  }
}
