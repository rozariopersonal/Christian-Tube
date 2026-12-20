import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/theme/highlight_palette.dart';
import '../../../features/engines/scripture/models/scripture_theme_state.dart';
import '../../dictionary/widgets/glossary_entry_sheet.dart';
import '../models/bible_verse.dart';
import '../../../shared/services/reader_appearance.dart';
import '../../../shared/services/reader_fonts_service.dart';
import 'verse_highlight_layer.dart';

class VerseText extends StatefulWidget {
  final BibleVerse verse;
  final bool isSelected;
  final bool isHighlighted;
  final int? highlightColorIndex;
  final VoidCallback? onTap;
  final ReaderAppearance appearance;
  final int refCount;
  final int commentaryCount;
  final bool hasNote;
  final int? bookNumber;
  final int? chapter;
  final int? dropCapChapterNumber;

  const VerseText({
    super.key,
    required this.verse,
    this.isSelected = false,
    this.isHighlighted = false,
    this.highlightColorIndex,
    this.onTap,
    required this.appearance,
    this.refCount = 0,
    this.commentaryCount = 0,
    this.hasNote = false,
    this.bookNumber,
    this.chapter,
    this.dropCapChapterNumber,
  });

  @override
  State<VerseText> createState() => _VerseTextState();
}

class _VerseTextState extends State<VerseText> {
  late final ValueNotifier<bool> _hoverNotifier = ValueNotifier<bool>(false);
  final List<GestureRecognizer> _recognizers = [];

  void _disposeRecognizers() {
    for (final r in _recognizers) {
      r.dispose();
    }
    _recognizers.clear();
  }

  @override
  void dispose() {
    _disposeRecognizers();
    _hoverNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable:
          Listenable.merge([widget.appearance, ReaderFontsService.instance]),
      builder: (context, _) {
        final theme = Theme.of(context);
        if (widget.verse.isChapterHeader) {
          return Padding(
            padding: const EdgeInsets.only(
                top: 32.0, bottom: 16.0, left: 16.0, right: 16.0),
            child: Text(
              widget.verse.chapterTitle ?? '',
              style: theme.textTheme.headlineMedium?.copyWith(
                fontWeight: FontWeight.bold,
                color: theme.colorScheme.primary,
              ),
              textAlign: TextAlign.center,
            ),
          );
        }

        final highlightColor = widget.highlightColorIndex == null
            ? null
            : HighlightPalette.colorFor(widget.highlightColorIndex!);

        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.onTap,
          child: MouseRegion(
            onEnter: (_) => _hoverNotifier.value = true,
            onExit: (_) => _hoverNotifier.value = false,
            cursor: SystemMouseCursors.click,
            child: ValueListenableBuilder<bool>(
              valueListenable: _hoverNotifier,
              builder: (context, isHovering, _) {
                final bool hasPersistentHighlight = highlightColor != null;
                final Color? highlightFill;
                if (hasPersistentHighlight) {
                  highlightFill = highlightColor;
                } else if (widget.isHighlighted) {
                  highlightFill = widget.appearance.isDark(context.tokens)
                      ? theme.colorScheme.primary.withValues(alpha: 0.28)
                      : theme.colorScheme.primaryContainer;
                } else {
                  highlightFill = null;
                }

                final hoverFill = widget.appearance
                    .textColor(context.tokens)
                    .withValues(alpha: 0.06);

                return Padding(
                  padding: const EdgeInsets.symmetric(
                      vertical: 6.0, horizontal: 16.0),
                  child: VerseHighlightLayer(
                    highlightColor: highlightFill,
                    isHovered: isHovering,
                    hoverColor: hoverFill,
                    child: _buildContent(context, theme, highlightColor),
                  ),
                );
              },
            ),
          ),
        );
      },
    );
  }

  Widget _buildContent(
    BuildContext context,
    ThemeData theme,
    Color? highlightColor,
  ) {
    final tokens = context.tokens;
    final app = widget.appearance;
    final fontFamily = ScriptureThemeCatalog.resolveFontFamily(
        app.fontFamily, app.languageCode);

    // Contrast foreground color for persistent highlights
    final hasHighlight = highlightColor != null;
    final mutedTextColor = hasHighlight
        ? HighlightPalette.onColorFor(widget.highlightColorIndex!)
            .withValues(alpha: 0.75)
        : app.mutedTextColor(tokens);
    final bodyTextColor = hasHighlight
        ? HighlightPalette.onColorFor(widget.highlightColorIndex!)
        : widget.verse.isSecondary
            ? app.mutedTextColor(tokens)
            : app.textColor(tokens);
    final iconColor = hasHighlight
        ? HighlightPalette.onColorFor(widget.highlightColorIndex!)
            .withValues(alpha: 0.85)
        : theme.colorScheme.primary.withValues(alpha: 0.7);

    _disposeRecognizers();
    final bodyStyle = theme.textTheme.bodyLarge?.copyWith(
      height: app.lineHeight,
      letterSpacing: app.letterSpacing,
      fontSize: app.fontSize,
      fontFamily: fontFamily,
      color: bodyTextColor,
      fontWeight: app.fontWeight,
      fontStyle: app.fontStyle,
      decoration:
          widget.isSelected ? TextDecoration.underline : app.textDecoration,
      decorationStyle: widget.isSelected ? TextDecorationStyle.dotted : null,
      decorationColor: widget.isSelected ? mutedTextColor : null,
      decorationThickness: widget.isSelected ? 1.5 : null,
    );

    final isDropCap = widget.dropCapChapterNumber != null;

    final spans = <InlineSpan>[
      if (!isDropCap) ...[
        if (hasHighlight)
          WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: Container(
              padding:
                  const EdgeInsets.symmetric(horizontal: 4.5, vertical: 1.0),
              margin: const EdgeInsets.only(right: 2.5),
              decoration: BoxDecoration(
                color: Color.alphaBlend(
                  const Color(0xFF000000).withValues(alpha: 0.28),
                  highlightColor,
                ),
                borderRadius: BorderRadius.circular(4),
              ),
              child: Text(
                widget.verse.verseDisplay,
                style: theme.textTheme.bodySmall?.copyWith(
                  color:
                      HighlightPalette.onColorFor(widget.highlightColorIndex!),
                  fontWeight: FontWeight.bold,
                  fontSize: app.fontSize * 0.65,
                  fontFamily: fontFamily,
                  height: 1.1,
                ),
              ),
            ),
          )
        else
          WidgetSpan(
            alignment: PlaceholderAlignment.top,
            child: Padding(
              padding: const EdgeInsets.only(top: 1.5, right: 2.5),
              child: Text(
                widget.verse.verseDisplay,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: mutedTextColor,
                  fontWeight: FontWeight.w600,
                  fontSize: app.fontSize * 0.62,
                  height: 1.0,
                  fontFamily: fontFamily,
                ),
              ),
            ),
          ),
      ],
      if (widget.refCount > 0)
        WidgetSpan(
          alignment: PlaceholderAlignment.top,
          child: Padding(
            padding: const EdgeInsets.only(left: 2.0, right: 1.0, top: 2.0),
            child: Icon(
              Icons.link_rounded,
              size: app.fontSize * 0.45,
              color: iconColor,
            ),
          ),
        ),
      if (widget.commentaryCount > 0)
        WidgetSpan(
          alignment: PlaceholderAlignment.top,
          child: Padding(
            padding: const EdgeInsets.only(left: 1.0, right: 1.0, top: 2.0),
            child: Icon(
              Icons.menu_book_rounded,
              size: app.fontSize * 0.45,
              color: iconColor,
            ),
          ),
        ),
      if (widget.hasNote)
        WidgetSpan(
          alignment: PlaceholderAlignment.top,
          child: Padding(
            padding: const EdgeInsets.only(left: 1.0, right: 1.0, top: 2.0),
            child: Icon(
              Icons.edit_note_rounded,
              size: app.fontSize * 0.45,
              color: iconColor,
            ),
          ),
        ),
      if (!isDropCap ||
          widget.refCount > 0 ||
          widget.commentaryCount > 0 ||
          widget.hasNote)
        const TextSpan(text: ' '),
      ..._buildWordSpans(widget.verse.text, bodyStyle ?? const TextStyle()),
    ];

    final strutStyle = StrutStyle(
      fontFamily: fontFamily,
      fontSize: app.fontSize,
      height: app.lineHeight,
      forceStrutHeight: false,
    );

    if (!isDropCap) {
      return Text.rich(
        TextSpan(children: spans),
        strutStyle: strutStyle,
      );
    }

    final dropCapStyle = theme.textTheme.displaySmall?.copyWith(
      fontSize: app.fontSize * 2.5,
      height: 0.92,
      fontWeight: FontWeight.w500,
      fontFamily: fontFamily,
      color: app.mutedTextColor(tokens).withValues(alpha: 0.65),
    );

    return _buildDropCapLayout(
      context: context,
      chapterNumber: widget.dropCapChapterNumber!,
      dropCapStyle: dropCapStyle,
      spans: spans,
      strutStyle: strutStyle,
      iconSize: app.fontSize * 0.45,
    );
  }

  List<InlineSpan> _buildWordSpans(String verseText, TextStyle baseStyle) {
    final spans = <InlineSpan>[];
    final matches = RegExp(r'\S+|\s+').allMatches(verseText);
    for (final match in matches) {
      final token = match.group(0)!;
      if (token.trim().isEmpty) {
        spans.add(TextSpan(text: token, style: baseStyle));
        continue;
      }
      final clean = token.replaceAll(
        RegExp(
            r'''[^\w\-\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]'''),
        '',
      );
      if (clean.isEmpty) {
        spans.add(TextSpan(text: token, style: baseStyle));
        continue;
      }

      final recognizer = DoubleTapGestureRecognizer()
        ..onDoubleTap = () {
          if (mounted) {
            GlossaryEntrySheet.show(
              context,
              word: clean,
              book: widget.bookNumber,
              chapter: widget.chapter,
              verse: widget.verse.number,
            );
          }
        };
      _recognizers.add(recognizer);

      spans.add(TextSpan(
        text: token,
        style: baseStyle,
        recognizer: recognizer,
      ));
    }
    return spans;
  }

  Widget _buildDropCapLayout({
    required BuildContext context,
    required int chapterNumber,
    required TextStyle? dropCapStyle,
    required List<InlineSpan> spans,
    required StrutStyle strutStyle,
    required double iconSize,
  }) {
    final textScaler = MediaQuery.textScalerOf(context);
    final dropCapWidget = MetaData(
      metaData: 'dropCap',
      child: Padding(
        padding: const EdgeInsets.only(right: 12.0, top: 2.0),
        child: Text(
          '$chapterNumber',
          style: dropCapStyle,
        ),
      ),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        if (!constraints.hasBoundedWidth) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              dropCapWidget,
              Expanded(
                child: Text.rich(
                  TextSpan(children: spans),
                  strutStyle: strutStyle,
                ),
              ),
            ],
          );
        }

        final dropCapPainter = TextPainter(
          text: TextSpan(text: '$chapterNumber', style: dropCapStyle),
          textDirection: Directionality.of(context),
          textScaler: textScaler,
        )..layout();

        final dropCapWidth = dropCapPainter.width + 12.0;
        final dropCapHeight = dropCapPainter.height + 2.0;
        final availableWidth = constraints.maxWidth - dropCapWidth;

        if (availableWidth <= 24.0) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              dropCapWidget,
              Expanded(
                child: Text.rich(
                  TextSpan(children: spans),
                  strutStyle: strutStyle,
                ),
              ),
            ],
          );
        }

        final placeholderDims = <PlaceholderDimensions>[
          for (final span in spans)
            if (span is WidgetSpan)
              PlaceholderDimensions(
                size: Size(iconSize + 3.0, iconSize + 2.0),
                alignment: PlaceholderAlignment.top,
              ),
        ];

        final textPainter = TextPainter(
          text: TextSpan(children: spans),
          textDirection: Directionality.of(context),
          textScaler: textScaler,
          strutStyle: strutStyle,
        );
        if (placeholderDims.isNotEmpty) {
          textPainter.setPlaceholderDimensions(placeholderDims);
        }
        textPainter.layout(maxWidth: availableWidth);

        final lines = textPainter.computeLineMetrics();
        int lastBesideIndex = -1;
        for (int i = 0; i < lines.length; i++) {
          final lineTop = lines[i].baseline - lines[i].ascent;
          if (lineTop < dropCapHeight - 2.0) {
            lastBesideIndex = i;
          } else {
            break;
          }
        }

        if (lastBesideIndex < 0 || lastBesideIndex >= lines.length - 1) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              dropCapWidget,
              Expanded(
                child: Text.rich(
                  TextSpan(children: spans),
                  strutStyle: strutStyle,
                ),
              ),
            ],
          );
        }

        final lastLine = lines[lastBesideIndex];
        final endPos = textPainter.getPositionForOffset(
          Offset(availableWidth, lastLine.baseline),
        );
        final split = splitInlineSpans(spans, endPos.offset);

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                dropCapWidget,
                Expanded(
                  child: Text.rich(
                    TextSpan(children: split.top),
                    strutStyle: strutStyle,
                  ),
                ),
              ],
            ),
            if (split.bottom.isNotEmpty)
              Text.rich(
                TextSpan(children: split.bottom),
                strutStyle: strutStyle,
              ),
          ],
        );
      },
    );
  }
}

/// Splits [spans] at character [splitOffset] into top and bottom span lists,
/// trimming leading whitespace from the bottom list.
@visibleForTesting
({List<InlineSpan> top, List<InlineSpan> bottom}) splitInlineSpans(
  List<InlineSpan> spans,
  int splitOffset,
) {
  final top = <InlineSpan>[];
  final bottom = <InlineSpan>[];
  int cursor = 0;

  for (final span in spans) {
    if (cursor >= splitOffset) {
      bottom.add(span);
      continue;
    }

    if (span is WidgetSpan) {
      top.add(span);
      cursor += 1;
      continue;
    }

    if (span is TextSpan) {
      final text = span.text ?? '';
      final end = cursor + text.length;
      if (end <= splitOffset) {
        top.add(span);
      } else {
        final cut = splitOffset - cursor;
        final head = text.substring(0, cut);
        final tail = text.substring(cut);
        if (head.isNotEmpty) {
          top.add(TextSpan(
            text: head,
            style: span.style,
            recognizer: span.recognizer,
          ));
        }
        if (tail.isNotEmpty) {
          bottom.add(TextSpan(
            text: tail,
            style: span.style,
            recognizer: span.recognizer,
          ));
        }
      }
      cursor = end;
      continue;
    }

    top.add(span);
  }

  // Trim leading whitespace from bottom so the wrapped line starts flush left.
  while (bottom.isNotEmpty) {
    final first = bottom.first;
    if (first is TextSpan) {
      final trimmed = (first.text ?? '').trimLeft();
      if (trimmed.isEmpty) {
        bottom.removeAt(0);
        continue;
      }
      if (trimmed != first.text) {
        bottom[0] = TextSpan(
          text: trimmed,
          style: first.style,
          recognizer: first.recognizer,
        );
      }
    }
    break;
  }

  return (top: top, bottom: bottom);
}
