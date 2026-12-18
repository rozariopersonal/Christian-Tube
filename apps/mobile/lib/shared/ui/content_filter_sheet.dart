import 'package:flutter/material.dart';

import '../../core/layout/adaptivity.dart';
import '../../core/layout/content_width.dart';
import '../../core/theme/app_tokens.dart';
import 'channel_avatar.dart';
import 'channel_selection_indicator.dart';
import 'content_filter_bar.dart';
import 'group_avatar.dart';
import 'search_chip_button.dart';

/// Status option displayed inside [ContentFilterSheet].
@immutable
class FilterStatusOption {
  final String id;
  final String label;

  const FilterStatusOption({
    required this.id,
    required this.label,
  });

  static const List<FilterStatusOption> videoAndShortDefaults = [
    FilterStatusOption(id: 'all', label: 'All'),
    FilterStatusOption(id: 'unwatched', label: 'Unwatched'),
    FilterStatusOption(id: 'in_progress', label: 'In Progress'),
    FilterStatusOption(id: 'watched', label: 'Watched'),
  ];

  static const List<FilterStatusOption> audioDefaults = [
    FilterStatusOption(id: 'all', label: 'All'),
    FilterStatusOption(id: 'downloaded', label: 'Downloaded'),
    FilterStatusOption(id: 'in_progress', label: 'In Progress'),
  ];
}

/// Staged selection committed when the user taps the primary CTA inside
/// [ContentFilterSheet].
@immutable
class ContentFilterSheetResult {
  final String status;
  final Set<String> channelIds;
  final Set<String> groupIds;
  final String category;

  const ContentFilterSheetResult({
    required this.status,
    required this.channelIds,
    this.groupIds = const {},
    this.category = 'All',
  });
}

/// Unified, token-driven filter modal sheet across Videos, Shorts, and Audio.
///
/// Stages changes locally and commits only when `Apply` / `Show all <Noun>` is
/// tapped; backdrop taps and swipe dismissals discard staged edits.
class ContentFilterSheet extends StatefulWidget {
  final bool useOnboardingChipStyle;
  final String itemNoun;
  final List<FilterStatusOption> statusOptions;
  final String initialStatus;
  final List<String> categories;
  final String initialCategory;

  /// Null hides the channel section completely (e.g. Audio sections); an empty
  /// list renders the `"No followed channels yet"` state.
  final List<FilterChannelOption>? channels;
  final Set<String> initialChannelIds;
  final List<FilterGroupOption>? groups;
  final Set<String> initialGroupIds;
  final VoidCallback? onManageChannels;

  const ContentFilterSheet({
    super.key,
    this.useOnboardingChipStyle = false,
    required this.itemNoun,
    required this.statusOptions,
    this.initialStatus = 'all',
    this.categories = const [],
    this.initialCategory = 'All',
    this.channels,
    this.initialChannelIds = const {},
    this.groups,
    this.initialGroupIds = const {},
    this.onManageChannels,
  });

  static Future<ContentFilterSheetResult?> show(
    BuildContext context, {
    required String itemNoun,
    bool useOnboardingChipStyle = false,
    required List<FilterStatusOption> statusOptions,
    String initialStatus = 'all',
    List<String> categories = const [],
    String initialCategory = 'All',
    List<FilterChannelOption>? channels,
    Set<String> initialChannelIds = const {},
    List<FilterGroupOption>? groups,
    Set<String> initialGroupIds = const {},
    VoidCallback? onManageChannels,
  }) {
    final isCompact = ScreenClass.of(context).isCompact;
    final tokens = context.tokens;
    return showModalBottomSheet<ContentFilterSheetResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      backgroundColor: tokens.surface,
      sheetAnimationStyle: kDefaultSheetAnimationStyle,
      constraints: isCompact ? null : const BoxConstraints(maxWidth: 640),
      builder: (_) => ContentFilterSheet(
        itemNoun: itemNoun,
        useOnboardingChipStyle: useOnboardingChipStyle,
        statusOptions: statusOptions,
        initialStatus: initialStatus,
        categories: categories,
        initialCategory: initialCategory,
        channels: channels,
        initialChannelIds: initialChannelIds,
        groups: groups,
        initialGroupIds: initialGroupIds,
        onManageChannels: onManageChannels,
      ),
    );
  }

  @override
  State<ContentFilterSheet> createState() => _ContentFilterSheetState();
}

class _ContentFilterSheetState extends State<ContentFilterSheet> {
  final TextEditingController _searchController = TextEditingController();
  late String _status;
  late String _category;
  late Set<String> _selectedChannelIds;
  late Set<String> _selectedGroupIds;
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _status = widget.initialStatus;
    _category = widget.initialCategory;
    _selectedChannelIds = Set<String>.from(widget.initialChannelIds);
    _selectedGroupIds = Set<String>.from(widget.initialGroupIds);
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  int get _stagedCount {
    var count = _selectedChannelIds.length + _selectedGroupIds.length;
    if (_status != 'all') count++;
    if (_category != 'All' && _category.isNotEmpty) count++;
    return count;
  }

  void _resetStaged() {
    setState(() {
      _status = 'all';
      _category = 'All';
      _selectedChannelIds.clear();
      _selectedGroupIds.clear();
      _searchController.clear();
      _searchQuery = '';
    });
  }

  void _toggleGroup(String id) {
    setState(() {
      if (_selectedGroupIds.contains(id)) {
        _selectedGroupIds.remove(id);
      } else {
        _selectedGroupIds.add(id);
      }
    });
  }

  void _toggleChannel(String id) {
    setState(() {
      if (_selectedChannelIds.contains(id)) {
        _selectedChannelIds.remove(id);
      } else {
        _selectedChannelIds.add(id);
      }
    });
  }

  void _commit() {
    Navigator.of(context).pop(
      ContentFilterSheetResult(
        status: _status,
        channelIds: Set<String>.unmodifiable(_selectedChannelIds),
        groupIds: Set<String>.unmodifiable(_selectedGroupIds),
        category: _category,
      ),
    );
  }

  void _openManageChannels() {
    Navigator.of(context).pop();
    widget.onManageChannels?.call();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final stagedCount = _stagedCount;
    final channels = widget.channels;
    final cleanQuery = _searchQuery.trim().toLowerCase();
    final filteredChannels = channels == null
        ? const <FilterChannelOption>[]
        : (cleanQuery.isEmpty
            ? channels
            : channels
                .where((c) => c.name.toLowerCase().contains(cleanQuery))
                .toList(growable: false));

    final double maxHeight = MediaQuery.sizeOf(context).height * 0.85;
    final double bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: maxHeight),
      child: Padding(
        padding: EdgeInsets.only(bottom: bottomInset),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 8, 8),
              child: Row(
                children: [
                  Text(
                    'Filters',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: tokens.onSurface,
                    ),
                  ),
                  if (stagedCount > 0) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: tokens.accent,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '$stagedCount',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: theme.colorScheme.onPrimary,
                        ),
                      ),
                    ),
                  ],
                  const Spacer(),
                  TextButton(
                    onPressed: stagedCount > 0 ? _resetStaged : null,
                    child: const Text('Reset'),
                  ),
                ],
              ),
            ),

            Flexible(
              child: CustomScrollView(
                shrinkWrap: true,
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                slivers: [
                  SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Status options
                        if (widget.statusOptions.isNotEmpty) ...[
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Text(
                              'Status',
                              style: theme.textTheme.labelMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                for (final option in widget.statusOptions)
                                  SearchChipButton(
                                    useOnboardingStyle:
                                        widget.useOnboardingChipStyle,
                                    label: option.label,
                                    selected: _status == option.id,
                                    onTap: () =>
                                        setState(() => _status = option.id),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                        ],

                        // Optional category chips (Audio Archive)
                        if (widget.categories.isNotEmpty) ...[
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Text(
                              'Category',
                              style: theme.textTheme.labelMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                for (final cat in widget.categories)
                                  SearchChipButton(
                                    useOnboardingStyle:
                                        widget.useOnboardingChipStyle,
                                    label: cat,
                                    selected: _category == cat,
                                    onTap: () =>
                                        setState(() => _category = cat),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                        ],

                        // Optional Groups section
                        if (widget.groups != null &&
                            widget.groups!.isNotEmpty) ...[
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Text(
                              _selectedGroupIds.isEmpty
                                  ? 'Groups (${widget.groups!.length})'
                                  : 'Groups (${_selectedGroupIds.length} selected)',
                              style: theme.textTheme.labelMedium?.copyWith(
                                color: tokens.onSurfaceMuted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                for (final group in widget.groups!)
                                  SearchChipButton(
                                    useOnboardingStyle:
                                        widget.useOnboardingChipStyle,
                                    label: group.name,
                                    maxWidth: 180,
                                    leading: GroupAvatar(
                                      iconName: group.iconName,
                                      iconColor: group.iconColor,
                                      label: group.name,
                                      size: 18,
                                    ),
                                    selected:
                                        _selectedGroupIds.contains(group.id),
                                    onTap: () => _toggleGroup(group.id),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                        ],

                        // Optional searchable multi-select channel list header
                        if (channels != null) ...[
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    _selectedChannelIds.isEmpty
                                        ? 'Channels (${channels.length})'
                                        : 'Channels (${_selectedChannelIds.length} selected)',
                                    style:
                                        theme.textTheme.labelMedium?.copyWith(
                                      color: tokens.onSurfaceMuted,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                                if (widget.onManageChannels != null)
                                  TextButton(
                                    onPressed: _openManageChannels,
                                    style: TextButton.styleFrom(
                                      visualDensity: VisualDensity.compact,
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8),
                                    ),
                                    child: const Text('Explore channels'),
                                  ),
                              ],
                            ),
                          ),
                          if (channels.isEmpty)
                            Padding(
                              padding:
                                  const EdgeInsets.fromLTRB(16, 8, 16, 20),
                              child: Container(
                                padding: const EdgeInsets.all(16),
                                decoration: BoxDecoration(
                                  color: tokens.surfaceVariant,
                                  borderRadius: BorderRadius.circular(12),
                                  border:
                                      Border.all(color: tokens.surfaceBorder),
                                ),
                                child: Text(
                                  'No followed channels yet.',
                                  textAlign: TextAlign.center,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    color: tokens.onSurfaceMuted,
                                  ),
                                ),
                              ),
                            )
                          else ...[
                            const SizedBox(height: 6),
                            Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 16),
                              child: TextField(
                                controller: _searchController,
                                onChanged: (value) =>
                                    setState(() => _searchQuery = value),
                                style: TextStyle(color: tokens.onSurface),
                                decoration: InputDecoration(
                                  hintText: 'Search channels',
                                  hintStyle:
                                      TextStyle(color: tokens.onSurfaceMuted),
                                  prefixIcon: Icon(
                                    Icons.search_rounded,
                                    color: tokens.onSurfaceMuted,
                                    size: 20,
                                  ),
                                  suffixIcon: _searchQuery.isNotEmpty
                                      ? IconButton(
                                          icon: Icon(
                                            Icons.close_rounded,
                                            color: tokens.onSurfaceMuted,
                                            size: 18,
                                          ),
                                          tooltip: 'Clear search',
                                          onPressed: () {
                                            _searchController.clear();
                                            setState(() => _searchQuery = '');
                                          },
                                        )
                                      : null,
                                  filled: true,
                                  fillColor: tokens.surfaceVariant,
                                  isDense: true,
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 10,
                                  ),
                                  enabledBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(8),
                                    borderSide:
                                        BorderSide(color: tokens.surfaceBorder),
                                  ),
                                  focusedBorder: OutlineInputBorder(
                                    borderRadius: BorderRadius.circular(8),
                                    borderSide:
                                        BorderSide(color: tokens.accent),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                        ],
                      ],
                    ),
                  ),
                  if (channels != null && channels.isNotEmpty)
                    if (filteredChannels.isEmpty)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'No channels matching "$_searchQuery"',
                                textAlign: TextAlign.center,
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                              const SizedBox(height: 8),
                              TextButton(
                                onPressed: () {
                                  _searchController.clear();
                                  setState(() => _searchQuery = '');
                                },
                                child: const Text('Clear'),
                              ),
                            ],
                          ),
                        ),
                      )
                    else
                      SliverPadding(
                        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                        sliver: SliverList.builder(
                          itemCount: filteredChannels.length,
                          itemBuilder: (context, index) {
                            final channel = filteredChannels[index];
                            final isSelected =
                                _selectedChannelIds.contains(channel.id);
                            return Padding(
                              padding: const EdgeInsets.symmetric(vertical: 1),
                              child: Semantics(
                                key: ValueKey('filter-channel-${channel.id}'),
                                checked: isSelected,
                                child: Material(
                                  color: isSelected
                                      ? tokens.surfaceVariant
                                      : tokens.surface,
                                  borderRadius: BorderRadius.circular(10),
                                  clipBehavior: Clip.antiAlias,
                                  child: InkWell(
                                    onTap: () => _toggleChannel(channel.id),
                                    child: Container(
                                      constraints: const BoxConstraints(
                                        minHeight: kMinInteractiveDimension,
                                      ),
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 4,
                                      ),
                                      child: Row(
                                        children: [
                                          ChannelAvatar(
                                            avatarUrl: channel.avatarUrl,
                                            channelTitle: channel.name,
                                            radius: 16,
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Text(
                                              channel.name,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: theme.textTheme.bodyMedium
                                                  ?.copyWith(
                                                color: tokens.onSurface,
                                                fontWeight: isSelected
                                                    ? FontWeight.w600
                                                    : FontWeight.normal,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          ChannelSelectionIndicator(
                                            selected: isSelected,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                ],
              ),
            ),

            // Sticky footer CTA
            Container(
              decoration: BoxDecoration(
                border: Border(
                  top: BorderSide(color: tokens.surfaceBorder, width: 1),
                ),
              ),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              child: FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: tokens.accent,
                  foregroundColor: theme.colorScheme.onPrimary,
                  minimumSize: const Size(double.infinity, 46),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                onPressed: _commit,
                child: Text(
                  stagedCount == 0
                      ? 'Show all ${widget.itemNoun}'
                      : 'Apply ($stagedCount)',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
