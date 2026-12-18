import 'package:flutter/painting.dart';

/// Returns a foreground color (white or dark) that contrasts well with [bg].
Color contrastColor(Color bg) {
  return bg.computeLuminance() > 0.45
      ? const Color(0xDE000000) // black87
      : const Color(0xFFFFFFFF);
}

/// WCAG contrast for two opaque colors.
double colorContrastRatio(Color first, Color second) {
  final a = first.computeLuminance();
  final b = second.computeLuminance();
  return a > b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

/// Choose the foreground that is most visible on a color swatch.
Color contrastingForeground(Color background, Color dark, Color light) =>
    colorContrastRatio(background, dark) >=
            colorContrastRatio(background, light)
        ? dark
        : light;

/// Adjust an outline toward the surface foreground until it is visible
/// against both the surface and the tinted selection fill.
Color accessibleSelectionOutline(
  Color color, {
  required Color surface,
  required Color foreground,
}) {
  final tint = Color.alphaBlend(color.withValues(alpha: 0.12), surface);
  final endpoint = Color.alphaBlend(foreground, surface);
  for (var step = 0; step <= 20; step++) {
    final candidate = Color.lerp(color, endpoint, step / 20)!;
    if (colorContrastRatio(candidate, surface) >= 3 &&
        colorContrastRatio(candidate, tint) >= 3) {
      return candidate;
    }
  }
  return endpoint;
}
