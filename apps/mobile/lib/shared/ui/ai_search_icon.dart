import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_tokens.dart';

/// Magnifying glass icon with a twin-sparkle AI badge in the top-right arc.
///
/// Signals that the search experience combines standard text lookup with
/// AI-assisted sermon moment search.
class AiSearchIcon extends StatelessWidget {
  final double size;
  final Color? color;
  final Color? sparkleColor;

  const AiSearchIcon({
    super.key,
    this.size = 24,
    this.color,
    this.sparkleColor,
  });

  @override
  Widget build(BuildContext context) {
    final strokeColor =
        color ?? IconTheme.of(context).color ?? context.tokens.onSurface;
    final accentColor = sparkleColor ?? context.accent;

    return SizedBox.square(
      dimension: size,
      child: CustomPaint(
        painter: _AiSearchIconPainter(
          strokeColor: strokeColor,
          sparkleColor: accentColor,
        ),
      ),
    );
  }
}

class _AiSearchIconPainter extends CustomPainter {
  final Color strokeColor;
  final Color sparkleColor;

  const _AiSearchIconPainter({
    required this.strokeColor,
    required this.sparkleColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.shortestSide / 24.0;
    canvas.save();
    canvas.scale(scale, scale);

    final lensPaint = Paint()
      ..color = strokeColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    // Magnifying glass arc with an open top-right quadrant for the sparkles.
    const center = Offset(10.6, 10.6);
    const radius = 6.6;
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      0.06 * math.pi,
      1.51 * math.pi,
      false,
      lensPaint,
    );

    // Handle extending from 45° on the lens arc.
    final handlePaint = Paint()
      ..color = strokeColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.1
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(
      const Offset(15.3, 15.3),
      const Offset(20.3, 20.3),
      handlePaint,
    );

    final sparklePaint = Paint()
      ..color = sparkleColor
      ..style = PaintingStyle.fill;

    // Primary 4-point sparkle.
    _drawFourPointStar(
      canvas,
      center: const Offset(17.6, 7.05),
      outerRadius: 3.55,
      innerRadius: 0.95,
      paint: sparklePaint,
    );

    // Secondary mini 4-point sparkle.
    _drawFourPointStar(
      canvas,
      center: const Offset(21.0, 3.0),
      outerRadius: 1.7,
      innerRadius: 0.45,
      paint: sparklePaint,
    );

    canvas.restore();
  }

  static void _drawFourPointStar(
    Canvas canvas, {
    required Offset center,
    required double outerRadius,
    required double innerRadius,
    required Paint paint,
  }) {
    final path = Path()
      ..moveTo(center.dx, center.dy - outerRadius)
      ..lineTo(center.dx + innerRadius, center.dy - innerRadius)
      ..lineTo(center.dx + outerRadius, center.dy)
      ..lineTo(center.dx + innerRadius, center.dy + innerRadius)
      ..lineTo(center.dx, center.dy + outerRadius)
      ..lineTo(center.dx - innerRadius, center.dy + innerRadius)
      ..lineTo(center.dx - outerRadius, center.dy)
      ..lineTo(center.dx - innerRadius, center.dy - innerRadius)
      ..close();
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _AiSearchIconPainter oldDelegate) {
    return oldDelegate.strokeColor != strokeColor ||
        oldDelegate.sparkleColor != sparkleColor;
  }
}
