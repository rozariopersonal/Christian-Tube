import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/bible_translation_list.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';
import '../../engines/scripture/services/online_bible_service.dart';

/// Primary translation selection within the onboarding scroll view.
class OnboardingBibleVersionStep extends StatelessWidget {
  final List<BibleVersionMeta> bibles;
  final List<String> languages;
  final String selectedBibleId;
  final ValueChanged<String> onSelectBible;

  const OnboardingBibleVersionStep({
    super.key,
    required this.bibles,
    required this.languages,
    required this.selectedBibleId,
    required this.onSelectBible,
  });

  @override
  Widget build(BuildContext context) {
    final selected = bibles
        .where((v) => v.id.toUpperCase() == selectedBibleId.toUpperCase())
        .firstOrNull;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Choose Primary Bible', style: text.titleMedium),
        const SizedBox(height: AppDimens.sm),
        Text(
          'Choose the translation you want to read first.',
          style: text.bodyMedium?.copyWith(
            color: context.tokens.onSurfaceMuted,
          ),
        ),
        if (selected != null) ...[
          const SizedBox(height: AppDimens.sm),
          Text(
            BibleDownloadManager.canDownload(selected)
                ? 'This translation can be downloaded for offline reading.'
                : 'This translation needs an internet connection.',
            style: text.bodyMedium?.copyWith(
              color: context.tokens.onSurfaceMuted,
            ),
          ),
        ],
        const SizedBox(height: AppDimens.md),
        BibleTranslationList(
          catalog: bibles,
          languages: languages,
          activeId: selectedBibleId,
          embedded: true,
          enabled: (id) => !OnlineBibleService.isUnavailable(id),
          disabledLabel: OnlineBibleService.unavailableLabel,
          onSelect: (id) {
            if (!OnlineBibleService.isUnavailable(id)) onSelectBible(id);
          },
        ),
      ],
    );
  }
}
