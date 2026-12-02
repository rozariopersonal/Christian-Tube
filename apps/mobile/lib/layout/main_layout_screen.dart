import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/engines/active_engine.g.dart';
import '../core/layout/adaptivity.dart';
import '../core/layout/shell_back_handler.dart';
import '../core/navigation/navigation_history_service.dart';
import '../core/services/bottom_bar_visibility_service.dart';
import '../core/services/user_sync_service.dart';
import '../features/user_items/services/user_item_sync_service.dart';
import '../core/theme/app_tokens.dart';
import '../core/config/app_config.dart';
import '../features/auth/auth_service.dart';
import '../features/shorts/players/shorts_player.dart';
import '../features/update/update_service.dart';
import '../features/update/services/update_preferences.dart';
import '../features/audio/controllers/audio_navigation_playback_controller.dart';
import '../features/audio/controllers/audio_player_controller.dart';
import '../features/audio/models/playback_state.dart';
import '../features/audio/widgets/full_audio_player_sheet.dart';
import '../features/audio/widgets/mini_audio_player.dart';
import '../features/feedback/widgets/floating_feedback_button.dart';
import '../shared/ui/sync_avatar_button.dart';

class MainLayoutScreen extends StatefulWidget {
  final Widget child;
  final AuthService authService;
  const MainLayoutScreen({
    super.key,
    required this.child,
    required this.authService,
  });

  @override
  State<MainLayoutScreen> createState() => _MainLayoutScreenState();
}

class _MainLayoutScreenState extends State<MainLayoutScreen>
    with WidgetsBindingObserver {
  int _lastSelectedTabIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AudioNavigationPlaybackController.instance.startObservingLifecycle();
    _checkAutoUpdate();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      AudioNavigationPlaybackController.instance.attachRouter(router);
    }
  }

  @override
  void dispose() {
    AudioNavigationPlaybackController.instance.detachRouter();
    AudioNavigationPlaybackController.instance.stopObservingLifecycle();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.detached) {
      AudioPlayerController.instance.flushPlayback();
    } else if (state == AppLifecycleState.resumed) {
      unawaited(
        widget.authService.proactiveRefreshIfNearExpiry().then((_) {
          AudioPlayerController.instance.syncWithCloud();
          unawaited(UserSyncService.instance.pullAndFlush());
          unawaited(UserItemSyncService.instance.pullAndPush());
        }),
      );
    }
  }

  Future<void> _checkAutoUpdate() async {
    if (kIsWeb || kDebugMode) return;
    // Wait for the root navigator and initial frame to settle
    await Future.delayed(const Duration(milliseconds: 1500));
    if (!mounted) return;
    try {
      final updateData = await UpdateService.checkForUpdate();
      if (updateData == null) return;
      final skipped = await UpdatePreferences.isSkipped(
        updateData['latestVersion'] as String,
      );
      if (!skipped && mounted) {
        UpdateService.showUpdatePopup(context, updateData);
      }
    } catch (_) {
      // Automatic checks must never interrupt the app.
    }
  }

  bool get _isBibleTabEnabled {
    return AppConfig.instanceId != 'centum_academy';
  }

  bool get _isBooksTabEnabled {
    return AppConfig.instanceId != 'centum_academy';
  }

  bool get _isAudioTabEnabled {
    return AppConfig.instanceId != 'centum_academy';
  }

  bool _isAudioRoute(String path) =>
      path == '/audio' || path.startsWith('/audio/');

  /// Evaluates the global Mini-Player visibility matrix:
  /// - Visible across ALL tabs and non-fullscreen sub-pages whenever an
  ///   active/restored non-dismissed session exists.
  /// - Hidden on Active Short, Watch Video (`/watch/...`), Fullscreen Reader,
  ///   explicitly hidden overlays, and while the Now Playing sheet is open.
  bool _canShowMiniPlayer({
    required AudioPlayerState audioState,
    required BottomBarVisibilityService visibilityService,
    required String currentPath,
    required bool isNowPlayingOpen,
  }) {
    if (!_isAudioTabEnabled) return false;
    if (!audioState.isMiniPlayerVisible ||
        !audioState.hasTrack ||
        audioState.isSessionDismissed) {
      return false;
    }
    if (isNowPlayingOpen) return false;
    if (visibilityService.isShortPlaying) return false;
    if (visibilityService.isReaderFullscreen) return false;
    if (visibilityService.isExplicitlyHidden) return false;
    if (currentPath.startsWith('/watch')) return false;
    return true;
  }

  int _getSelectedIndex(String currentPath) {
    final destinations = _destinationPaths();
    for (var i = 0; i < destinations.length; i++) {
      final path = destinations[i];
      if (currentPath.startsWith(path)) {
        _lastSelectedTabIndex = i;
        break;
      }
    }
    return _lastSelectedTabIndex;
  }

  /// The route path each tab index navigates to, in bar order.
  List<String> _destinationPaths() {
    return [
      '/feed',
      '/shorts',
      if (_isBibleTabEnabled) '/bible',
      if (_isBooksTabEnabled) '/library',
      if (kMicroFeedEnabled) '/words',
      if (_isAudioTabEnabled) '/audio' else '/profile',
    ];
  }

  void _onTabSelected(int index) {
    BottomBarVisibilityService.instance.resetBibleNav();
    if (index != 1) {
      stopAllPlatformShorts();
    }

    if (index == 1 && _lastSelectedTabIndex == 1) {
      BottomBarVisibilityService.instance.requestShortsReset();
      return;
    }

    // Always reset the Words feed to a new random list when navigated
    final wordsIndex = _destinationPaths().indexOf('/words');
    if (wordsIndex != -1 && index == wordsIndex) {
      BottomBarVisibilityService.instance.requestWordsReset();
    }

    final destinations = _destinationPaths();
    if (index < 0 || index >= destinations.length) return;
    final targetPath = destinations[index];
    NavigationHistoryService.instance.recordTab(targetPath);
    context.go(targetPath);
  }

  List<_NavSpec> _destinations(BuildContext context) {
    return [
      const _NavSpec(
        label: 'Videos',
        icon: Icons.home_outlined,
        selectedIcon: Icons.home_filled,
      ),
      const _NavSpec(
        label: 'Shorts',
        icon: Icons.bolt_outlined,
        selectedIcon: Icons.bolt,
      ),
      if (_isBibleTabEnabled)
        const _NavSpec(
          label: 'Bible',
          icon: Icons.menu_book_outlined,
          selectedIcon: Icons.menu_book,
        ),
      if (_isBooksTabEnabled)
        const _NavSpec(
          label: 'Library',
          icon: Icons.local_library_outlined,
          selectedIcon: Icons.local_library,
        ),
      if (kMicroFeedEnabled)
        const _NavSpec(
          label: 'Words',
          icon: Icons.auto_awesome_outlined,
          selectedIcon: Icons.auto_awesome,
        ),
      if (_isAudioTabEnabled)
        const _NavSpec(
          label: 'Audio',
          icon: Icons.headphones_outlined,
          selectedIcon: Icons.headphones,
        )
      else
        const _NavSpec(
          label: 'You',
          icon: Icons.account_circle_outlined,
          selectedIcon: Icons.account_circle,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final currentPath = GoRouterState.of(context).uri.path;
    final router = GoRouter.of(context);
    final hasPushedRoute = router.canPop() ||
        router.routerDelegate.currentConfiguration.matches
            .any((m) => m is ShellRouteMatch && m.matches.length > 1);
    if (kRootTabs.contains(currentPath) && !hasPushedRoute) {
      NavigationHistoryService.instance.recordTab(currentPath);
    }
    final selectedIndex = _getSelectedIndex(currentPath);
    final isAudioRoute = _isAudioRoute(currentPath);

    return ShellBackHandler(
      path: currentPath,
      child: ListenableBuilder(
        listenable: Listenable.merge([
          BottomBarVisibilityService.instance,
          widget.authService,
          AudioPlayerController.instance,
          FullAudioPlayerSheet.isOpenNotifier,
        ]),
        builder: (context, _) {
          final service = BottomBarVisibilityService.instance;
          final audioState = AudioPlayerController.instance.state;
          final isNowPlayingOpen = FullAudioPlayerSheet.isOpenNotifier.value;
          final showMiniPlayer = _canShowMiniPlayer(
            audioState: audioState,
            visibilityService: service,
            currentPath: currentPath,
            isNowPlayingOpen: isNowPlayingOpen,
          );

          final size = MediaQuery.sizeOf(context);
          final isLandscape =
              MediaQuery.orientationOf(context) == Orientation.landscape;
          final navMode = resolveNavMode(
            width: size.width,
            isLandscape: isLandscape,
            isShortPlaying: service.isShortPlaying,
            isReaderFullscreen: service.isReaderFullscreen,
            isExplicitlyHidden: service.isExplicitlyHidden,
            currentPath: currentPath,
            isWatchRoute: currentPath.startsWith('/watch'),
            isWeb: kIsWeb,
          );

          switch (navMode) {
            case AppNavMode.bottomBar:
              final isBiblePage = currentPath.startsWith('/bible');
              final isHidden = isBiblePage && service.isBibleNavHidden;
              return Scaffold(
                body: Stack(
                  fit: StackFit.expand,
                  children: [
                    widget.child,
                    if (!isAudioRoute) const FloatingFeedbackButton(),
                  ],
                ),
                bottomNavigationBar: _buildBottomBar(
                  selectedIndex,
                  audioState: audioState,
                  showMiniPlayer: showMiniPlayer,
                  isHidden: isHidden,
                ),
              );
            case AppNavMode.rail:
              return Scaffold(
                body: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildNavigationRail(selectedIndex),
                    VerticalDivider(
                      width: 1,
                      thickness: 1,
                      color: tokens.surfaceBorder,
                    ),
                    Expanded(
                      child: Column(
                        children: [
                          Expanded(
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                widget.child,
                                if (!isAudioRoute)
                                  const FloatingFeedbackButton(),
                              ],
                            ),
                          ),
                          if (showMiniPlayer)
                            MiniAudioPlayer(state: audioState),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            case AppNavMode.hidden:
              return Scaffold(
                body: widget.child,
                bottomNavigationBar: showMiniPlayer
                    ? ColoredBox(
                        color: tokens.surfaceElevated,
                        child: SafeArea(
                          top: false,
                          child: MiniAudioPlayer(state: audioState),
                        ),
                      )
                    : null,
              );
          }
        },
      ),
    );
  }

  Widget _buildBottomBar(
    int selectedIndex, {
    required AudioPlayerState audioState,
    required bool showMiniPlayer,
    bool isHidden = false,
  }) {
    final tokens = context.tokens;
    final bottomPadding = MediaQuery.paddingOf(context).bottom;
    final barHeight = 60.0 +
        (showMiniPlayer ? kMiniAudioPlayerHeight : 0.0) +
        bottomPadding;

    final barContent = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (showMiniPlayer) MiniAudioPlayer(state: audioState),
        NavigationBarTheme(
          data: NavigationBarThemeData(
            height: 60,
            indicatorColor: tokens.background.withValues(alpha: 0),
            labelTextStyle: WidgetStateProperty.resolveWith((states) {
              final isSelected = states.contains(WidgetState.selected);
              return TextStyle(
                fontSize: 11,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                color: isSelected ? context.primary : tokens.onSurfaceMuted,
              );
            }),
            iconTheme: WidgetStateProperty.resolveWith((states) {
              final isSelected = states.contains(WidgetState.selected);
              return IconThemeData(
                size: 24,
                color: isSelected ? context.primary : tokens.onSurfaceMuted,
              );
            }),
          ),
          child: NavigationBar(
            selectedIndex: selectedIndex,
            backgroundColor: tokens.background,
            elevation: 0,
            onDestinationSelected: _onTabSelected,
            destinations: _destinations(context)
                .map(
                  (d) => NavigationDestination(
                    icon: Semantics(
                      identifier: 'tab_${d.label}',
                      child: Icon(d.icon),
                    ),
                    selectedIcon: Semantics(
                      identifier: 'tab_${d.label}',
                      child: Icon(d.selectedIcon),
                    ),
                    label: d.label,
                  ),
                )
                .toList(),
          ),
        ),
      ],
    );

    final targetHeight = isHidden ? bottomPadding : barHeight;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 250),
      curve: Curves.fastOutSlowIn,
      height: targetHeight,
      color: tokens.background,
      child: ClipRect(
        child: OverflowBox(
          alignment: Alignment.bottomCenter,
          minHeight: 0,
          maxHeight: barHeight,
          child: AnimatedSlide(
            duration: const Duration(milliseconds: 250),
            curve: Curves.fastOutSlowIn,
            offset: isHidden ? const Offset(0, 1) : Offset.zero,
            child: IgnorePointer(
              ignoring: isHidden,
              child: barContent,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildNavigationRail(int selectedIndex) {
    final tokens = context.tokens;
    final selectedColor = context.primary;
    final unselectedColor = tokens.onSurfaceMuted;
    final indicator = context.primary.withValues(alpha: 0.12);

    return NavigationRail(
      backgroundColor: tokens.background,
      selectedIndex: selectedIndex,
      onDestinationSelected: _onTabSelected,
      labelType: NavigationRailLabelType.all,
      minWidth: 76,
      indicatorColor: indicator,
      selectedIconTheme: IconThemeData(color: selectedColor),
      unselectedIconTheme: IconThemeData(color: unselectedColor),
      selectedLabelTextStyle: TextStyle(
        fontSize: 11,
        fontWeight: FontWeight.bold,
        color: selectedColor,
      ),
      unselectedLabelTextStyle: TextStyle(
        fontSize: 11,
        color: unselectedColor,
      ),
      destinations: _destinations(context)
          .map(
            (d) => NavigationRailDestination(
              icon: Semantics(
                identifier: 'tab_${d.label}',
                child: Icon(d.icon),
              ),
              selectedIcon: Semantics(
                identifier: 'tab_${d.label}',
                child: Icon(d.selectedIcon),
              ),
              label: Text(d.label),
            ),
          )
          .toList(),
      trailing: Expanded(
        child: Align(
          alignment: Alignment.bottomCenter,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: SyncAvatarButton(authService: widget.authService),
          ),
        ),
      ),
    );
  }
}

class _NavSpec {
  final String label;
  final IconData icon;
  final IconData selectedIcon;

  const _NavSpec({
    required this.label,
    required this.icon,
    required this.selectedIcon,
  });
}
