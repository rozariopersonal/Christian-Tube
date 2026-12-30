import 'package:flutter/widgets.dart';

/// Canonical motion durations and easing curves matching `tokens.css` and
/// `docs/design-system-spec.md`.
class AppMotion {
  AppMotion._();

  static const Duration instant = Duration(milliseconds: 80);
  static const Duration fast = Duration(milliseconds: 140);
  static const Duration normal = Duration(milliseconds: 220);
  static const Duration emphasis = Duration(milliseconds: 280);
  static const Duration sheetEnter = Duration(milliseconds: 320);
  static const Duration sheetExit = Duration(milliseconds: 240);
  static const Duration shimmer = Duration(milliseconds: 1300);

  static const Curve decelerate = Cubic(0.22, 1.0, 0.36, 1.0);
  static const Curve standard = Cubic(0.2, 0.0, 0.0, 1.0);
  static const Curve accelerate = Cubic(0.4, 0.0, 1.0, 1.0);

  /// Returns [Duration.zero] when the platform disables animations.
  static Duration resolve(BuildContext context, Duration duration) {
    if (MediaQuery.disableAnimationsOf(context)) {
      return Duration.zero;
    }
    return duration;
  }
}
