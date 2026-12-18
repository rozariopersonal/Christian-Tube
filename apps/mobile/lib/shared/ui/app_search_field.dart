import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// Consistent search chrome; the caller owns search timing and submission.
class AppSearchField extends StatelessWidget {
  const AppSearchField({
    super.key,
    required this.controller,
    required this.label,
    required this.hintText,
    this.errorText,
    this.onChanged,
    this.onClear,
    this.onSubmitted,
    this.autofocus = false,
    this.showSearchIcon = true,
  });

  final TextEditingController controller;
  final String label;
  final String hintText;
  final String? errorText;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onClear;
  final ValueChanged<String>? onSubmitted;
  final bool autofocus;
  final bool showSearchIcon;

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    OutlineInputBorder outline(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: color, width: width),
        );
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (context, value, child) => TextField(
        controller: controller,
        autofocus: autofocus,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
        textInputAction: TextInputAction.search,
        style: Theme.of(context).textTheme.bodyMedium,
        decoration: InputDecoration(
          labelText: label,
          floatingLabelBehavior: FloatingLabelBehavior.always,
          errorText: errorText,
          hintText: hintText,
          isDense: true,
          filled: true,
          fillColor: tokens.surfaceVariant,
          enabledBorder: outline(tokens.surfaceBorder),
          focusedBorder: outline(tokens.accent, 2),
          errorBorder: outline(Theme.of(context).colorScheme.error),
          focusedErrorBorder: outline(Theme.of(context).colorScheme.error, 2),
          prefixIcon: showSearchIcon
              ? const Icon(Icons.search_rounded, size: 20)
              : null,
          suffixIcon: value.text.isEmpty
              ? null
              : IconButton(
                  tooltip: 'Clear search',
                  icon: const Icon(Icons.clear_rounded, size: 20),
                  onPressed: () {
                    controller.clear();
                    if (onClear case final clear?) {
                      clear();
                    } else {
                      onChanged?.call('');
                    }
                  },
                ),
        ),
      ),
    );
  }
}
