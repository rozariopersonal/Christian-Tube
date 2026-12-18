import 'package:flutter/material.dart';

import '../../core/layout/content_width.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_avatar.dart';
import 'group_avatar.dart';
import 'search_chip_button.dart';

@immutable
class FilterGroupOption {
  final String id;
  final String name;
  final String? iconName;
  final String? iconColor;

  const FilterGroupOption({
    required this.id,
    required this.name,
    this.iconName,
    this.iconColor,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FilterGroupOption &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          name == other.name &&
          iconName == other.iconName &&
          iconColor == other.iconColor;

  @override
  int get hashCode => Object.hash(id, name, iconName, iconColor);
}

/// Lightweight channel descriptor for shared filter bars and sheets so UI
/// primitives stay decoupled from feature-specific channel models.
@immutable
class FilterChannelOption {
  final String id;
  final String name;
  final String? avatarUrl;

  const FilterChannelOption({
    required this.id,
    required this.name,
    this.avatarUrl,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is FilterChannelOption &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          name == other.name &&
          avatarUrl == other.avatarUrl;

  @override
  int get hashCode => Object.hash(id, name, avatarUrl);
}

/// Quick-action chip specification rendered inside [ContentFilterBar].
@immutable
class FilterQuickChip {
  final String id;
  final String label;
  final IconData? icon;
  final bool selected;
  final VoidCallback onTap;

  const FilterQuickChip({
    required this.id,
    required this.label,
    this.icon,
    required this.selected,
    required this.onTap,
  });
}

/// Ranks [subscribed] channels by descending watch/playback frequency in
/// [frequencyByChannelId], preserving subscription order on ties for stability.
List<FilterChannelOption> rankFrequentChannels(
  List<FilterChannelOption> subscribed,
  Map<String, int> frequencyByChannelId, {
  int limit = 3,
}) {
  if (subscribed.isEmpty || limit <= 0) return const [];
  final indexed = subscribed.asMap().entries.toList(growable: false);
  indexed.sort((a, b) {
    final freqA = frequencyByChannelId[a.value.id] ?? 0;
    final freqB = frequencyByChannelId[b.value.id] ?? 0;
    final cmp = freqB.compareTo(freqA);
    return cmp != 0 ? cmp : a.key.compareTo(b.key);
  });
  return indexed.take(limit).map((e) => e.value).toList(growable: false);
}

/// Unified filter strip across Videos, Shorts, and Audio sections.
///
/// Pins a `34×34` icon-only `Filters` trigger with an unclipped count badge
/// on the left (outside the horizontal scroll area) followed by `All`,
/// caller-defined quick chips, and up to 3 frequent channel chips using
/// [SearchChipButton].
class ContentFilterBar extends StatefulWidget {
  final bool useOnboardingChipStyle;
  final int activeFilterCount;
  final VoidCallback onOpenFilters;
  final bool showAllChip;
  final bool isAllSelected;
  final VoidCallback? onSelectAll;
  final List<FilterQuickChip> quickChips;
  final List<FilterChannelOption> frequentChannels;
  final Set<String> selectedChannelIds;
  final ValueChanged<String>? onToggleChannel;
  final List<FilterGroupOption> groups;
  final Set<String> selectedGroupIds;
  final ValueChanged<String>? onToggleGroup;
  final double? maxWidth;
  final bool showBottomBorder;
  final EdgeInsetsGeometry padding;

  const ContentFilterBar({
    super.key,
    this.useOnboardingChipStyle = false,
    required this.activeFilterCount,
    required this.onOpenFilters,
    this.showAllChip = true,
    this.isAllSelected = true,
    this.onSelectAll,
    this.quickChips = const [],
    this.frequentChannels = const [],
    this.selectedChannelIds = const {},
    this.onToggleChannel,
    this.groups = const [],
    this.selectedGroupIds = const {},
    this.onToggleGroup,
    this.maxWidth,
    this.showBottomBorder = true,
    this.padding = const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
  });

  @override
  State<ContentFilterBar> createState() => _ContentFilterBarState();
}

class _ContentFilterBarState extends State<ContentFilterBar> {
  final ScrollController _scrollController = ScrollController();

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final hasSheetFilters = widget.activeFilterCount > 0;
    final triggerBg = hasSheetFilters ? tokens.onSurface : tokens.surfaceVariant;
    final triggerFg =
        hasSheetFilters ? tokens.surface : tokens.onSurfaceMuted;

    return Container(
      decoration: BoxDecoration(
        border: widget.showBottomBorder
            ? Border(bottom: BorderSide(color: tokens.surfaceBorder, width: 1))
            : null,
      ),
      child: MaxWidthBox(
        maxWidth: widget.maxWidth ?? kContentMaxWidth,
        heightFactor: 1.0,
        padding: widget.padding,
        child: SizedBox(
          height: 36,
          child: Row(
            children: [
              Semantics(
                container: true,
                button: true,
                excludeSemantics: true,
                label: 'Filters',
                value: hasSheetFilters
                    ? '${widget.activeFilterCount} active'
                    : null,
                child: Tooltip(
                  message: 'Filters',
                  excludeFromSemantics: true,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Material(
                        color: triggerBg,
                        borderRadius: BorderRadius.circular(8),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: widget.onOpenFilters,
                          borderRadius: BorderRadius.circular(8),
                          child: SizedBox(
                            width: 34,
                            height: 34,
                            child: Icon(
                              Icons.tune_rounded,
                              size: 18,
                              color: triggerFg,
                            ),
                          ),
                        ),
                      ),
                      if (hasSheetFilters)
                        Positioned(
                          top: -4,
                          right: -4,
                          child: Container(
                            constraints: const BoxConstraints(
                              minWidth: 16,
                              minHeight: 16,
                            ),
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            decoration: BoxDecoration(
                              color: tokens.accent,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: tokens.background,
                                width: 1.5,
                              ),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              '${widget.activeFilterCount}',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: Theme.of(context).colorScheme.onPrimary,
                                height: 1.0,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Container(
                width: 1,
                height: 20,
                color: tokens.surfaceBorder,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: SingleChildScrollView(
                  controller: _scrollController,
                  scrollDirection: Axis.horizontal,
                  clipBehavior: Clip.hardEdge,
                  child: Row(
                    children: [
                      if (widget.showAllChip) ...[
                        SearchChipButton(
                          useOnboardingStyle: widget.useOnboardingChipStyle,
                          label: 'All',
                          selected: widget.isAllSelected,
                          onTap: widget.onSelectAll,
                        ),
                        if (widget.quickChips.isNotEmpty ||
                            widget.frequentChannels.isNotEmpty)
                          const SizedBox(width: 8),
                      ],
                      for (var i = 0; i < widget.quickChips.length; i++) ...[
                        SearchChipButton(
                          useOnboardingStyle: widget.useOnboardingChipStyle,
                          label: widget.quickChips[i].label,
                          icon: widget.quickChips[i].icon,
                          selected: widget.quickChips[i].selected,
                          onTap: widget.quickChips[i].onTap,
                        ),
                        if (i < widget.quickChips.length - 1 ||
                            widget.groups.isNotEmpty ||
                            widget.frequentChannels.isNotEmpty)
                          const SizedBox(width: 8),
                      ],
                      for (var i = 0; i < widget.groups.length; i++) ...[
                        SearchChipButton(
                          useOnboardingStyle: widget.useOnboardingChipStyle,
                          label: widget.groups[i].name,
                          maxWidth: 140,
                          leading: GroupAvatar(
                            iconName: widget.groups[i].iconName,
                            iconColor: widget.groups[i].iconColor,
                            label: widget.groups[i].name,
                            size: 18,
                          ),
                          selected: widget.selectedGroupIds
                              .contains(widget.groups[i].id),
                          onTap: widget.onToggleGroup == null
                              ? null
                              : () =>
                                  widget.onToggleGroup!(widget.groups[i].id),
                        ),
                        if (i < widget.groups.length - 1 ||
                            widget.frequentChannels.isNotEmpty)
                          const SizedBox(width: 8),
                      ],
                      for (var i = 0;
                          i < widget.frequentChannels.length;
                          i++) ...[
                        SearchChipButton(
                          useOnboardingStyle: widget.useOnboardingChipStyle,
                          label: widget.frequentChannels[i].name,
                          maxWidth: 140,
                          leading: ChannelAvatar(
                            avatarUrl: widget.frequentChannels[i].avatarUrl,
                            channelTitle: widget.frequentChannels[i].name,
                            radius: 9,
                          ),
                          selected: widget.selectedChannelIds
                              .contains(widget.frequentChannels[i].id),
                          onTap: widget.onToggleChannel == null
                              ? null
                              : () => widget.onToggleChannel!(
                                    widget.frequentChannels[i].id,
                                  ),
                        ),
                        if (i < widget.frequentChannels.length - 1)
                          const SizedBox(width: 8),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
