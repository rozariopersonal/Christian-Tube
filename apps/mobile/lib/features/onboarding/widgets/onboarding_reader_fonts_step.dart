import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/layout/adaptivity.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/reader_fonts_service.dart';
import '../../../shared/ui/language_meta.dart';
import '../../engines/scripture/models/scripture_theme_state.dart';

/// Step 5: Per-language reader fonts for Bible, Books, Articles, and Songs.
/// Lists all selected languages in stacked sections (no hidden tabs).
class OnboardingReaderFontsStep extends StatelessWidget {
  final Set<String> selectedLanguages;
  final Map<String, String> selectedFontsByLanguage;
  final double fontSize;
  final String languageNames;
  final void Function(String languageCode, String fontId) onSelectFont;
  final ValueChanged<double> onFontSizeChanged;

  const OnboardingReaderFontsStep({
    super.key,
    required this.selectedLanguages,
    required this.selectedFontsByLanguage,
    required this.fontSize,
    required this.languageNames,
    required this.onSelectFont,
    required this.onFontSizeChanged,
  });

  static const Map<String, String> _specimens = {
    'en':
        'For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.',
    'ta':
        'தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்தியஜீவனை அடையும்படிக்கு, அவரைத் தந்தருளினார்.',
    'hi':
        'क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा कि उसने अपना एकलौता पुत्र दे दिया, ताकि जो कोई उस पर विश्वास करे, वह नाश न हो, परन्तु अनन्त जीवन पाए।',
    'te':
        'దేవుడు లోకమును ఎంతో ప్రేమించెను. కాగా ఆయన తన అద్వితీయకుమారునిగా పుట్టిన వానియందు విశ్వాసముంచు ప్రతివాడును నశింపక నిత్యజీవము పొందునట్లు ఆయనను అనుగ్రహించెను.',
    'kn':
        'ದೇವರು ಲೋಕವನ್ನು ಎಷ್ಟೋ ಪ್ರೀತಿಸಿ ತನ್ನ ಒಬ್ಬನೇ ಮಗನನ್ನು ಕೊಟ್ಟನು; ಆತನನ್ನು ನಂಬುವ ಒಬ್ಬನಾದರೂ ನಾಶವಾಗದೆ ನಿತ್ಯಜೀವವನ್ನು ಪಡೆಯಬೇಕೆಂದು ಆತನನ್ನು ಕೊಟ್ಟನು.',
    'ml':
        'തന്റെ ഏകജാതനായ പുത്രനിൽ വിശ്വസിക്കുന്ന ഏവനും നശിച്ചുപോകാതെ നിത്യജീവൻ പ്രാപിക്കേണ്ടതിന്നു ദൈവം അവനെ നല്കുവാൻ തക്കവണ്ണം ലോകത്തെ സ്നേഹിച്ചു.',
    'es':
        'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.',
    'fr':
        'Car Dieu a tant aimé le monde qu’il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu’il ait la vie éternelle.',
    'de':
        'Also hat Gott die Welt geliebt, dass er seinen eingeborenen Sohn gab, auf dass alle, die an ihn glauben, nicht verloren werden, sondern das ewige Leben haben.',
    'pt':
        'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigénito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.',
  };

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final screenClass = ScreenClass.of(context);

    return AnimatedBuilder(
      animation: ReaderFontsService.instance,
      builder: (context, _) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Reader Fonts',
              style: textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: tokens.onSurface,
              ),
            ),
            Text(
              'All fonts for $languageNames — choose one per language.',
              style: textTheme.bodyMedium?.copyWith(
                fontSize: 13,
                color: tokens.onSurfaceMuted,
              ),
            ),
            const SizedBox(height: AppDimens.md),
            Container(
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
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Global Reader Text Size',
                          style: textTheme.labelLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: tokens.onSurface,
                          ),
                        ),
                        Text(
                          'Applies to Bible, Books, Articles & Songs',
                          style: textTheme.bodySmall?.copyWith(
                            color: tokens.onSurfaceMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppDimens.sm),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(32, 32),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      padding: EdgeInsets.zero,
                      backgroundColor: tokens.surfaceVariant,
                      foregroundColor: tokens.onSurface,
                      side: BorderSide(color: tokens.surfaceBorder),
                    ),
                    onPressed: fontSize > 14.0
                        ? () => onFontSizeChanged(fontSize - 1.0)
                        : null,
                    child: const Text('A-'),
                  ),
                  SizedBox(
                    width: 42,
                    child: Text(
                      '${fontSize.round()}sp',
                      textAlign: TextAlign.center,
                      style: textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: tokens.onSurface,
                      ),
                    ),
                  ),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(32, 32),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      padding: EdgeInsets.zero,
                      backgroundColor: tokens.surfaceVariant,
                      foregroundColor: tokens.onSurface,
                      side: BorderSide(color: tokens.surfaceBorder),
                    ),
                    onPressed: fontSize < 26.0
                        ? () => onFontSizeChanged(fontSize + 1.0)
                        : null,
                    child: const Text('A+'),
                  ),
                ],
              ),
            ),
            for (final rawLang in selectedLanguages) ...[
              const SizedBox(height: AppDimens.lg),
              _LanguageFontSection(
                languageCode: LanguageMeta.canonicalCode(rawLang),
                selectedFontId: selectedFontsByLanguage[
                        LanguageMeta.canonicalCode(rawLang)] ??
                    ScriptureThemeCatalog.getDefaultFontForLanguage(rawLang),
                fontSize: fontSize,
                isCompact: screenClass == ScreenClass.compact,
                specimen: _specimens[LanguageMeta.canonicalCode(rawLang)] ??
                    _specimens['en']!,
                onSelectFont: (fontId) =>
                    onSelectFont(LanguageMeta.canonicalCode(rawLang), fontId),
              ),
            ],
          ],
        );
      },
    );
  }
}

class _LanguageFontSection extends StatelessWidget {
  final String languageCode;
  final String selectedFontId;
  final double fontSize;
  final bool isCompact;
  final String specimen;
  final ValueChanged<String> onSelectFont;

  const _LanguageFontSection({
    required this.languageCode,
    required this.selectedFontId,
    required this.fontSize,
    required this.isCompact,
    required this.specimen,
    required this.onSelectFont,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textTheme = Theme.of(context).textTheme;
    final langLabel =
        LanguageMeta.supportedLanguages[languageCode]?.englishName ??
            languageCode;
    final fonts = ScriptureThemeCatalog.getFontsForLanguage(languageCode);
    final normalizedSelectedId =
        ReaderFontsService.instance.catalog?.findByIdOrLegacy(selectedFontId)?.id ??
            selectedFontId;
    final activeFont = fonts.firstWhere(
      (f) => f.id == normalizedSelectedId || f.id == selectedFontId,
      orElse: () => fonts.first,
    );
    final resolvedFamily = ScriptureThemeCatalog.resolveFontFamily(
      activeFont.id,
      languageCode,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                '$langLabel Fonts (${fonts.length})',
                style: textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppDimens.md,
                vertical: 2,
              ),
              decoration: BoxDecoration(
                color: context.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(AppDimens.radiusPill),
              ),
              child: Text(
                activeFont.name,
                style: textTheme.labelSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: context.primary,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: AppDimens.sm),
        Container(
          padding: const EdgeInsets.all(AppDimens.md),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [
                context.primary.withValues(alpha: 0.10),
                tokens.surface,
              ],
            ),
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: context.primary.withValues(alpha: 0.30)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Preview · ${activeFont.name}',
                style: textTheme.labelSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: context.primary,
                ),
              ),
              const SizedBox(height: AppDimens.xs),
              Text(
                specimen,
                style: TextStyle(
                  fontFamily: resolvedFamily,
                  fontSize: fontSize,
                  height: 1.55,
                  color: tokens.onSurface,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppDimens.sm),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: isCompact ? 1 : 2,
            mainAxisSpacing: AppDimens.sm,
            crossAxisSpacing: AppDimens.sm,
            mainAxisExtent: 64,
          ),
          itemCount: fonts.length,
          itemBuilder: (context, index) {
            final font = fonts[index];
            final isSelected = font.id == activeFont.id;
            final cardFamily = ScriptureThemeCatalog.resolveFontFamily(
              font.id,
              languageCode,
            );
            return InkWell(
              borderRadius: BorderRadius.circular(AppDimens.radiusMd),
              onTap: () => onSelectFont(font.id),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppDimens.md,
                  vertical: AppDimens.sm,
                ),
                decoration: BoxDecoration(
                  color: isSelected
                      ? context.primary.withValues(alpha: 0.08)
                      : tokens.surface,
                  borderRadius: BorderRadius.circular(AppDimens.radiusMd),
                  border: Border.all(
                    color: isSelected ? context.primary : tokens.surfaceBorder,
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            font.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.titleSmall?.copyWith(
                              fontFamily: cardFamily,
                              fontWeight: FontWeight.w700,
                              color: tokens.onSurface,
                            ),
                          ),
                          if (font.subtitle.isNotEmpty)
                            Text(
                              font.subtitle,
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
