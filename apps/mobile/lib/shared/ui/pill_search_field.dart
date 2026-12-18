import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// Rounded search input shared by media search and in-place channel filtering.
class PillSearchField extends StatelessWidget {
  const PillSearchField({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.onSubmitted,
    required this.onClear,
    required this.hintText,
    this.onChanged,
    this.autofocus = false,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final ValueChanged<String> onSubmitted;
  final VoidCallback onClear;
  final String hintText;
  final ValueChanged<String>? onChanged;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    return Container(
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
              onChanged: onChanged,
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
    );
  }
}
