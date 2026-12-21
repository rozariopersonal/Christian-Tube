import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/language_selection_row.dart';
import '../../../shared/ui/pill_search_field.dart';
import '../controllers/language_bible_controller.dart';

export '../../../shared/ui/language_selection_row.dart';

class LanguageSettingsList extends StatelessWidget {
  final LanguageBibleState state;
  final ValueChanged<String> onSearch;
  final ValueChanged<String> onToggle;

  const LanguageSettingsList({
    super.key,
    required this.state,
    required this.onSearch,
    required this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final languages = state.languages;
    final text = Theme.of(context).textTheme;
    return ListView(
      padding:
          EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom + 16),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Readable content languages', style: text.titleMedium),
              const SizedBox(height: 4),
              Text(
                'Filter books, sermons, articles, and songs by your selected languages.',
                style: text.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
              ),
              const SizedBox(height: 12),
              PillSearchField(
                  hintText: 'Search languages...', onChanged: onSearch),
            ],
          ),
        ),
        if (languages.isEmpty)
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text('No languages found', style: text.bodyMedium),
          ),
        for (final language in languages) ...[
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: LanguageSelectionRow(
              language: language,
              selected: state.selected(language.code),
              enabled: !state.saving,
              onTap: () => onToggle(language.code),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Divider(height: 1, color: tokens.surfaceBorder),
          ),
        ],
      ],
    );
  }
}
