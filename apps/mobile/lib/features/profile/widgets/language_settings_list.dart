import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/channel_selection_indicator.dart';
import '../../../shared/ui/language_meta.dart';
import '../controllers/language_bible_controller.dart';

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
              TextField(
                onChanged: onSearch,
                decoration: const InputDecoration(
                  hintText: 'Search languages...',
                  prefixIcon: Icon(Icons.search_rounded),
                  border: OutlineInputBorder(),
                ),
              ),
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
            child: _LanguageRow(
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

class _LanguageRow extends StatelessWidget {
  final LanguageMeta language;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  const _LanguageRow({
    required this.language,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    return MergeSemantics(
      child: Semantics(
        checked: selected,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(children: [
              CircleAvatar(
                backgroundColor: tokens.surfaceVariant,
                foregroundColor: tokens.onSurface,
                child:
                    Text(language.code.toUpperCase(), style: text.labelLarge),
              ),
              const SizedBox(width: 12),
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(language.englishName, style: text.titleMedium),
                  Text(
                      language.nativeName.isEmpty
                          ? language.englishName
                          : language.nativeName,
                      style: text.bodyMedium
                          ?.copyWith(color: tokens.onSurfaceMuted)),
                ],
              )),
              const SizedBox(width: 8),
              ChannelSelectionIndicator(selected: selected),
            ]),
          ),
        ),
      ),
    );
  }
}
