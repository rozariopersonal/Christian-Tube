import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/dimens.dart';
import 'package:mobile/core/services/user_preference_service.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/controllers/reader_font_picker_controller.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';
import 'package:mobile/shared/ui/language_meta.dart';

import 'reader_font_card.dart';

/// Shared typography browser for the Bible, book and article appearance sheets.
class FontBrowserView extends StatefulWidget {
  final ReaderAppearance appearance;
  final VoidCallback onBack;
  final VoidCallback? onFontSelected;
  final Future<bool> Function(String, String)? ensureFont;
  final bool Function(String)? isReady;
  final List<String>? selectedLanguages;

  const FontBrowserView({
    super.key,
    required this.appearance,
    required this.onBack,
    this.onFontSelected,
    this.ensureFont,
    this.isReady,
    this.selectedLanguages,
  });

  @override
  State<FontBrowserView> createState() => _FontBrowserViewState();
}

class _FontBrowserViewState extends State<FontBrowserView> {
  UserPreferenceService? _preferences;
  late ReaderFontPickerController _controller;
  late List<String> _languages;

  List<String> get _selected =>
      widget.selectedLanguages ?? _preferences!.preferences.languages;

  @override
  void initState() {
    super.initState();
    if (widget.selectedLanguages == null) {
      _preferences = UserPreferenceService.instance
        ..addListener(_preferencesChanged);
    }
    _createController();
    unawaited(ReaderFontsService.instance.loadCatalog());
  }

  void _createController() {
    _languages = List.of(_selected);
    _controller = ReaderFontPickerController(
      appearance: widget.appearance,
      selectedLanguages: _languages,
      ensureFont: widget.ensureFont,
      isReady: widget.isReady,
      onFontSelected: () => widget.onFontSelected?.call(),
    );
  }

  void _preferencesChanged() {
    if (!mounted || listEquals(_languages, _selected)) return;
    setState(() {
      _controller.dispose();
      _createController();
    });
  }

  @override
  void didUpdateWidget(covariant FontBrowserView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.appearance != widget.appearance ||
        !listEquals(oldWidget.selectedLanguages, widget.selectedLanguages)) {
      _preferences?.removeListener(_preferencesChanged);
      _preferences = widget.selectedLanguages == null
          ? (UserPreferenceService.instance..addListener(_preferencesChanged))
          : null;
      _controller.dispose();
      _createController();
    }
  }

  @override
  void dispose() {
    _preferences?.removeListener(_preferencesChanged);
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([_controller, ReaderFontsService.instance]),
      builder: (context, _) {
        final state = _controller.state;
        final fonts = _controller.fonts;
        final languages = _controller.languages.isEmpty
            ? [state.language]
            : _controller.languages;
        return ListView.builder(
          padding: const EdgeInsets.only(bottom: AppDimens.lg),
          itemCount: fonts.length + 1,
          itemBuilder: (context, index) {
            if (index == 0) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: AppDimens.sm,
                    children: [
                      TextButton(
                        onPressed: widget.onBack,
                        child: const Text('Settings'),
                      ),
                      Text(
                        'Typography',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ],
                  ),
                  const SizedBox(height: AppDimens.sm),
                  Wrap(
                    spacing: AppDimens.sm,
                    children: [
                      for (final language in languages)
                        AppChoiceChip(
                          label: LanguageMeta.fromCode(language).shortLabel,
                          selected: state.language == language,
                          showCheckmark: false,
                          onSelected: (_) =>
                              _controller.selectLanguage(language),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppDimens.sm),
                  Wrap(
                    spacing: AppDimens.sm,
                    children: [
                      for (final entry in const {
                        'all': 'All',
                        'serif': 'Serif',
                        'sans': 'Sans',
                        'display': 'Display',
                        'handwriting': 'Script',
                      }.entries)
                        AppChoiceChip(
                          label: entry.value,
                          selected: state.category == entry.key,
                          showCheckmark: false,
                          onSelected: (_) =>
                              _controller.selectCategory(entry.key),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppDimens.md),
                ],
              );
            }
            final font = fonts[index - 1];
            final family = ScriptureThemeCatalog.resolveFontFamily(
              font.id,
              font.languageCode ?? state.language,
            );
            return Padding(
              padding: const EdgeInsets.only(bottom: AppDimens.md),
              child: ReaderFontCard(
                key: ValueKey('typography-font-${font.id}'),
                font: font,
                sample: font.sampleText ?? readerFontSample(state.language),
                family: family,
                selected: state.selectedFont == font.id,
                ready: _controller.fontReady(font, family),
                loading: state.pendingFont == font.id,
                failed: state.failedFont == font.id,
                onTap: () => unawaited(_controller.selectFont(font)),
              ),
            );
          },
        );
      },
    );
  }
}

String readerFontSample(String language) {
  switch (ScriptureThemeCatalog.normalizeLanguageCode(language)) {
    case 'tam':
      return 'கர்த்தர் என் வெளிச்சமும் என் இரட்சிப்புமானவர்';
    case 'mal':
      return 'യഹോവ എന്റെ വെളിച്ചവും എന്റെ രക്ഷയുമാകുന്നു';
    case 'tel':
      return 'యెహోవా నాకు వెలుగును రక్షణయునై యున్నాడు';
    case 'hin':
      return 'यहोवा मेरी ज्योति और मेरा उद्धार है';
    case 'kan':
      return 'ಯೆಹೋವನು ನನ್ನ ಬೆಳಕೂ ರಕ್ಷಣೆಯೂ ಆಗಿದ್ದಾನೆ';
    default:
      return 'The Lord is my light and my salvation.';
  }
}
