import 'package:flutter/material.dart';

import '../../../core/layout/content_width.dart';
import '../../../shared/ui/pill_search_field.dart';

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
    return SafeArea(
      bottom: false,
      child: MaxWidthBox(
        heightFactor: 1.0,
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
        child: PillSearchField(
          controller: controller,
          focusNode: focusNode,
          onSubmitted: onSubmitted,
          onClear: onClear,
          hintText: hintText,
          autofocus: autofocus,
        ),
      ),
    );
  }
}
