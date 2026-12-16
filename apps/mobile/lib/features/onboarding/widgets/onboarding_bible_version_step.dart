import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../../engines/scripture/models/bible_version_meta.dart';
import '../../engines/scripture/services/bible_download_manager.dart';

/// Step 4: Dedicated Bible Version selector with live Psalm 23:1 reading preview
/// and all translations matching the user's selected languages.
class OnboardingBibleVersionStep extends StatelessWidget {
  final List<BibleVersionMeta> bibles;
  final String selectedBibleId;
  final String languageNames;
  final ValueChanged<String> onSelectBible;
  final bool? downloadForOffline;
  final ValueChanged<bool?>? onReadingModeChanged;

  const OnboardingBibleVersionStep({
    super.key,
    required this.bibles,
    required this.selectedBibleId,
    required this.languageNames,
    required this.onSelectBible,
    this.downloadForOffline,
    this.onReadingModeChanged,
  });

  static const Map<String, String> _samplesByLanguage = {
    'en': '“The Lord is my shepherd; I have all that I need.”',
    'ta': '“கர்த்தர் என் மேய்ப்பராயிருக்கிறார்; நான் தாழ்ச்சியடையேன்.”',
    'hi': '“यहोवा मेरा चरवाहा है, मुझे कुछ घटी न होगी।”',
    'te': '“యెహోవా నా కాపరి నాకు లేమి కలుగదు.”',
    'kn': '“ಕರ್ತನು ನನ್ನ ಕುರುಬನು; ನನಗೆ ಕೊರತೆಯಾಗದು.”',
    'ml': '“യഹോവ എന്റെ ഇടയനാകുന്നു; എനിക്കു മുട്ടുണ്ടാകയില്ല.”',
    'es': '“Jehová es mi pastor; nada me faltará.”',
    'fr': '“L’Éternel est mon berger, je n’aurai point de disette.”',
    'de': '“Der HERR ist mein Hirte, mir wird nichts mangeln.”',
    'pt': '“O Senhor é o meu pastor; nada me faltará.”',
  };

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final screenClass = ScreenClass.of(context);

    if (bibles.isEmpty) {
      return const Text('No Bible translations are available for these languages yet. You can choose another translation in the Bible reader.');
    }
    final activeBible = bibles.firstWhere(
      (b) => b.id == selectedBibleId,
      orElse: () => bibles.first,
    );
    final sampleText =
        _samplesByLanguage[activeBible.languageCode.toLowerCase()] ??
            _samplesByLanguage['en']!;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Choose Primary Bible',
                    style: textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: tokens.onSurface,
                    ),
                  ),
                  Text(
                    'All ${bibles.length} translations available for $languageNames.',
                    style: textTheme.bodyMedium?.copyWith(
                      fontSize: 13,
                      color: tokens.onSurfaceMuted,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: AppDimens.sm),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppDimens.md,
                vertical: AppDimens.xs + 2,
              ),
              decoration: BoxDecoration(
                color: context.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(AppDimens.radiusPill),
              ),
              child: Text(
                activeBible.id,
                style: textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: context.primary,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: AppDimens.md),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(AppDimens.lg),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [
                context.primary.withValues(alpha: 0.12),
                tokens.surface,
              ],
            ),
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: context.primary.withValues(alpha: 0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Flexible(
                    child: Text(
                      'Psalm 23:1 · ${activeBible.id}',
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.labelMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: context.primary,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppDimens.sm),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppDimens.sm,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: tokens.surface,
                      borderRadius: BorderRadius.circular(AppDimens.radiusPill),
                    ),
                    child: Text(
                      'Reading Preview',
                      style: textTheme.bodySmall?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppDimens.sm),
              Text(
                sampleText,
                style: textTheme.bodyMedium?.copyWith(
                  fontStyle: FontStyle.italic,
                  color: tokens.onSurface,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppDimens.md),
        if (BibleDownloadManager.canDownload(activeBible) && selectedBibleId.isNotEmpty)
          Wrap(
            spacing: AppDimens.sm,
            runSpacing: AppDimens.xs,
            children: [
              ChoiceChip(
                label: const Text('Download at end of setup'),
                selected: downloadForOffline == true,
                onSelected: (_) => onReadingModeChanged?.call(true),
              ),
              ChoiceChip(
                label: const Text('Read online'),
                selected: downloadForOffline == false,
                onSelected: (_) => onReadingModeChanged?.call(false),
              ),
              ChoiceChip(
                label: const Text('Download when first opened'),
                selected: downloadForOffline == null,
                onSelected: (_) => onReadingModeChanged?.call(null),
              ),
            ],
          ),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: screenClass == ScreenClass.compact ? 1 : 2,
            mainAxisSpacing: AppDimens.sm,
            crossAxisSpacing: AppDimens.sm,
            mainAxisExtent: 76,
          ),
          itemCount: bibles.length,
          itemBuilder: (context, index) {
            final bible = bibles[index];
            final isSelected = bible.id == activeBible.id;
            return InkWell(
              borderRadius: BorderRadius.circular(AppDimens.radiusLg),
              onTap: () => onSelectBible(bible.id),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppDimens.md,
                  vertical: AppDimens.sm,
                ),
                decoration: BoxDecoration(
                  color: isSelected
                      ? context.primary.withValues(alpha: 0.08)
                      : tokens.surface,
                  borderRadius: BorderRadius.circular(AppDimens.radiusLg),
                  border: Border.all(
                    color: isSelected ? context.primary : tokens.surfaceBorder,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: isSelected
                            ? context.primary
                            : tokens.surfaceVariant,
                        borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        bible.id,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.labelSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: isSelected
                              ? colorScheme.onPrimary
                              : context.primary,
                        ),
                      ),
                    ),
                    const SizedBox(width: AppDimens.md),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            bible.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: tokens.onSurface,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            BibleDownloadManager.canDownload(bible)
                                ? 'Online or offline • ${bible.sizeDisplay}'
                                : 'Online only',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.bodySmall?.copyWith(
                              color: tokens.onSurfaceMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: AppDimens.sm),
                    Container(
                      width: 20,
                      height: 20,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          width: 2,
                          color: isSelected
                              ? context.primary
                              : tokens.surfaceBorder,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: isSelected
                          ? Container(
                              width: 10,
                              height: 10,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: context.primary,
                              ),
                            )
                          : null,
                    ),
                  ],
                ),
              ),
            );
          },
        ),
      ],
    );
  }
}
