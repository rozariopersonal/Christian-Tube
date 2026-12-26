import 'dart:math' as math;
import 'dart:ui' show BoxHeightStyle;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

/// Paints text range fills behind a [Text] or [RichText] without affecting
/// layout. Adjacent wrapped lines are joined so line-height gaps stay filled.
class TextRangeHighlightLayer extends SingleChildRenderObjectWidget {
  const TextRangeHighlightLayer({
    super.key,
    required this.ranges,
    required super.child,
  });

  final List<TextRangePaint> ranges;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      RenderTextRangeHighlightLayer(ranges);

  @override
  void updateRenderObject(
    BuildContext context,
    covariant RenderTextRangeHighlightLayer renderObject,
  ) {
    renderObject.ranges = ranges;
  }
}

class TextRangePaint {
  const TextRangePaint(this.range, this.color);
  final TextRange range;
  final Color color;
}

class RenderTextRangeHighlightLayer extends RenderProxyBox {
  RenderTextRangeHighlightLayer(this._ranges);

  List<TextRangePaint> _ranges;
  List<({Offset offset, TextRangePaint range, List<Rect> bands})>? _cache;
  double? _cachedWidth;

  set ranges(List<TextRangePaint> value) {
    if (identical(_ranges, value)) return;
    _ranges = value;
    _cache = null;
    markNeedsPaint();
  }

  void _collect(RenderObject? node, List<RenderParagraph> out) {
    if (node == null) return;
    if (node is RenderParagraph) {
      out.add(node);
      return;
    }
    node.visitChildren((child) => _collect(child, out));
  }

  @override
  void performLayout() {
    super.performLayout();
    _cache = null;
  }

  List<Rect> _bands(List<TextBox> boxes) {
    final valid = boxes
        .map((box) => box.toRect())
        .where((rect) => rect.width > 0 && rect.height > 0)
        .toList();
    if (valid.isEmpty) return const [];
    valid.sort((a, b) => a.top.compareTo(b.top));
    final lines = <List<Rect>>[];
    for (final rect in valid) {
      final mid = rect.center.dy;
      if (lines.isEmpty ||
          mid < lines.last.first.top ||
          mid > lines.last.first.bottom) {
        lines.add([rect]);
      } else {
        lines.last.add(rect);
      }
    }
    final bands = <Rect>[];
    for (final line in lines) {
      var left = double.infinity;
      var right = -double.infinity;
      var top = double.infinity;
      var bottom = -double.infinity;
      for (final rect in line) {
        left = math.min(left, rect.left);
        right = math.max(right, rect.right);
        top = math.min(top, rect.top);
        bottom = math.max(bottom, rect.bottom);
      }
      bands.add(
        Rect.fromLTRB(
          math.max(0, left - 3),
          top,
          math.min(size.width, right + 3),
          bottom,
        ),
      );
    }
    for (var i = 0; i + 1 < bands.length; i++) {
      final gap = bands[i + 1].top - bands[i].bottom;
      if (gap > 0) {
        final mid = bands[i].bottom + gap / 2;
        bands[i] = Rect.fromLTRB(
          bands[i].left,
          bands[i].top,
          bands[i].right,
          mid,
        );
        bands[i + 1] = Rect.fromLTRB(
          bands[i + 1].left,
          mid,
          bands[i + 1].right,
          bands[i + 1].bottom,
        );
      }
    }
    return bands;
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    if (_ranges.isEmpty) {
      super.paint(context, offset);
      return;
    }
    if (_cache == null || _cachedWidth != size.width) {
      final paragraphs = <RenderParagraph>[];
      _collect(child, paragraphs);
      final entries =
          <({Offset offset, TextRangePaint range, List<Rect> bands})>[];
      for (final paragraph in paragraphs) {
        final paragraphOffset = paragraph.localToGlobal(
          Offset.zero,
          ancestor: this,
        );
        final length = paragraph.text.toPlainText().length;
        for (final range in _ranges) {
          final start = range.range.start.clamp(0, length);
          final end = range.range.end.clamp(start, length);
          if (start == end) continue;
          final boxes = paragraph.getBoxesForSelection(
            TextSelection(baseOffset: start, extentOffset: end),
            boxHeightStyle: BoxHeightStyle.max,
          );
          final bands = _bands(boxes);
          if (bands.isNotEmpty)
            entries.add((offset: paragraphOffset, range: range, bands: bands));
        }
      }
      _cache = entries;
      _cachedWidth = size.width;
    }
    final canvas = context.canvas;
    for (final entry in _cache!) {
      final paint = Paint()..color = entry.range.color;
      for (var i = 0; i < entry.bands.length; i++) {
        final band = entry.bands[i].shift(offset + entry.offset);
        final radius = const Radius.circular(4);
        canvas.drawRRect(
          RRect.fromRectAndCorners(
            band,
            topLeft: i == 0 ? radius : Radius.zero,
            topRight: i == 0 ? radius : Radius.zero,
            bottomLeft: i == entry.bands.length - 1 ? radius : Radius.zero,
            bottomRight: i == entry.bands.length - 1 ? radius : Radius.zero,
          ),
          paint,
        );
      }
    }
    super.paint(context, offset);
  }
}
