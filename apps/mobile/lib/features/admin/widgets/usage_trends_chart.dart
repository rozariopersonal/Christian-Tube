import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';
import '../models/usage_trends_models.dart';

/// Interactive stacked daily DAU bar chart (Returning + New) with a 7-day MA line.
class UsageTrendsChart extends StatefulWidget {
  final List<DailyUsagePoint> series;
  final int days;
  final double height;

  const UsageTrendsChart({
    super.key,
    required this.series,
    required this.days,
    this.height = 190,
  });

  @override
  State<UsageTrendsChart> createState() => _UsageTrendsChartState();
}

class _UsageTrendsChartState extends State<UsageTrendsChart> {
  int? _selectedIndex;

  @override
  void didUpdateWidget(covariant UsageTrendsChart oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_selectedIndex != null && _selectedIndex! >= widget.series.length) {
      _selectedIndex = null;
    }
  }

  void _selectFromLocalDx(double dx, double width) {
    if (widget.series.isEmpty || width <= 0) return;
    final padLeft = _computeLeftPadding(widget.series);
    const padRight = 8.0;
    final plotW = width - padLeft - padRight;
    if (plotW <= 0) return;

    final step = plotW / widget.series.length;
    final idx = ((dx - padLeft) / step).floor().clamp(
          0,
          widget.series.length - 1,
        );
    setState(() {
      _selectedIndex = idx;
    });
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final colorScheme = Theme.of(context).colorScheme;
    final hasValues = widget.series.any((p) => p.dau > 0 || p.events > 0);

    if (widget.series.isEmpty || !hasValues) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 24),
        decoration: BoxDecoration(
          color: tokens.surfaceVariant,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: tokens.surfaceBorder),
        ),
        child: Center(
          child: Text(
            'No daily active user trend data recorded in this window.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        ),
      );
    }

    final selectedPoint =
        _selectedIndex != null && _selectedIndex! < widget.series.length
            ? widget.series[_selectedIndex!]
            : null;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final chartWidth = constraints.maxWidth;
            return GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTapDown: (details) =>
                  _selectFromLocalDx(details.localPosition.dx, chartWidth),
              onHorizontalDragUpdate: (details) =>
                  _selectFromLocalDx(details.localPosition.dx, chartWidth),
              child: SizedBox(
                width: chartWidth,
                height: widget.height,
                child: CustomPaint(
                  painter: _UsageTrendsChartPainter(
                    series: widget.series,
                    selectedIndex: _selectedIndex,
                    returningColor: colorScheme.primary,
                    newColor: colorScheme.secondary,
                    maLineColor: tokens.watchLater,
                    gridColor: tokens.surfaceBorder,
                    labelColor: tokens.onSurfaceMuted,
                    selectionColor: tokens.onSurface.withValues(alpha: 0.35),
                    surfaceColor: tokens.surface,
                  ),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 8),
        if (selectedPoint != null)
          _InspectedDayBanner(
            point: selectedPoint,
            returningColor: colorScheme.primary,
            newColor: colorScheme.secondary,
            maColor: tokens.watchLater,
            onClear: () => setState(() => _selectedIndex = null),
          )
        else
          Text(
            'Tap or drag any bar to inspect daily Returning, New, and 7d Avg.',
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 14,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            _LegendSwatchItem(
              color: colorScheme.primary,
              label: 'Returning Users',
            ),
            _LegendSwatchItem(
              color: colorScheme.secondary,
              label: 'Newly observed',
            ),
            _LegendLineItem(
              color: tokens.watchLater,
              label: '7-Day Moving Avg (DAU)',
            ),
          ],
        ),
      ],
    );
  }
}

double _computeLeftPadding(List<DailyUsagePoint> series) {
  int maxVal = 0;
  for (final p in series) {
    final stacked = p.returningActors + p.newActors;
    maxVal = math.max(maxVal, math.max(p.dau, stacked));
    maxVal = math.max(maxVal, p.ma7Dau.ceil());
  }
  final maxY = maxVal <= 0 ? 4 : (maxVal * 1.1).ceil();
  final digits = maxY.toString().length;
  return math.max(30.0, digits * 8.0 + 12.0);
}

class _UsageTrendsChartPainter extends CustomPainter {
  final List<DailyUsagePoint> series;
  final int? selectedIndex;
  final Color returningColor;
  final Color newColor;
  final Color maLineColor;
  final Color gridColor;
  final Color labelColor;
  final Color selectionColor;
  final Color surfaceColor;

  const _UsageTrendsChartPainter({
    required this.series,
    required this.selectedIndex,
    required this.returningColor,
    required this.newColor,
    required this.maLineColor,
    required this.gridColor,
    required this.labelColor,
    required this.selectionColor,
    required this.surfaceColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (series.isEmpty) return;

    final padLeft = _computeLeftPadding(series);
    const padRight = 8.0;
    const padTop = 10.0;
    const padBottom = 22.0;
    final plotW = size.width - padLeft - padRight;
    final plotH = size.height - padTop - padBottom;
    if (plotW <= 0 || plotH <= 0) return;

    int rawMax = 0;
    for (final p in series) {
      final stacked = p.returningActors + p.newActors;
      rawMax = math.max(rawMax, math.max(p.dau, stacked));
      rawMax = math.max(rawMax, p.ma7Dau.ceil());
    }
    final maxY = rawMax <= 0 ? 4.0 : (rawMax * 1.1);

    final gridPaint = Paint()
      ..color = gridColor
      ..strokeWidth = 1.0;

    // Horizontal grid lines + Y-axis labels
    for (final frac in const [0.0, 0.25, 0.5, 0.75, 1.0]) {
      final y = padTop + plotH * (1.0 - frac);
      _drawDashedHorizontalLine(
        canvas,
        padLeft,
        size.width - padRight,
        y,
        gridPaint,
      );
      final labelVal = (maxY * frac).round();
      _drawText(
        canvas,
        text: '$labelVal',
        x: padLeft - 6,
        y: y - 6,
        color: labelColor,
        alignRight: true,
      );
    }

    final count = series.length;
    final step = plotW / count;
    final barW = math.max(2.5, math.min(22.0, step * 0.62));
    final maOffsets = <Offset>[];
    final labelStep = math.max(1, (count / 5).ceil());
    int lastDrawnLabelIdx = -999;

    for (int i = 0; i < count; i++) {
      final p = series[i];
      final x = padLeft + i * step + (step - barW) / 2;
      final cx = x + barW / 2;
      final isSunday = DateTime.tryParse(p.date)?.weekday == DateTime.sunday;
      final isSelected = selectedIndex == i;

      if (isSelected) {
        canvas.drawLine(
          Offset(cx, padTop),
          Offset(cx, padTop + plotH),
          Paint()
            ..color = selectionColor
            ..strokeWidth = 1.5,
        );
      }

      final retCount = (p.returningActors == 0 && p.newActors == 0 && p.dau > 0)
          ? p.dau
          : p.returningActors;
      final newCount = p.newActors;

      final retH = ((retCount / maxY) * plotH).clamp(0.0, plotH);
      final newH = ((newCount / maxY) * plotH).clamp(0.0, plotH - retH);
      final yRet = padTop + plotH - retH;
      final yNew = yRet - newH;

      final retAlpha = isSelected ? 1.0 : (isSunday ? 0.96 : 0.78);
      final newAlpha = isSelected ? 1.0 : 0.9;

      if (retH > 0) {
        final retRect = RRect.fromRectAndCorners(
          Rect.fromLTWH(x, yRet, barW, retH),
          topLeft: newH <= 0 ? const Radius.circular(2) : Radius.zero,
          topRight: newH <= 0 ? const Radius.circular(2) : Radius.zero,
        );
        canvas.drawRRect(
          retRect,
          Paint()..color = returningColor.withValues(alpha: retAlpha),
        );
      }
      if (newH > 0) {
        final newRect = RRect.fromRectAndCorners(
          Rect.fromLTWH(x, yNew, barW, newH),
          topLeft: const Radius.circular(2),
          topRight: const Radius.circular(2),
        );
        canvas.drawRRect(
          newRect,
          Paint()..color = newColor.withValues(alpha: newAlpha),
        );
      }

      final yMa =
          padTop + plotH - ((p.ma7Dau / maxY) * plotH).clamp(0.0, plotH);
      maOffsets.add(Offset(cx, yMa));

      final isBoundary = i == 0 || i == count - 1;
      final isInterval = i % labelStep == 0;
      final farEnoughFromPrev = (i - lastDrawnLabelIdx) * step >= 34;
      final farFromEnd = i == count - 1 || (count - 1 - i) * step >= 30;
      if ((isBoundary || (isInterval && farFromEnd)) &&
          (i == 0 || farEnoughFromPrev)) {
        lastDrawnLabelIdx = i;
        _drawText(
          canvas,
          text: _formatShortAxisDate(p.date, i),
          x: cx,
          y: padTop + plotH + 5,
          color: labelColor,
          centerX: true,
        );
      }
    }

    if (maOffsets.length >= 2) {
      final path = Path()..moveTo(maOffsets.first.dx, maOffsets.first.dy);
      for (int i = 1; i < maOffsets.length; i++) {
        path.lineTo(maOffsets[i].dx, maOffsets[i].dy);
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = maLineColor
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.4
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round,
      );
    } else if (maOffsets.length == 1) {
      canvas.drawCircle(
        maOffsets.first,
        3.5,
        Paint()..color = maLineColor,
      );
    }

    if (selectedIndex != null && selectedIndex! < maOffsets.length) {
      final pt = maOffsets[selectedIndex!];
      canvas.drawCircle(pt, 5.0, Paint()..color = surfaceColor);
      canvas.drawCircle(
        pt,
        4.0,
        Paint()
          ..color = maLineColor
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.5,
      );
    }
  }

  void _drawDashedHorizontalLine(
    Canvas canvas,
    double startX,
    double endX,
    double y,
    Paint paint,
  ) {
    const dashWidth = 4.0;
    const dashSpace = 4.0;
    double x = startX;
    while (x < endX) {
      final nextX = math.min(x + dashWidth, endX);
      canvas.drawLine(Offset(x, y), Offset(nextX, y), paint);
      x += dashWidth + dashSpace;
    }
  }

  void _drawText(
    Canvas canvas, {
    required String text,
    required double x,
    required double y,
    required Color color,
    bool alignRight = false,
    bool centerX = false,
  }) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(fontSize: 10.5, color: color),
      ),
      textDirection: TextDirection.ltr,
      maxLines: 1,
    )..layout();

    double dx = x;
    if (alignRight) {
      dx = x - painter.width;
    } else if (centerX) {
      dx = (x - painter.width / 2).clamp(0.0, double.infinity);
    }
    painter.paint(canvas, Offset(dx, y));
  }

  String _formatShortAxisDate(String raw, int index) {
    if (raw.length >= 10 && raw[4] == '-' && raw[7] == '-') {
      return '${raw.substring(5, 7)}/${raw.substring(8, 10)}';
    }
    return raw.isNotEmpty ? raw : 'D${index + 1}';
  }

  @override
  bool shouldRepaint(covariant _UsageTrendsChartPainter oldDelegate) {
    return oldDelegate.series != series ||
        oldDelegate.selectedIndex != selectedIndex ||
        oldDelegate.returningColor != returningColor ||
        oldDelegate.newColor != newColor ||
        oldDelegate.maLineColor != maLineColor ||
        oldDelegate.gridColor != gridColor;
  }
}

class _InspectedDayBanner extends StatelessWidget {
  final DailyUsagePoint point;
  final Color returningColor;
  final Color newColor;
  final Color maColor;
  final VoidCallback onClear;

  const _InspectedDayBanner({
    required this.point,
    required this.returningColor,
    required this.newColor,
    required this.maColor,
    required this.onClear,
  });

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final isSunday = DateTime.tryParse(point.date)?.weekday == DateTime.sunday;
    final dateLabel = isSunday ? '${point.date} (Sun)' : point.date;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: tokens.surfaceVariant,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: tokens.surfaceBorder),
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 10,
        runSpacing: 4,
        children: [
          Wrap(
            spacing: 10,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                dateLabel,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: tokens.onSurface,
                ),
              ),
              Text(
                'DAU ${point.dau}',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: tokens.onSurface,
                ),
              ),
              Text(
                'Returning ${point.returningActors}',
                style: TextStyle(fontSize: 13, color: returningColor),
              ),
              Text(
                'New ${point.newActors}',
                style: TextStyle(fontSize: 13, color: newColor),
              ),
              Text(
                '7d Avg ${point.ma7Dau.toStringAsFixed(1)}',
                style: TextStyle(fontSize: 13, color: maColor),
              ),
            ],
          ),
          InkWell(
            onTap: onClear,
            borderRadius: BorderRadius.circular(6),
            child: Padding(
              padding: const EdgeInsets.all(2),
              child: Icon(Icons.close, size: 16, color: tokens.onSurfaceMuted),
            ),
          ),
        ],
      ),
    );
  }
}

class _LegendSwatchItem extends StatelessWidget {
  final Color color;
  final String label;

  const _LegendSwatchItem({required this.color, required this.label});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(3),
          ),
        ),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            label,
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        ),
      ],
    );
  }
}

class _LegendLineItem extends StatelessWidget {
  final Color color;
  final String label;

  const _LegendLineItem({required this.color, required this.label});

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 14,
          height: 3,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            label,
            style: TextStyle(fontSize: 13, color: tokens.onSurfaceMuted),
          ),
        ),
      ],
    );
  }
}
