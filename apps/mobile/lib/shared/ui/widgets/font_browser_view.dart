import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile/core/layout/adaptivity.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';

import '../app_choice_chip.dart';

/// Reader font picker. Only a deliberate tap resolves or downloads a font.
class FontBrowserView extends StatefulWidget {
  final ReaderAppearance appearance;
  final VoidCallback onBack;
  final VoidCallback? onFontSelected;
  final Future<bool> Function(String fontId, String languageCode)? ensureFont;

  const FontBrowserView({
    super.key,
    required this.appearance,
    required this.onBack,
    this.onFontSelected,
    this.ensureFont,
  });

  @override
  State<FontBrowserView> createState() => _FontBrowserViewState();
}

class _FontBrowserViewState extends State<FontBrowserView> {
  String _selectedCategory =
      'all'; // 'all', 'serif', 'sans', 'display', 'handwriting', 'mono'
  late String _selectedLanguage;

  String? _pendingFont;
  String? _failedFont;
  int _selectionRequest = 0;

  @override
  void initState() {
    super.initState();
    _selectedLanguage = widget.appearance.languageCode;
    // Catalog metadata does not resolve or download any font files.
    unawaited(
      ReaderFontsService.instance.loadCatalog().then((_) {
        if (mounted) setState(() {});
      }),
    );
  }

  void _cancelSelection() {
    setState(() {
      _selectionRequest++;
      _pendingFont = null;
    });
  }

  Future<void> _selectFont(ScriptureFontOption font, String language) async {
    if (_pendingFont == font.id) return;
    final request = ++_selectionRequest;
    final service = ReaderFontsService.instance;
    final family = ScriptureThemeCatalog.resolveFontFamily(font.id, language);
    if (family == null || service.isReady(family)) {
      setState(() {
        _pendingFont = null;
        _failedFont = null;
        widget.appearance.fontFamily = font.id;
      });
      widget.onFontSelected?.call();
      return;
    }

    setState(() {
      _pendingFont = font.id;
      _failedFont = null;
    });
    var ready = false;
    try {
      ready = await (widget.ensureFont ?? service.ensureResolved)(
        font.id,
        language,
      );
    } catch (_) {
      // An unsuccessful load can be retried without changing the reader.
    }
    if (!mounted || request != _selectionRequest) return;
    setState(() {
      _pendingFont = null;
      if (ready) {
        widget.appearance.fontFamily = font.id;
      } else {
        _failedFont = font.id;
      }
    });
    if (ready) widget.onFontSelected?.call();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final textCol = widget.appearance.textColor(tokens);
    final borderCol = widget.appearance.surfaceBorder(tokens);
    final screen = ScreenClass.of(context);

    final catalog = ReaderFontsService.instance.catalog;
    final fonts = ScriptureThemeCatalog.getFontsForLanguage(_selectedLanguage);
    final filteredFonts = _filterFonts(fonts);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Header with Back navigation and Title
        Row(
          children: [
            InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: widget.onBack,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.chevron_left_rounded, size: 24, color: textCol),
                    const SizedBox(width: 2),
                    Text(
                      'Settings',
                      style: TextStyle(
                        color: textCol,
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'Typography',
                style: TextStyle(
                  color: textCol,
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: tokens.surfaceVariant,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: borderCol),
              ),
              child: Text(
                widget.appearance.languageCode.toUpperCase(),
                style: TextStyle(
                  color: tokens.accent,
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            if (!screen.isCompact) ...[
              const SizedBox(width: 8),
              IconButton(
                icon: Icon(
                  Icons.close,
                  size: 20,
                  color: widget.appearance.mutedTextColor(tokens),
                ),
                onPressed: () => Navigator.of(context).pop(),
              ),
            ],
          ],
        ),

        const SizedBox(height: 12),

        // Language Filter Chips (when remote catalog is loaded)
        if (catalog != null && catalog.languages.isNotEmpty) ...[
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _buildLanguageChip('All', 'all'),
                for (final lang in catalog.languages) ...[
                  const SizedBox(width: 6),
                  _buildLanguageChip(
                    lang.code == 'en' ? 'EN' : lang.nativeLabel,
                    lang.code,
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],

        // Category Filter Chips
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _buildFilterChip('All', 'all'),
              const SizedBox(width: 8),
              _buildFilterChip('Serif', 'serif'),
              const SizedBox(width: 8),
              _buildFilterChip('Sans', 'sans'),
              const SizedBox(width: 8),
              _buildFilterChip('Display', 'display'),
              const SizedBox(width: 8),
              _buildFilterChip('Script', 'handwriting'),
            ],
          ),
        ),

        const SizedBox(height: 12),

        Expanded(
          child: ListenableBuilder(
            listenable: widget.appearance,
            builder: (context, _) => ListView.builder(
              itemCount: filteredFonts.length,
              padding: const EdgeInsets.only(top: 4, bottom: 20),
              itemBuilder: (context, index) {
                final font = filteredFonts[index];
                final isSelected = font.id == widget.appearance.fontFamily;
                final isPending = font.id == _pendingFont;
                final failed = font.id == _failedFont;
                return ListTile(
                  key: ValueKey('typography-font-${font.id}'),
                  title: Text(font.name),
                  subtitle: Text(
                    failed
                        ? 'Could not load. Tap to retry.'
                        : isPending
                        ? 'Loading font…'
                        : font.subtitle,
                  ),
                  selected: isSelected,
                  onTap: isPending
                      ? null
                      : () => _selectFont(
                          font,
                          font.languageCode ?? _selectedLanguage,
                        ),
                  trailing: isPending
                      ? Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const SizedBox.square(
                              dimension: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                semanticsLabel: 'Loading font',
                              ),
                            ),
                            TextButton(
                              onPressed: _cancelSelection,
                              child: const Text('Cancel'),
                            ),
                          ],
                        )
                      : null,
                );
              },
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildLanguageChip(String label, String langCode) {
    final normSelected =
        ReaderFontsService.instance.catalog?.normalizeLanguage(
          _selectedLanguage,
        ) ??
        _selectedLanguage;
    final isSelected = normSelected == langCode;
    return AppChoiceChip(
      label: label,
      selected: isSelected,
      onSelected: (_) => setState(() => _selectedLanguage = langCode),
    );
  }

  Widget _buildFilterChip(String label, String categoryId) {
    final isSelected = _selectedCategory == categoryId;
    return AppChoiceChip(
      label: label,
      selected: isSelected,
      onSelected: (_) => setState(() => _selectedCategory = categoryId),
    );
  }

  List<ScriptureFontOption> _filterFonts(List<ScriptureFontOption> allFonts) {
    if (_selectedCategory == 'all') return allFonts;
    return allFonts.where((f) {
      if (f.category != null && f.category!.isNotEmpty) {
        return f.category == _selectedCategory;
      }
      final sub = f.subtitle.toLowerCase();
      switch (_selectedCategory) {
        case 'serif':
          return sub.contains('serif') ||
              sub.contains('literature') ||
              sub.contains('editorial');
        case 'sans':
          return sub.contains('sans') ||
              sub.contains('clean') ||
              sub.contains('contemporary') ||
              sub.contains('modern');
        case 'display':
          return sub.contains('display') ||
              sub.contains('roman') ||
              sub.contains('monumental') ||
              sub.contains('rounded');
        case 'handwriting':
          return sub.contains('script') ||
              sub.contains('handwritten') ||
              sub.contains('calligraphy') ||
              sub.contains('devotional');
        default:
          return true;
      }
    }).toList();
  }
}
