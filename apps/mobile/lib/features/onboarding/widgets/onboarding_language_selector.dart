import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/language_meta.dart';

/// Step 2: Language chips selector with full-name active filter summary.
class OnboardingLanguageSelector extends StatelessWidget {
  final List<LanguageMeta> languages;
  final Set<String> selectedLanguages;
  final ValueChanged<String> onToggleLanguage;

  const OnboardingLanguageSelector({
    super.key,
    required this.languages,
    required this.selectedLanguages,
    required this.onToggleLanguage,
  });

  String _selectedLanguageNames() {
    final names = <String>[];
    for (final lang in languages) {
      if (selectedLanguages.contains(lang.code.toLowerCase())) {
        names.add(lang.englishName);
      }
    }
    return names.isEmpty ? 'English' : names.join(', ');
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(AppDimens.lg),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Choose Your Languages',
                style: textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                'Your channels, Bible translations, and reader fonts will be tailored to these languages.',
                style: textTheme.bodyMedium?.copyWith(
                  fontSize: 13,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: AppDimens.md),
              Wrap(
                spacing: AppDimens.sm,
                runSpacing: AppDimens.sm,
                children: languages.map((lang) {
                  final isSelected = selectedLanguages.contains(
                    lang.code.toLowerCase(),
                  );
                  return FilterChip(
                    selected: isSelected,
                    showCheckmark: true,
                    checkmarkColor: colorScheme.onPrimary,
                    selectedColor: colorScheme.primary,
                    backgroundColor: tokens.surfaceVariant,
                    side: BorderSide(
                      color: isSelected
                          ? colorScheme.primary
                          : tokens.surfaceBorder,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                    ),
                    label: Text(
                      lang.displayName,
                      style: textTheme.bodyMedium?.copyWith(
                        fontSize: 13,
                        fontWeight:
                            isSelected ? FontWeight.w600 : FontWeight.w500,
                        color: isSelected
                            ? colorScheme.onPrimary
                            : tokens.onSurface,
                      ),
                    ),
                    onSelected: (_) => onToggleLanguage(lang.code),
                  );
                }).toList(growable: false),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppDimens.md),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(
            horizontal: AppDimens.lg,
            vertical: AppDimens.md,
          ),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: tokens.surfaceBorder),
          ),
          child: Row(
            children: [
              Text(
                'Selected languages',
                style: textTheme.bodyMedium?.copyWith(
                  fontSize: 13,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(width: AppDimens.md),
              Expanded(
                child: Text(
                  _selectedLanguageNames(),
                  textAlign: TextAlign.end,
                  style: textTheme.bodyMedium?.copyWith(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: context.primary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
