import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/books/models/book_highlight.dart';
import 'package:mobile/features/books/models/book_line.dart';
import 'package:mobile/features/books/models/selected_book_sentence.dart';
import 'package:mobile/features/books/services/book_paragraph_grouper.dart';
import 'package:mobile/features/books/services/book_highlight_ranges.dart';
import 'package:mobile/features/engines/scripture/models/scripture_theme_state.dart';
import 'package:mobile/shared/services/reader_appearance.dart';
import 'package:mobile/shared/ui/text_range_highlight_layer.dart';
import 'package:mobile/features/books/services/scripture_ref_parser.dart';

import 'formatted_paragraph.dart';
import 'scanned_page_image.dart';

/// Renders a single structural [BookRenderBlock] (paragraph, heading,
/// blockquote, chapter header, scanned-page image) into its widget tree.
///
/// Pure presentational component: it takes everything it needs as constructor
/// parameters and owns no state. Callers provide a key resolver (for the block's
/// GlobalKey used in position tracking), an optional highlight line range, and a
/// recognizer factory for inline scripture references. Scanned-image pages
/// ([BookLine] with `contentType == 'img'`) resolve their URL via
/// [GitHubDataService.bookPageImageUrl] using the caller-supplied [bookId].
class BookBlockWidget extends StatefulWidget {
  final BookRenderBlock block;
  final int pageNum;
  final String bookId;
  final Color textColor;
  final AppTokens tokens;
  final ReaderAppearance appearance;
  final int? highlightStartLine;
  final int? highlightEndLine;
  final List<BookHighlight> highlightCache;
  final List<BookLine> sourceLines;
  final Key Function(int pageNum, int startLine) resolveBlockKey;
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

  const BookBlockWidget({
    super.key,
    required this.block,
    required this.pageNum,
    required this.bookId,
    required this.textColor,
    required this.tokens,
    required this.appearance,
    required this.highlightStartLine,
    required this.highlightEndLine,
    required this.highlightCache,
    this.sourceLines = const [],
    required this.resolveBlockKey,
    required this.makeRecognizer,
    this.makeHighlightRecognizer,
    this.makeSentenceRecognizer,
    this.selectedSentence,
    this.selectedSentences = const [],
    this.onSentenceTap,
    this.hasNote = false,
  });

  @override
  State<BookBlockWidget> createState() => _BookBlockWidgetState();
}

class _BookBlockWidgetState extends State<BookBlockWidget> {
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
    final sentence = SelectedBookSentence.fromBlock(
      blockText: widget.block.text,
      pageNumber: widget.pageNum,
      startLine: widget.block.startLine,
      endLine: widget.block.endLine,
      sourceLines: widget.sourceLines,
      range: range,
    );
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
      sourceLines: widget.sourceLines,
      textStyle: textStyle,
    );
  }

  Widget _buildPageImage(String fileName) {
    final url = GitHubDataService.bookPageImageUrl(widget.bookId, fileName);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: ScannedPageImage(
        imageUrl: url,
        tokens: widget.tokens,
        appearance: widget.appearance,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    _disposeRecognizers();
    final block = widget.block;
    final pageNum = widget.pageNum;
    final textColor = widget.textColor;
    final tokens = widget.tokens;
    final appearance = widget.appearance;
    final highlightStartLine = widget.highlightStartLine;
    final highlightEndLine = widget.highlightEndLine;
    final highlightCache = widget.highlightCache;
    final sourceLines = widget.sourceLines;
    final resolveBlockKey = widget.resolveBlockKey;
    final selectedRanges = _allSelectedRanges;

    final isHighlighted = highlightStartLine != null &&
        highlightEndLine != null &&
        block.startLine <= highlightEndLine &&
        block.endLine >= highlightStartLine;
    final fontFamily = ScriptureThemeCatalog.resolveFontFamily(
      appearance.fontFamily,
      appearance.languageCode,
    );

    Widget content;

    switch (block.type) {
      case 'chapter_header':
        final chapBadge = block.badge ?? '';
        final chapTitle = block.title ?? block.text;

        content = Container(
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
              if (chapBadge.isNotEmpty) ...[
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
                    chapBadge.toUpperCase(),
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
                chapTitle,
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
        break;

      case 'h2':
        content = Padding(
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
        break;

      case 'h3':
        content = Padding(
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
        break;

      case 'blockquote':
        content = Container(
          margin: const EdgeInsets.symmetric(vertical: 14),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          decoration: BoxDecoration(
            color: isHighlighted
                ? tokens.accent.withValues(alpha: 0.14)
                : appearance.surfaceVariant(tokens).withValues(alpha: 0.7),
            borderRadius: const BorderRadius.horizontal(
              right: Radius.circular(8),
            ),
            border: Border(left: BorderSide(color: tokens.accent, width: 3.5)),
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
        break;

      case 'img':
        content = _buildPageImage(block.text);
        break;

      case 'p':
      default:
        Widget paragraph = Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Text.rich(
            TextSpan(children: _format(block.text)),
            textAlign: TextAlign.left,
          ),
        );

        if (isHighlighted) {
          paragraph = Container(
            margin: const EdgeInsets.only(bottom: 14),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: tokens.accent.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(6),
              border: Border(left: BorderSide(color: tokens.accent, width: 3)),
            ),
            child: Text.rich(
              TextSpan(children: _format(block.text)),
              textAlign: TextAlign.left,
            ),
          );
        }

        content = paragraph;
        break;
    }

    final projected = BookHighlightRanges.project(
      block.text,
      sourceLines,
      highlightCache,
    );
    final rangePaints = <TextRangePaint>[
      for (final item in projected)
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
    ];
    return ListenableBuilder(
      listenable: appearance,
      builder: (context, _) {
        final layered = KeyedSubtree(
          key: resolveBlockKey(pageNum, block.startLine),
          child: TextRangeHighlightLayer(ranges: rangePaints, child: content),
        );
        if (!widget.hasNote) return layered;
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: layered),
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
      },
    );
  }
}
