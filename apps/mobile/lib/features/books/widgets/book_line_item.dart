import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/theme/app_motion.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/books/models/book_highlight.dart';
import 'package:mobile/features/books/models/book_line.dart';
import 'package:mobile/features/books/models/selected_book_sentence.dart';
import 'package:mobile/features/books/services/book_paragraph_grouper.dart';
import 'package:mobile/features/books/services/book_highlight_ranges.dart';
import 'package:mobile/features/books/services/scripture_ref_parser.dart';
import 'package:mobile/features/books/widgets/formatted_paragraph.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/services/reader_fonts_service.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';

import 'scanned_page_image.dart';

/// Renders a single source [BookLine] as one scroll item in the continuous
/// reader.
///
/// The line is classified via [BookParagraphGrouper.blockFromLine] and styled
/// per structural type, mirroring the paginated reader's look without
/// multi-line block grouping or per-item [GlobalKey]s. Spacing between
/// consecutive paragraph lines is driven by [paragraphBreakAfter] so logical
/// paragraph gaps survive the line-per-item model.
class BookLineItem extends StatefulWidget {
  const BookLineItem({
    super.key,
    required this.line,
    required this.textColor,
    required this.tokens,
    required this.appearance,
    required this.highlightCache,
    required this.makeRecognizer,
    this.makeHighlightRecognizer,
    this.makeSentenceRecognizer,
    this.selectedSentence,
    this.selectedSentences = const [],
    this.onSentenceTap,
    this.hasNote = false,
    this.paragraphBreakAfter = false,
  });

  final BookLine line;
  final Color textColor;
  final AppTokens tokens;
  final ReaderAppearance appearance;
  final List<BookHighlight> highlightCache;
  final TapGestureRecognizer Function(
    ParsedScriptureRef? parsed,
    String refText,
  ) makeRecognizer;
  final TapGestureRecognizer Function(BookHighlight highlight)?
      makeHighlightRecognizer;
  final TapGestureRecognizer Function(TextRange range)? makeSentenceRecognizer;
  final TextRange? selectedSentence;
  final List<TextRange> selectedSentences;
  final void Function(SelectedBookSentence sentence)? onSentenceTap;
  final bool hasNote;
  final bool paragraphBreakAfter;

  @override
  State<BookLineItem> createState() => _BookLineItemState();
}

class _BookLineItemState extends State<BookLineItem> {
  final List<TapGestureRecognizer> _sentenceRecognizers = [];

  void _disposeRecognizers() {
    for (final r in _sentenceRecognizers) {
      r.dispose();
    }
    _sentenceRecognizers.clear();
  }

  @override
  void dispose() {
    _disposeRecognizers();
    super.dispose();
  }

  List<TextRange> get _allSelectedRanges => [
        if (widget.selectedSentence != null) widget.selectedSentence!,
        ...widget.selectedSentences,
      ];

  TapGestureRecognizer _sentenceRecognizer(TextRange range) {
    final external = widget.makeSentenceRecognizer;
    if (external != null) return external(range);
    final sentence = SelectedBookSentence.fromLine(widget.line, range);
    final r = TapGestureRecognizer()
      ..onTap = () => widget.onSentenceTap?.call(sentence);
    _sentenceRecognizers.add(r);
    return r;
  }

  List<InlineSpan> _format(String text, {TextStyle? textStyle}) {
    final hasTap =
        widget.onSentenceTap != null || widget.makeSentenceRecognizer != null;
    final selectedRanges = _allSelectedRanges;
    return FormattedParagraphBuilder.build(
      text,
      widget.textColor,
      widget.tokens,
      widget.appearance,
      widget.highlightCache,
      makeRecognizer: widget.makeRecognizer,
      makeHighlightRecognizer: widget.makeHighlightRecognizer,
      makeSentenceRecognizer: hasTap ? _sentenceRecognizer : null,
      selectedSentence: widget.selectedSentence,
      isSentenceSelected: selectedRanges.isEmpty
          ? null
          : (range) => selectedRanges.contains(range),
      selectionUnderlineColor: widget.tokens.accent,
      sourceLines: [widget.line],
      textStyle: textStyle,
    );
  }

  @override
  Widget build(BuildContext context) {
    _disposeRecognizers();
    final line = widget.line;
    final tokens = widget.tokens;
    final appearance = widget.appearance;
    final textColor = widget.textColor;
    final highlightCache = widget.highlightCache;
    final selectedRanges = _allSelectedRanges;

    final body = ListenableBuilder(
      listenable: Listenable.merge([appearance, ReaderFontsService.instance]),
      builder: (context, _) => AnimatedDefaultTextStyle(
        duration: AppMotion.resolve(context, AppMotion.normal),
        curve: AppMotion.standard,
        style: TextStyle(
          color: textColor,
          fontFamily: ScriptureThemeCatalog.resolveFontFamily(
            appearance.fontFamily,
            appearance.languageCode,
          ),
          fontSize: appearance.fontSize,
          height: appearance.lineHeight,
          letterSpacing: appearance.letterSpacing,
          fontWeight: appearance.fontWeight,
          fontStyle: appearance.fontStyle,
        ),
        child: TextRangeHighlightLayer(
          ranges: [
            for (final item in BookHighlightRanges.project(
                line.text.trim(),
                [
                  line,
                ],
                highlightCache))
              TextRangePaint(
                TextRange(start: item.start, end: item.end),
                ReaderAppearance.highlightColorByIndex(item.highlight.color)
                    .withValues(alpha: 0.38),
              ),
            for (final range in selectedRanges)
              TextRangePaint(
                range,
                tokens.accent.withValues(alpha: 0.13),
              ),
          ],
          child: _buildContent(),
        ),
      ),
    );
    if (!widget.hasNote) return body;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: body),
        Padding(
          padding: const EdgeInsets.only(left: 4, top: 4),
          child: Icon(
            Icons.edit_note_rounded,
            size: 16,
            color: tokens.accentText,
          ),
        ),
      ],
    );
  }

  Widget _buildContent() {
    final line = widget.line;
    final tokens = widget.tokens;
    final appearance = widget.appearance;
    final textColor = widget.textColor;
    final block = BookParagraphGrouper.blockFromLine(line);
    final fontFamily = ScriptureThemeCatalog.resolveFontFamily(
      appearance.fontFamily,
      appearance.languageCode,
    );

    switch (block.type) {
      case 'chapter_header':
        final badge = block.badge ?? '';
        final title = block.title ?? block.text;
        return Container(
          width: double.infinity,
          margin: const EdgeInsets.only(top: 24, bottom: 20),
          padding: const EdgeInsets.only(bottom: 16),
          decoration: BoxDecoration(
            border: Border(
              bottom: BorderSide(
                color: tokens.accent.withValues(alpha: 0.35),
                width: 1.5,
              ),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (badge.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: tokens.accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(6),
                    border: Border.all(
                      color: tokens.accent.withValues(alpha: 0.35),
                      width: 1,
                    ),
                  ),
                  child: Text(
                    badge.toUpperCase(),
                    style: TextStyle(
                      color: tokens.accentText,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.5,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
              ],
              Text(
                title,
                style: TextStyle(
                  color: textColor,
                  fontSize: (appearance.fontSize + 6).clamp(18.0, 32.0),
                  fontWeight: FontWeight.bold,
                  height: 1.25,
                  fontFamily: fontFamily,
                ),
              ),
              const SizedBox(height: 12),
              Container(
                height: 2.5,
                width: 48,
                decoration: BoxDecoration(
                  color: tokens.accent,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ],
          ),
        );

      case 'h2':
        return Padding(
          padding: const EdgeInsets.only(top: 24, bottom: 10),
          child: Text.rich(
            TextSpan(
              children: _format(
                block.text,
                    textStyle: TextStyle(
                      color: tokens.accent,
                      fontSize: (appearance.fontSize + 3.0).clamp(16.0, 26.0),
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.2,
                      fontFamily: fontFamily,
                ),
              ),
            ),
          ),
        );

      case 'h3':
        return Padding(
          padding: const EdgeInsets.only(top: 18, bottom: 8),
          child: Text.rich(
            TextSpan(
              children: _format(
                block.text,
                    textStyle: TextStyle(
                      color: tokens.accent,
                      fontSize: (appearance.fontSize + 1.5).clamp(14.0, 22.0),
                      fontWeight: FontWeight.w600,
                      letterSpacing: 0.15,
                      fontFamily: fontFamily,
                ),
              ),
            ),
          ),
        );

      case 'blockquote':
        return Container(
          margin: const EdgeInsets.symmetric(vertical: 14),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          decoration: BoxDecoration(
            color: appearance.surfaceVariant(tokens).withValues(alpha: 0.7),
            borderRadius: const BorderRadiusDirectional.only(
              topEnd: Radius.circular(8),
              bottomEnd: Radius.circular(8),
            ),
            border: BorderDirectional(
              start: BorderSide(color: tokens.accent, width: 3.5),
            ),
          ),
          child: Text.rich(
            TextSpan(children: _format(block.text)),
            style: TextStyle(
              fontStyle: FontStyle.italic,
              fontSize: appearance.fontSize,
              height: appearance.lineHeight,
              letterSpacing: appearance.letterSpacing,
              fontFamily: fontFamily,
            ),
          ),
        );

      case 'img':
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: ScannedPageImage(
            imageUrl: GitHubDataService.bookPageImageUrl(
              line.bookId,
              line.text.trim(),
            ),
            tokens: tokens,
            appearance: appearance,
          ),
        );

      case 'p':
      default:
        return Padding(
          padding: EdgeInsets.only(bottom: widget.paragraphBreakAfter ? 14 : 4),
          child: Text.rich(
            TextSpan(children: _format(block.text)),
            textAlign: TextAlign.start,
          ),
        );
    }
  }
}
