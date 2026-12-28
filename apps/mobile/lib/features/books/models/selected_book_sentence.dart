import 'dart:math' as math;

import 'package:flutter/painting.dart';

import '../models/book_line.dart';
import '../services/book_highlight_ranges.dart';

/// A per-line character range covered by a selected sentence.
typedef BookHighlightSlice = ({
  int lineNumber,
  int chapterIndex,
  int pageNumber,
  int startChar,
  int endChar,
  String text,
});

/// Identifies a single tapped sentence in the Book reader across both
/// continuous (line-based) and paged (paragraph-block) layouts.
class SelectedBookSentence {
  final String key;
  final int pageNumber;
  final int chapterIndex;
  final int startLine;
  final int endLine;
  final TextRange localRange;
  final String text;
  final List<BookHighlightSlice> slices;

  const SelectedBookSentence({
    required this.key,
    required this.pageNumber,
    required this.chapterIndex,
    required this.startLine,
    required this.endLine,
    required this.localRange,
    required this.text,
    required this.slices,
  });

  static String keyForSlices(List<BookHighlightSlice> slices) {
    if (slices.isEmpty) return '';
    final first = slices.first;
    final last = slices.last;
    return '${first.lineNumber}:${first.startChar}-${last.lineNumber}:${last.endChar}';
  }

  /// Canonical note anchor ID scoped to [bookId] and this sentence's start.
  String noteTargetId(String bookId) {
    if (slices.isEmpty) return 'book:$bookId:$startLine:0';
    final first = slices.first;
    return 'book:$bookId:${first.lineNumber}:${first.startChar}';
  }

  /// Builds a [SelectedBookSentence] from a continuous-mode [line] and [range].
  factory SelectedBookSentence.fromLine(BookLine line, TextRange range) {
    final trimmed = line.text.trim();
    final start = range.start.clamp(0, trimmed.length);
    final end = range.end.clamp(start, trimmed.length);
    final sentenceText = trimmed.substring(start, end);
    final slice = (
      lineNumber: line.lineNumber,
      chapterIndex: line.chapterIndex,
      pageNumber: line.pageNumber,
      startChar: start,
      endChar: end,
      text: sentenceText,
    );
    return SelectedBookSentence(
      key: keyForSlices([slice]),
      pageNumber: line.pageNumber,
      chapterIndex: line.chapterIndex,
      startLine: line.lineNumber,
      endLine: line.lineNumber,
      localRange: TextRange(start: start, end: end),
      text: sentenceText,
      slices: [slice],
    );
  }

  /// Builds a [SelectedBookSentence] from a paged-mode paragraph [blockText]
  /// and its backing [sourceLines].
  factory SelectedBookSentence.fromBlock({
    required String blockText,
    required int pageNumber,
    required int startLine,
    required int endLine,
    required List<BookLine> sourceLines,
    required TextRange range,
  }) {
    final rStart = range.start.clamp(0, blockText.length);
    final rEnd = range.end.clamp(rStart, blockText.length);
    final sentenceText = blockText.substring(rStart, rEnd);
    final slices = <BookHighlightSlice>[];

    for (final lineSpan in BookHighlightRanges.lineSpans(blockText, sourceLines)) {
      final sliceStart = math.max(rStart, lineSpan.start);
      final sliceEnd = math.min(rEnd, lineSpan.end);
      if (sliceStart >= sliceEnd) continue;
      slices.add((
        lineNumber: lineSpan.line.lineNumber,
        chapterIndex: lineSpan.line.chapterIndex,
        pageNumber: pageNumber,
        startChar: sliceStart - lineSpan.start,
        endChar: sliceEnd - lineSpan.start,
        text: blockText.substring(sliceStart, sliceEnd),
      ));
    }

    if (slices.isEmpty) {
      final fallbackLine = sourceLines.isNotEmpty ? sourceLines.first : null;
      slices.add((
        lineNumber: fallbackLine?.lineNumber ?? startLine,
        chapterIndex: fallbackLine?.chapterIndex ?? 1,
        pageNumber: pageNumber,
        startChar: rStart,
        endChar: rEnd,
        text: sentenceText,
      ));
    }

    return SelectedBookSentence(
      key: keyForSlices(slices),
      pageNumber: pageNumber,
      chapterIndex: slices.first.chapterIndex,
      startLine: slices.first.lineNumber,
      endLine: slices.last.lineNumber,
      localRange: TextRange(start: rStart, end: rEnd),
      text: sentenceText,
      slices: List.unmodifiable(slices),
    );
  }
}
