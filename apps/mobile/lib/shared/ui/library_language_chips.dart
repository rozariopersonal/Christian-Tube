import 'package:flutter/material.dart';

import '../services/library_page_languages.dart';
import 'app_choice_chip.dart';
import 'language_meta.dart';

/// Existing onboarding-style language chips, scoped to the current catalog.
class LibraryLanguageChips extends StatelessWidget {
  const LibraryLanguageChips(
      {super.key, required this.languages, this.leading});

  final LibraryPageLanguages languages;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final choices = languages.choices;
    if (choices.isEmpty && leading == null) return const SizedBox.shrink();
    final selected = languages.localSelection;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: 8,
        children: [
          if (leading != null) leading!,
          for (final code in choices)
            AppChoiceChip(
              key: ValueKey('library-language-$code'),
              label: LanguageMeta.fromCode(code).nativeName,
              selected: selected.contains(code),
              onSelected: (_) => languages.toggle(code),
            ),
        ],
      ),
    );
  }
}
