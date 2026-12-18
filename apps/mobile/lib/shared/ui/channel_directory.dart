import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/models/channel.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_avatar.dart';
import 'channel_follow_tile.dart';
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

enum ChannelAdminAction { remove, suspend, restore }

class ChannelDirectoryRow extends StatelessWidget {
  final Channel channel;
  final ChannelRowMode mode;
  final bool selected;
  final bool favourite;
  final VoidCallback onTap;
  final VoidCallback? onFollow;
  final VoidCallback? onFavourite;
  final VoidCallback? onToggleActive;
  final VoidCallback? onRemove;
  final ChannelAdminAction? pendingAdminAction;

  const ChannelDirectoryRow({
    super.key,
    required this.channel,
    required this.mode,
    required this.onTap,
    this.selected = false,
    this.favourite = false,
    this.onFollow,
    this.onFavourite,
    this.onToggleActive,
    this.onRemove,
    this.pendingAdminAction,
  });

  @override
  Widget build(BuildContext context) {
    final onboarding = mode == ChannelRowMode.onboarding;
    final hasAdminActions = !onboarding && (onToggleActive != null || onRemove != null);
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final suspendedBadge = hasAdminActions && !channel.isActive;
    final pending = hasAdminActions ? pendingAdminAction : null;
    final title = channel.isActive || suspendedBadge
        ? channel.title
        : '${channel.title} (Suspended)';
    final titleText = Text(
      title,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
    );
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
                padding: const EdgeInsets.only(top: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ChannelAvatar(avatarUrl: channel.avatarUrl, channelTitle: channel.title, radius: 22),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (suspendedBadge)
                            Wrap(
                              spacing: 8,
                              runSpacing: 4,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                titleText,
                                DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: theme.colorScheme.errorContainer,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    child: Text(
                                      'Suspended',
                                      style: theme.textTheme.labelSmall?.copyWith(
                                        color: theme.colorScheme.onErrorContainer,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            )
                          else
                            titleText,
                          const SizedBox(height: 4),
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
            padding: EdgeInsetsDirectional.only(start: hasAdminActions ? 0 : 56),
            child: LayoutBuilder(
              builder: (context, constraints) {
                final actions = <Widget>[
                if (onFavourite != null)
                  Semantics(
                    toggled: favourite,
                    child: TextButton.icon(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: hasAdminActions
                            ? const EdgeInsets.symmetric(horizontal: 4)
                            : null,
                      ),
                      onPressed: onFavourite,
                      icon: Icon(
                        favourite ? Icons.favorite : Icons.favorite_border,
                        color: Colors.red,
                        size: 18,
                      ),
                      label: Text(
                        'Favourite',
                        style: hasAdminActions
                            ? theme.textTheme.labelLarge?.copyWith(
                                fontSize: 13, color: tokens.onSurface,
                              )
                            : TextStyle(color: tokens.onSurface),
                      ),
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
                  ChannelFollowButton(
                    isFollowed: channel.isSubscribed,
                    onPressed: onFollow,
                  ),
                if (hasAdminActions && onToggleActive != null)
                  _ChannelAdminAction(
                    label: channel.isActive ? 'Suspend' : 'Restore',
                    tooltip: channel.isActive
                        ? 'Suspend channel'
                        : 'Restore channel',
                    onPressed: pending == null ? onToggleActive : null,
                    progressLabel: switch (pending) {
                      ChannelAdminAction.suspend => 'Suspending channel',
                      ChannelAdminAction.restore => 'Restoring channel',
                      _ => null,
                    },
                  ),
                if (hasAdminActions && onRemove != null)
                  _ChannelAdminAction(
                    label: 'Remove',
                    tooltip: 'Remove channel',
                    color: theme.colorScheme.error,
                    onPressed: pending == null ? onRemove : null,
                    progressLabel: pending == ChannelAdminAction.remove ? 'Removing channel' : null,
                  ),
                ];
                final useSingleRow = hasAdminActions &&
                    constraints.maxWidth >= 340 &&
                    MediaQuery.textScalerOf(context).scale(14) <= 16;
                if (useSingleRow) {
                  return Row(
                    spacing: 2,
                    children: [
                      for (var i = 0; i < actions.length; i++)
                        Expanded(
                          flex: i < 2 ? 6 : 5,
                          child: Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: actions[i],
                          ),
                        ),
                    ],
                  );
                }
                return Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: hasAdminActions ? 2 : 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: actions,
                );
              },
            ),
          ),
          Divider(
            height: 1,
            color: tokens.surfaceBorder.withValues(
              alpha: tokens.surfaceBorder.a * 0.55,
            ),
          ),
        ],
      ),
    );
  }
}

class _ChannelAdminAction extends StatelessWidget {
  final String label;
  final String tooltip;
  final Color? color;
  final VoidCallback? onPressed;
  final String? progressLabel;

  const _ChannelAdminAction({
    required this.label,
    required this.tooltip,
    required this.onPressed,
    this.color,
    this.progressLabel,
  });

  @override
  Widget build(BuildContext context) => Tooltip(
        message: tooltip,
        excludeFromSemantics: true,
        child: TextButton(
          onPressed: onPressed,
          style: TextButton.styleFrom(
            minimumSize: const Size(48, 48),
            visualDensity: VisualDensity.standard,
            tapTargetSize: MaterialTapTargetSize.padded,
            padding: const EdgeInsets.symmetric(horizontal: 4),
            foregroundColor: color ?? context.tokens.onSurface,
          ),
          child: progressLabel != null
              ? SizedBox(
                  height: 18,
                  width: 18,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    semanticsLabel: progressLabel,
                  ),
                )
              : Text(
            label,
            semanticsLabel: tooltip,
            style: Theme.of(context).textTheme.labelLarge?.copyWith(
              fontSize: 13,
              color: color,
            ),
          ),
        ),
      );
}
