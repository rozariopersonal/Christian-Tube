import 'package:flutter/material.dart';

import '../../../core/dimens.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/ui/app_choice_chip.dart';
import '../../../shared/ui/channel_selection_indicator.dart';
import '../../../shared/ui/language_meta.dart';
import '../../../shared/ui/widgets/font_size_stepper_slider.dart';
import '../../../shared/ui/widgets/line_spacing_selector.dart';
import '../../../shared/ui/widgets/letter_spacing_selector.dart';
import '../../../shared/ui/widgets/rounded_action_button.dart';
import '../../engines/scripture/models/scripture_theme_state.dart';

class OnboardingReaderFontsStep extends StatelessWidget {
  const OnboardingReaderFontsStep({
    super.key,
    required this.selectedLanguages,
    required this.selectedFontsByLanguage,
    required this.appearance,
    required this.fontPage,
    required this.fontLoadStatus,
    required this.onSelectFont,
    required this.onFontSizeChanged,
    required this.onLineHeightChanged,
    required this.onLetterSpacingChanged,
    required this.onRetry,
  });
  final Set<String> selectedLanguages;
  final Map<String, String> selectedFontsByLanguage;
  final ReaderAppearance appearance;
  final int fontPage;
  final String fontLoadStatus;
  final void Function(String, String) onSelectFont;
  final ValueChanged<double> onFontSizeChanged;
  final ValueChanged<double> onLineHeightChanged;
  final ValueChanged<double> onLetterSpacingChanged;
  final VoidCallback onRetry;

  static const Map<String, String> _specimens = {
    'en': 'For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.',
    'ta': 'தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்தியஜீவனை அடையும்படிக்கு, அவரைத் தந்தருளினார்.',
    'hi': 'क्योंकि परमेश्वर ने जगत से ऐसा प्रेम रखा कि उसने अपना एकलौता पुत्र दे दिया, ताकि जो कोई उस पर विश्वास करे, वह नाश न हो, परन्तु अनन्त जीवन पाए।',
    'te': 'దేవుడు లోకమును ఎంతో ప్రేమించెను. కాగా ఆయన తన అద్వితీయకుమారునిగా పుట్టిన వానియందు విశ్వాసముంచు ప్రతివాడును నశింపక నిత్యజీవము పొందునట్లు ఆయనను అనుగ్రహించెను.',
    'kn': 'ದೇವರು ಲೋಕವನ್ನು ಎಷ್ಟೋ ಪ್ರೀತಿಸಿ ತನ್ನ ಒಬ್ಬನೇ ಮಗನನ್ನು ಕೊಟ್ಟನು; ಆತನನ್ನು ನಂಬುವ ಒಬ್ಬನಾದರೂ ನಾಶವಾಗದೆ ನಿತ್ಯಜೀವವನ್ನು ಪಡೆಯಬೇಕೆಂದು ಆತನನ್ನು ಕೊಟ್ಟನು.',
    'ml': 'തന്റെ ഏകജാതനായ പുത്രനിൽ വിശ്വസിക്കുന്ന ഏവനും നശിച്ചുപോകാതെ നിത്യജീവൻ പ്രാപിക്കേണ്ടതിന്നു ദൈവം അവനെ നല്കുവാൻ തക്കവണ്ണം ലോകത്തെ സ്നേഹിച്ചു.',
    'es': 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.',
    'fr': 'Car Dieu a tant aimé le monde qu’il a donné son Fils unique, afin que quiconque croit en lui ne périsse point, mais qu’il ait la vie éternelle.',
    'de': 'Also hat Gott die Welt geliebt, dass er seinen eingeborenen Sohn gab, auf dass alle, die an ihn glauben, nicht verloren werden, sondern das ewige Leben haben.',
    'pt': 'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigénito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.',
  };

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final tokens = context.tokens;
    if (fontPage < 0) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Reader Text', style: text.titleMedium),
          Text(
            'Applies to Bible, Books, Articles & Songs',
            style: text.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
          ),
          const SizedBox(height: AppDimens.md),
          FontSizeStepperSlider(
            appearance: appearance,
            onChanged: () => onFontSizeChanged(appearance.fontSize),
          ),
          const SizedBox(height: AppDimens.md),
          LineSpacingSelector(
            appearance: appearance,
            onChanged: () => onLineHeightChanged(appearance.lineHeight),
          ),
          const SizedBox(height: AppDimens.md),
          LetterSpacingSelector(
            appearance: appearance,
            onChanged: onLetterSpacingChanged,
          ),
          const SizedBox(height: AppDimens.md),
          Text(
            _specimens[LanguageMeta.canonicalCode(selectedLanguages.first)] ??
                _specimens['en']!,
            style: text.bodyMedium?.copyWith(
              fontSize: appearance.fontSize,
              height: appearance.lineHeight,
              letterSpacing: appearance.letterSpacing,
            ),
          ),
        ],
      );
    }
    final code = LanguageMeta.canonicalCode(
      selectedLanguages.elementAt(fontPage),
    );
    final label = LanguageMeta.supportedLanguages[code]?.englishName ?? code;
    final fonts = ScriptureThemeCatalog.getFontsForLanguage(code);
    final id = selectedFontsByLanguage[code];
    final font = fonts.where((f) => f.id == id).firstOrNull ?? fonts.first;
    final index = fonts.indexOf(font);
    final specimen = _specimens[code] ?? _specimens['en']!;
    final family = ScriptureThemeCatalog.resolveFontFamily(font.id, code);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Font ${fontPage + 1} of ${selectedLanguages.length}',
          style: text.labelMedium?.copyWith(color: context.primary),
        ),
        Row(
          children: [
            Expanded(
              child: Text(
                '$label Fonts (${fonts.length})',
                style: text.titleMedium?.copyWith(fontWeight: FontWeight.bold),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppDimens.sm,
                vertical: AppDimens.xs,
              ),
              decoration: BoxDecoration(
                color: context.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(AppDimens.radiusPill),
              ),
              child: Text(
                font.name,
                style: text.labelMedium?.copyWith(color: context.primary),
              ),
            ),
          ],
        ),
        Text(
          'Choose a font for $label.',
          style: text.bodyMedium?.copyWith(color: tokens.onSurfaceMuted),
        ),
        const SizedBox(height: AppDimens.sm),
        Text(
          'Font family',
          style: text.labelLarge?.copyWith(color: tokens.onSurfaceMuted),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: MenuAnchor(
            menuChildren: [
              for (final option in fonts)
                MenuItemButton(
                  onPressed: () => onSelectFont(code, option.id),
                  child: SizedBox(
                    width: (MediaQuery.sizeOf(context).width - 96).clamp(
                      120.0,
                      300.0,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(option.name, style: text.titleMedium),
                              Text(
                                option.subtitle,
                                style: text.bodyMedium?.copyWith(
                                  color: tokens.onSurfaceMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        ChannelSelectionIndicator(
                          selected: option.id == font.id,
                        ),
                      ],
                    ),
                  ),
                ),
            ],
            builder: (context, controller, _) => AppChoiceChip(
              label: font.name,
              selected: true,
              showCheckmark: false,
              selectionColor: context.primary,
              avatar: const Icon(Icons.expand_more, size: 16),
              onSelected: (_) =>
                  controller.isOpen ? controller.close() : controller.open(),
            ),
          ),
        ),
        const SizedBox(height: AppDimens.xs),
        Row(
          children: [
            Flexible(
              child: RoundedActionButton(
                variant: RoundedActionVariant.text,
                onPressed: index > 0
                    ? () => onSelectFont(code, fonts[index - 1].id)
                    : null,
                child: const Text('Previous font'),
              ),
            ),
            Expanded(
              child: Text(
                '${index + 1} / ${fonts.length}',
                textAlign: TextAlign.center,
                style: text.bodySmall?.copyWith(color: tokens.onSurfaceMuted),
              ),
            ),
            Flexible(
              child: RoundedActionButton(
                variant: RoundedActionVariant.text,
                onPressed: index < fonts.length - 1
                    ? () => onSelectFont(code, fonts[index + 1].id)
                    : null,
                child: const Text('Next font'),
              ),
            ),
          ],
        ),
        const SizedBox(height: AppDimens.sm),
        Container(
          padding: const EdgeInsets.all(AppDimens.md),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [context.primary.withValues(alpha: 0.10), tokens.surface],
            ),
            borderRadius: BorderRadius.circular(AppDimens.radiusLg),
            border: Border.all(color: context.primary.withValues(alpha: 0.30)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Preview · ${font.name}',
                style: text.labelMedium?.copyWith(color: context.primary),
              ),
              const SizedBox(height: AppDimens.xs),
              Stack(
                alignment: Alignment.center,
                children: [
                  Opacity(
                    opacity: fontLoadStatus == 'ready' ? 1 : 0.2,
                    child: Text(
                      specimen,
                      style: TextStyle(
                        fontFamily: fontLoadStatus == 'ready' ? family : null,
                        fontSize: appearance.fontSize,
                        height: appearance.lineHeight,
                        letterSpacing: appearance.letterSpacing,
                        color: tokens.onSurface,
                      ),
                    ),
                  ),
                  if (fontLoadStatus == 'failed')
                    RoundedActionButton(
                      variant: RoundedActionVariant.text,
                      onPressed: onRetry,
                      child: const Text('Retry download'),
                    )
                  else if (fontLoadStatus != 'ready')
                    const CircularProgressIndicator(),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
