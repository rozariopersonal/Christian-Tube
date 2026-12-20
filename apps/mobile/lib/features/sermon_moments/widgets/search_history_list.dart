import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';
import '../../search/widgets/search_chip_button.dart';

/// Recent searches (or prefix suggestions while typing) plus optional
/// "Try asking" chips and a footer tip.
class SearchHistoryList extends StatelessWidget {
  final String title;
  final List<String> items;
  final String prefix;
  final ValueChanged<String> onSelect;
  final ValueChanged<String> onFill;
  final ValueChanged<String> onRemove;
  final VoidCallback onClearAll;
  final List<String> tryAsking;
  final String? tip;
  final bool boxed;
  final bool minimal;

  const SearchHistoryList({
    super.key,
    required this.title,
    required this.items,
    required this.prefix,
    required this.onSelect,
    required this.onFill,
    required this.onRemove,
    required this.onClearAll,
    this.tryAsking = const [],
    this.tip,
    this.boxed = false,
    this.minimal = false,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    final typing = prefix.trim().isNotEmpty;
    final muted = theme.textTheme.bodySmall?.copyWith(
      color: tokens.onSurfaceMuted,
      fontWeight: FontWeight.w600,
    );

    return MaxWidthBox(
      padding: EdgeInsets.symmetric(horizontal: minimal ? 16 : 12),
      child: SingleChildScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (minimal && (items.isNotEmpty || !typing))
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        title,
                        style: theme.textTheme.titleSmall?.copyWith(
                          color: tokens.onSurface,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    if (!typing && items.isNotEmpty)
                      TextButton(
                        style: TextButton.styleFrom(
                          foregroundColor: tokens.onSurfaceMuted,
                          padding: const EdgeInsetsDirectional.only(start: 12),
                          textStyle: theme.textTheme.labelMedium,
                        ),
                        onPressed: onClearAll,
                        child: const Text('Clear all'),
                      ),
                  ],
                ),
              ),
            if (!minimal && items.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 14, 0, 2),
                child: Row(
                  children: [
                    Expanded(child: Text(title, style: muted)),
                    if (!typing)
                      TextButton(
                        onPressed: onClearAll,
                        child: const Text('Clear all'),
                      ),
                  ],
                ),
              ),
            if (boxed && items.isNotEmpty)
              Material(
                color: tokens.surfaceVariant,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(color: tokens.surfaceBorder),
                ),
                clipBehavior: Clip.antiAlias,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Column(
                    children: [
                      for (var index = 0; index < items.length; index++) ...[
                        if (index != 0)
                          Divider(height: 1, color: tokens.surfaceBorder),
                        _row(items[index], typing),
                      ],
                    ],
                  ),
                ),
              )
            else
              for (var index = 0; index < items.length; index++) ...[
                if (minimal && index > 0)
                  Divider(height: 1, color: tokens.surfaceBorder),
                _row(items[index], typing),
              ],
            if (minimal && items.isEmpty && !typing)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 14),
                child: Text(
                  'Your recent searches will appear here.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
            if (!typing && tryAsking.isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 18, 4, 8),
                child: Text('Try asking', style: muted),
              ),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final s in tryAsking)
                    SearchChipButton(
                      useOnboardingStyle: true,
                      label: s,
                      onTap: () => onSelect(s),
                    ),
                ],
              ),
            ],
            if (!typing && tip != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 18, 4, 8),
                child: Text(
                  tip!,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: tokens.onSurfaceMuted,
                  ),
                ),
              ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _row(String item, bool typing) => _HistoryRow(
    text: item,
    minimal: minimal,
    prefix: typing ? prefix.trim() : '',
    showDelete: !typing,
    onTap: () => onSelect(item),
    onFill: () => onFill(item),
    onRemove: () => onRemove(item),
  );
}

class _HistoryRow extends StatelessWidget {
  final String text;
  final bool minimal;
  final String prefix;
  final bool showDelete;
  final VoidCallback onTap;
  final VoidCallback onFill;
  final VoidCallback onRemove;

  const _HistoryRow({
    required this.text,
    required this.minimal,
    required this.prefix,
    required this.showDelete,
    required this.onTap,
    required this.onFill,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final style = Theme.of(context).textTheme.bodyMedium
        ?.copyWith(color: tokens.onSurface);
    final n = prefix.length.clamp(0, text.length);
    return InkWell(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: minimal ? 54 : 48),
        child: Row(
          children: [
            if (!minimal) const SizedBox(width: 4),
            Icon(Icons.history_rounded, size: 20, color: tokens.onSurfaceMuted),
            SizedBox(width: minimal ? 12 : 14),
            Expanded(
              child: Text.rich(
                TextSpan(
                  style: style,
                  children: [
                    TextSpan(
                      text: text.substring(0, n),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    TextSpan(text: text.substring(n)),
                  ],
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            IconButton(
              tooltip: 'Fill search',
              onPressed: onFill,
              constraints: minimal
                  ? const BoxConstraints(minWidth: 40, minHeight: 48)
                  : null,
              padding: minimal ? EdgeInsets.zero : null,
              icon: Icon(
                Icons.north_west_rounded,
                size: 18,
                color: tokens.onSurfaceMuted,
              ),
            ),
            if (showDelete)
              IconButton(
                tooltip: 'Remove from history',
                onPressed: onRemove,
                constraints: minimal
                    ? const BoxConstraints(minWidth: 36, minHeight: 48)
                    : null,
                padding: minimal ? EdgeInsets.zero : null,
                icon: Icon(
                  Icons.close_rounded,
                  size: 18,
                  color: tokens.onSurfaceMuted,
                ),
              ),
          ],
        ),
      ),
    );
  }
}
