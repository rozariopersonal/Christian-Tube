import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';
import 'channel_selection_indicator.dart';
import 'language_meta.dart';

class LanguageSelectionRow extends StatelessWidget {
  final LanguageMeta language;
  final bool selected;
  final bool enabled;
  final bool singleSelect;
  final VoidCallback onTap;

  const LanguageSelectionRow({
    super.key,
    required this.language,
    required this.selected,
    required this.enabled,
    this.singleSelect = false,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final text = Theme.of(context).textTheme;
    return MergeSemantics(
      child: Semantics(
        checked: selected,
        inMutuallyExclusiveGroup: singleSelect,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(children: [
              CircleAvatar(
                backgroundColor: tokens.surfaceVariant,
                foregroundColor: tokens.onSurface,
                child: language.code.isEmpty
                    ? const Icon(Icons.language_rounded)
                    : Text(language.code.toUpperCase(), style: text.labelLarge),
              ),
              const SizedBox(width: 12),
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(language.englishName, style: text.titleMedium),
                  if (!singleSelect ||
                      (language.nativeName.isNotEmpty &&
                          language.nativeName != language.englishName))
                    Text(
                      language.nativeName.isEmpty
                          ? language.englishName
                          : language.nativeName,
                      style: text.bodyMedium
                          ?.copyWith(color: tokens.onSurfaceMuted),
                    ),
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
