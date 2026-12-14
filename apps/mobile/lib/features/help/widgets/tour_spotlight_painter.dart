import 'package:flutter/rendering.dart';

/// Paints a dimmed scrim over the viewport with an optional rounded-rectangle
/// spotlight cutout punched out using [PathFillType.evenOdd].
class TourSpotlightPainter extends CustomPainter {
  final Rect? cutoutRect;
  final Color scrimColor;
  final double cutoutRadius;
  final double cutoutPadding;

  const TourSpotlightPainter({
    required this.cutoutRect,
    required this.scrimColor,
    this.cutoutRadius = 14,
    this.cutoutPadding = 4,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final fullRect = Offset.zero & size;
    final paint = Paint()
      ..color = scrimColor
      ..style = PaintingStyle.fill;

    final target = cutoutRect;
    if (target == null) {
      canvas.drawRect(fullRect, paint);
      return;
    }

    final inflated = target.inflate(cutoutPadding);
    final path = Path()
      ..fillType = PathFillType.evenOdd
      ..addRect(fullRect)
      ..addRRect(
        RRect.fromRectAndRadius(inflated, Radius.circular(cutoutRadius)),
      );
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant TourSpotlightPainter oldDelegate) {
    return cutoutRect != oldDelegate.cutoutRect ||
        scrimColor != oldDelegate.scrimColor ||
        cutoutRadius != oldDelegate.cutoutRadius ||
        cutoutPadding != oldDelegate.cutoutPadding;
  }
}
