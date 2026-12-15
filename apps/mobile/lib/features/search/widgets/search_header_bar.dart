import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../core/theme/app_tokens.dart';

/// Pill-shaped search bar aligned with `AudioSearchBar` and `AGENTS.md`.
///
/// - No leading back arrow (`Navigation & Universal Back Standard`).
/// - Uses `minHeight: 44` (never a fixed height) so `2.0x` text scale never clips.
/// - Tappable leading search icon submits non-empty queries or focuses the field.
/// - Trailing clear button updates via [ValueListenableBuilder] per keystroke.
class SearchHeaderBar extends StatelessWidget {
  final TextEditingController controller;
  final FocusNode focusNode;
  final ValueChanged<String> onSubmitted;
  final VoidCallback onClear;
  final String hintText;
  final bool autofocus;

  const SearchHeaderBar({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.onSubmitted,
    required this.onClear,
    this.hintText = 'Search videos and shorts...',
    this.autofocus = true,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;

    return SafeArea(
      bottom: false,
      child: MaxWidthBox(
        heightFactor: 1.0,
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
        child: Container(
          constraints: const BoxConstraints(minHeight: 44),
          decoration: BoxDecoration(
            color: tokens.surfaceVariant,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(
              color: tokens.surfaceBorder,
              width: 1,
            ),
          ),
          child: Row(
            children: [
              IconButton(
                tooltip: 'Search',
                icon: Icon(
                  Icons.search_rounded,
                  size: 20,
                  color: tokens.onSurfaceMuted,
                ),
                onPressed: () {
                  if (controller.text.trim().isNotEmpty) {
                    onSubmitted(controller.text);
                  } else {
                    focusNode.requestFocus();
                  }
                },
              ),
              Expanded(
                child: TextField(
                  controller: controller,
                  focusNode: focusNode,
                  autofocus: autofocus,
                  textInputAction: TextInputAction.search,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: tokens.onSurface,
                  ),
                  decoration: InputDecoration(
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(vertical: 10),
                    border: InputBorder.none,
                    hintText: hintText,
                    hintStyle: theme.textTheme.bodyMedium?.copyWith(
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                  onSubmitted: onSubmitted,
                ),
              ),
              ValueListenableBuilder<TextEditingValue>(
                valueListenable: controller,
                builder: (context, value, _) {
                  if (value.text.isEmpty) {
                    return const SizedBox(width: 12);
                  }
                  return IconButton(
                    tooltip: 'Clear search',
                    icon: Icon(
                      Icons.close_rounded,
                      size: 18,
                      color: tokens.onSurfaceMuted,
                    ),
                    onPressed: onClear,
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}
