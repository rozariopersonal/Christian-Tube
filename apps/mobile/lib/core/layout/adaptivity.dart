import 'package:flutter/widgets.dart';

/// Material 3 WindowSizeClass-derived size classes.
///
/// This is the single source of truth for responsive behavior. Widgets must
/// resolve the size class through [ScreenClass.of] and **must not** inline
/// breakpoint comparisons (`MediaQuery.width > 900 ? ...`).
enum ScreenClass {
  /// Width `< 600` — phones portrait.
  compact,

  /// Width `600 – 839` — small tablets, large phones landscape.
  medium,

  /// Width `>= 840` — tablets, web, desktop windows.
  expanded;

  bool get isCompact => this == ScreenClass.compact;

  bool get isMediumOrExpanded => !isCompact;

  static ScreenClass of(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    return ofWidth(width);
  }

  /// Pure width mapping so tests can exercise it without a widget tree.
  static ScreenClass ofWidth(double width) {
    if (width < 600) return ScreenClass.compact;
    if (width < 840) return ScreenClass.medium;
    return ScreenClass.expanded;
  }
}

/// Preferred grid column counts for content whose tiles adapt to the screen
/// class (e.g. the video feed). Content with a strict min tile width should
/// use [minTileExtent] with `SliverGridDelegateWithMaxCrossAxisExtent` instead.
int gridColumnsFor(BuildContext context, {int compact = 1, int medium = 2, int expanded = 3}) {
  switch (ScreenClass.of(context)) {
    case ScreenClass.compact:
      return compact;
    case ScreenClass.medium:
      return medium;
    case ScreenClass.expanded:
      return expanded;
  }
}

/// Whether an `AppBar` should collapse trailing actions into an overflow
/// `PopupMenuButton` to avoid overflow at the app's narrowest supported width
/// (see Responsive & Adaptive UI Standard, rule 7).
///
/// Pure by width so tests can exercise it without a widget tree.
bool needsCollapsedActions(double width) => width < 360;

/// Recommended minimum tile widths (dp) for shared grid content.
class GridExtents {
  GridExtents._();

  /// Shorts / micro-feed tiles.
  static const double shorts = 150;

  /// Books catalog cover tiles.
  static const double books = 150;

  /// Audio library series tiles.
  static const double audio = 170;

  /// Channel directory cards.
  static const double channels = 300;

  /// Video feed grid cards on `medium`+ screens.
  static const double feed = 320;

  /// Bible manager catalog tiles.
  static const double bibleManager = 340;
}

/// Top-level root tab paths that display the shell bottom navigation bar on compact screens.
const Set<String> kRootTabs = {
  '/feed',
  '/shorts',
  '/bible',
  '/library',
  '/audio',
  '/profile',
  '/words',
};

/// Navigation shell mode for the current window.
enum AppNavMode {
  /// Bottom `NavigationBar` — `compact` portrait.
  bottomBar,

  /// Left `NavigationRail` — `medium`/`expanded`.
  rail,

  /// No shell navigation (fullscreen media, overlay surfaces).
  hidden,
}

/// Pure decision logic for which shell navigation to show.
///
/// - `compact` portrait keeps the bottom bar for root tabs; sub-pages hide the
///   bottom bar to maximize screen real estate and reading/viewing immersion.
/// - `compact` landscape shows the rail on root tabs so navigation stays reachable.
/// - `medium`/`expanded` always use a rail, except during fullscreen media
///   (shorts playing, the landscape watch player on non-web platforms, or an
///   explicitly fullscreen reader).
/// - Explicit hides always suppress navigation.
AppNavMode resolveNavMode({
  required double width,
  required bool isLandscape,
  required bool isShortPlaying,
  bool isReaderFullscreen = false,
  required bool isExplicitlyHidden,
  String? currentPath,
  bool isWatchRoute = false,
  required bool isWeb,
}) {
  if (isExplicitlyHidden || isShortPlaying || isReaderFullscreen) {
    return AppNavMode.hidden;
  }
  final isCompact = width < 600;
  final isWatch = isWatchRoute || (currentPath?.startsWith('/watch') ?? false);
  if (isCompact) {
    if (currentPath != null) {
      if (!kRootTabs.contains(currentPath)) {
        return AppNavMode.hidden;
      }
    } else if (isWatch) {
      return AppNavMode.hidden;
    }
    return isLandscape ? AppNavMode.rail : AppNavMode.bottomBar;
  }
  final fullscreenMedia = !isWeb && isLandscape && isWatch;
  return fullscreenMedia ? AppNavMode.hidden : AppNavMode.rail;
}
