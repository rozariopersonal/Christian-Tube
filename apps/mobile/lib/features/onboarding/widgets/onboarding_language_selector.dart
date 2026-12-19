import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/language_meta.dart';
import '../../../shared/ui/pill_search_field.dart';
import '../../profile/widgets/language_settings_list.dart';

class OnboardingLanguageSelector extends StatefulWidget {
  final List<LanguageMeta> languages;
  final Set<String> selectedLanguages;
  final ValueChanged<String> onToggleLanguage;

  const OnboardingLanguageSelector({
    super.key,
    required this.languages,
    required this.selectedLanguages,
    required this.onToggleLanguage,
  });

  @override
  State<OnboardingLanguageSelector> createState() =>
      _OnboardingLanguageSelectorState();
}

class _OnboardingLanguageSelectorState
    extends State<OnboardingLanguageSelector> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final q = _query.trim().toLowerCase();
    final languages = widget.languages.where((l) => [
          l.englishName,
          l.nativeName,
          l.code
        ].any((v) => v.toLowerCase().contains(q)));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Choose Your Languages',
            style: text.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: AppDimens.xs),
        Text('Choose languages for channels, Bibles and reading fonts.',
            style: text.bodyMedium
                ?.copyWith(color: context.tokens.onSurfaceMuted)),
        const SizedBox(height: AppDimens.md),
        PillSearchField(
            hintText: 'Search languages...',
            onChanged: (q) => setState(() => _query = q)),
        const SizedBox(height: AppDimens.sm),
        if (languages.isEmpty) const Text('No languages found'),
        for (final language in languages) ...[
          LanguageSelectionRow(
            language: language,
            selected:
                widget.selectedLanguages.contains(language.code.toLowerCase()),
            enabled: true,
            onTap: () => widget.onToggleLanguage(language.code),
          ),
          Divider(height: 1, color: context.tokens.surfaceBorder),
        ],
      ],
    );
  }
}
