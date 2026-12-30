import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/analytics/analytics_service.dart';
import '../core/engines/active_engine.g.dart';
import '../core/layout/adaptivity.dart';
import '../core/layout/shell_back_handler.dart';
import '../core/services/bottom_bar_visibility_service.dart';
import '../core/services/user_sync_service.dart';
import '../features/user_items/services/user_item_sync_service.dart';
import '../features/articles/services/article_collections.dart';
import '../core/theme/app_tokens.dart';
import '../core/utils/app_version.dart';
import '../features/auth/auth_service.dart';
import '../features/shorts/players/shorts_player.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../features/update/update_service.dart';
import '../features/whats_new/screens/whats_new_screen.dart';
import '../features/whats_new/services/whats_new_preferences.dart';
import '../features/whats_new/services/whats_new_service.dart';
import '../features/update/services/update_preferences.dart';
import '../features/audio/controllers/audio_player_controller.dart';
import '../features/audio/models/playback_state.dart';
import '../features/audio/widgets/mini_audio_player.dart';
import '../features/bible/services/bible_audio_service.dart';
import '../features/feedback/widgets/floating_feedback_button.dart';
import '../features/watch/controllers/video_queue_controller.dart';
import '../features/watch/controllers/video_mini_player_controller.dart';
import '../features/watch/controllers/video_mini_player_policy.dart';
import '../features/watch/widgets/video_mini_player.dart';
import '../features/watch/widgets/video_queue_mini_bar.dart';
import '../shared/ui/sync_avatar_button.dart';

class MainLayoutScreen extends StatefulWidget {
  final Widget child;
  final AuthService authService;
  final VideoQueueController? videoQueueController;
  final bool? isWebOverride;
  const MainLayoutScreen({
    super.key,
    required this.child,
    required this.authService,
    this.videoQueueController,
    this.isWebOverride,
  });

  @override
  State<MainLayoutScreen> createState() => _MainLayoutScreenState();
}

class _MainLayoutScreenState extends State<MainLayoutScreen>
    with WidgetsBindingObserver {
  int _lastSelectedTabIndex = 0;

  VideoQueueController get _videoQueueController =>
      widget.videoQueueController ?? VideoQueueController.instance;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkAutoUpdate();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive) {
      AudioPlayerController.instance.flushPlayback();
    } else if (state == AppLifecycleState.resumed) {
      unawaited(
        widget.authService.proactiveRefreshIfNearExpiry().then((_) {
          unawaited(UserSyncService.instance.pullOnResume());
          unawaited(UserItemSyncService.instance.pullOnResume());
        }),
      );
    }
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      ArticleCollections.onBackground();
      AnalyticsService.instance.onAppPaused(deferFlush: true);
      unawaited(() async {
        try {
          await AudioPlayerController.instance.flushPlayback();
        } finally {
          try {
            await UserSyncService.instance.flushOutbox(includeDeferred: true);
          } finally {
            await AnalyticsService.instance.flush();
          }
        }
      }());
    }
    if (state == AppLifecycleState.resumed) {
      ArticleCollections.onResume();
      AnalyticsService.instance.onAppResumed();
    }
  }

  Future<void> _checkAutoUpdate() async {
    if (kDebugMode) return;
    // Wait for the root navigator and initial frame to settle
    await Future.delayed(const Duration(milliseconds: 1500));
    if (!mounted) return;
    var showedUpdateDialog = false;
    if (!kIsWeb) {
      try {
        final updateData = await UpdateService.checkForUpdate();
        if (updateData != null && updateData['mandatory'] != true) {
          final skipped = await UpdatePreferences.isSkipped(updateData['latestVersion'] as String);
          if (!skipped && mounted) {
            showedUpdateDialog = true;
            UpdateService.showUpdatePopup(context, updateData);
          }
        }
      } catch (_) {
        // Automatic checks must never interrupt the app.
      }
    }
    if (!showedUpdateDialog) {
      await _checkWhatsNew();
    }
  }

  Future<void> _checkWhatsNew() async {
    if (!mounted) return;
    try {
      final info = await PackageInfo.fromPlatform();
      final prefs = await SharedPreferences.getInstance();
      final wnPrefs = WhatsNewPreferences(prefs);
      final previous = wnPrefs.lastSeenVersion;
      final current = AppVersion.parse(info.version);
      final last = AppVersion.parse(previous);
      if (current == null) return;
      if (last == null) {
        await wnPrefs.markSeen(info.version);
        return;
      }
      if (current.compareTo(last) <= 0) return;
      final release = await WhatsNewService(prefs).fetchUpdates(
        previousVersion: previous!,
        currentVersion: info.version,
      );
      if (release == null || !mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => WhatsNewScreen(
            release: release,
            onContinue: () => Navigator.of(context).pop(),
            onAction: (action) {
              Navigator.of(context).pop();
              context.go(action.route);
            },
          ),
        ),
      );
      await wnPrefs.markSeen(info.version);
    } catch (_) {
      // Non-fatal: What's New must never block app startup.
    }
  }

  bool get _isBibleTabEnabled => true;

  bool get _isBooksTabEnabled => true;

  bool get _isAudioTabEnabled => true;

  int _getSelectedIndex(String currentPath) {
    // Build the destination paths in the same order they appear in the bar.
    final destinations = _destinationPaths();
    final normalizedPath = (currentPath.startsWith('/books') ||
            currentPath.startsWith('/articles') ||
            currentPath.startsWith('/songs'))
        ? '/library'
        : currentPath;
    for (var i = 0; i < destinations.length; i++) {
      final path = destinations[i];
      if (normalizedPath.startsWith(path)) {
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

    // Direct navigation using the same dynamic path list as the bar.
    final destinations = _destinationPaths();
    if (index < 0 || index >= destinations.length) return;
    final targetPath = destinations[index];
    if (targetPath == '/audio' || targetPath == '/library') {
      final router = GoRouter.of(context);
      final currentPath = GoRouterState.of(context).uri.path;
      if (currentPath != targetPath) {
        while (router.canPop()) {
          router.pop();
        }
      }
    }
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
    final theme = Theme.of(context);
    final isDark = context.isDark;
    final tokens = theme.extension<AppTokens>();
    final currentPath = GoRouterState.of(context).uri.path;
    final selectedIndex = _getSelectedIndex(currentPath);
    final isAudioPage = currentPath.startsWith('/audio');
    final isBiblePage = currentPath.startsWith('/bible');
    final isWatchRoute = currentPath.startsWith('/watch');

    return ShellBackHandler(
      path: currentPath,
      child: ListenableBuilder(
        listenable: Listenable.merge(
              [BottomBarVisibilityService.instance, widget.authService, VideoMiniPlayerController.instance]),
        builder: (context, _) {
          final service = BottomBarVisibilityService.instance;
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
            isWatchRoute: isWatchRoute,
            isWeb: kIsWeb,
          );

          final videoWatch = currentPath.startsWith('/watch/');
          final miniVisible = isVideoMiniPlayerEnabled(
                isWeb: widget.isWebOverride ?? kIsWeb,
              ) &&
              !videoWatch && !service.isShortPlaying &&
              !service.isReaderFullscreen && !service.isExplicitlyHidden;
          final hasMini = miniVisible && VideoMiniPlayerController.instance.session != null;

          Widget coordinate(Widget child) => VideoMiniPlayerCoordinator(
            visible: miniVisible,
            watchRoute: videoWatch,
            child: child,
          );

          switch (navMode) {
            case AppNavMode.bottomBar:
              // Keep the app bottom bar stationary on Bible so the docked
              // BibleBottomNav chapter navigator never shifts away on scroll.
              const isHidden = false;
              return coordinate(Scaffold(
                body: Stack(
                  fit: StackFit.expand,
                  children: [
                    widget.child,
                    const FloatingFeedbackButton(),
                  ],
                ),
                bottomNavigationBar: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (hasMini) const VideoMiniPlayerDock(),
                    if (!isWatchRoute && !hasMini)
                      VideoQueueMiniBar(controller: _videoQueueController),
                    _buildBottomBar(
                      isDark,
                      selectedIndex,
                      isAudioPage: isAudioPage,
                      isBiblePage: isBiblePage,
                      isHidden: isHidden,
                    ),
                  ],
                ),
              ));
            case AppNavMode.rail:
              return coordinate(Scaffold(
                body: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildNavigationRail(isDark, selectedIndex),
                    VerticalDivider(
                      width: 1,
                      thickness: 1,
                      color: tokens?.surfaceBorder ?? theme.dividerColor,
                    ),
                    Expanded(
                      child: Column(
                        children: [
                          Expanded(
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                widget.child,
                                const FloatingFeedbackButton(),
                              ],
                            ),
                          ),
                          if (hasMini) const VideoMiniPlayerDock(),
                          if (!isWatchRoute && !hasMini)
                            VideoQueueMiniBar(
                              controller: _videoQueueController,
                            ),
                          if (_isAudioTabEnabled && (isAudioPage || isBiblePage))
                            ListenableBuilder(
                              listenable: AudioPlayerController.instance,
                              builder: (context, _) {
                                final state =
                                    AudioPlayerController.instance.state;
                                if (_shouldShowMiniAudio(
                                  state,
                                  isAudioPage: isAudioPage,
                                  isBiblePage: isBiblePage,
                                )) {
                                  return MiniAudioPlayer(state: state);
                                }
                                return const SizedBox.shrink();
                              },
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ));
            case AppNavMode.hidden:
              final showHiddenAudioMini = _isAudioTabEnabled &&
                  (isAudioPage || isBiblePage) &&
                  !service.isShortPlaying &&
                  !service.isReaderFullscreen &&
                  !service.isExplicitlyHidden;
              return coordinate(Scaffold(
                body: widget.child,
                bottomNavigationBar: hasMini || showHiddenAudioMini
                    ? Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (hasMini)
                            const SafeArea(top: false, child: VideoMiniPlayerDock()),
                          if (showHiddenAudioMini && !hasMini)
                            ListenableBuilder(
                              listenable: AudioPlayerController.instance,
                              builder: (context, _) {
                                final state = AudioPlayerController.instance.state;
                                if (_shouldShowMiniAudio(
                                  state,
                                  isAudioPage: isAudioPage,
                                  isBiblePage: isBiblePage,
                                )) {
                                  return SafeArea(
                                    top: false,
                                    child: MiniAudioPlayer(state: state),
                                  );
                                }
                                return const SizedBox.shrink();
                              },
                            ),
                        ],
                      )
                    : null,
              ));
          }
        },
      ),
    );
  }

  bool _shouldShowMiniAudio(
    AudioPlayerState state, {
    required bool isAudioPage,
    required bool isBiblePage,
  }) {
    if (!_isAudioTabEnabled || !state.isMiniPlayerVisible || !state.hasTrack) {
      return false;
    }
    if (isAudioPage) return true;
    if (isBiblePage && BibleAudioService.isBibleAudioTrack(state.currentTrack)) {
      return true;
    }
    return false;
  }

  Widget _buildBottomBar(
    bool isDark,
    int selectedIndex, {
    bool isAudioPage = false,
    bool isBiblePage = false,
    bool isHidden = false,
  }) {
    final tokens = Theme.of(context).extension<AppTokens>() ??
        (isDark ? AppTokens.dark : AppTokens.light);
    return ListenableBuilder(
      listenable: AudioPlayerController.instance,
      builder: (context, _) {
        final state = AudioPlayerController.instance.state;
        final hasMiniAudio = _shouldShowMiniAudio(
          state,
          isAudioPage: isAudioPage,
          isBiblePage: isBiblePage,
        );

        final bottomPadding = MediaQuery.paddingOf(context).bottom;
        final barHeight = 64.0 +
            (hasMiniAudio ? kMiniAudioPlayerHeight : 0.0) +
            bottomPadding;

        final barContent = Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (hasMiniAudio)
              MiniAudioPlayer(state: state),
            DecoratedBox(
              decoration: BoxDecoration(
                color: tokens.surface,
                border: Border(top: BorderSide(color: tokens.surfaceBorder)),
              ),
              child: NavigationBarTheme(
                data: NavigationBarThemeData(
                  height: 64,
                  backgroundColor: tokens.surface,
                  indicatorColor: tokens.accentSoft,
                  indicatorShape: const StadiumBorder(),
                  labelTextStyle: WidgetStateProperty.resolveWith((states) {
                    final isSelected = states.contains(WidgetState.selected);
                    return TextStyle(
                      fontSize: 11,
                      fontWeight:
                          isSelected ? FontWeight.bold : FontWeight.normal,
                      color: isSelected ? tokens.accentText : tokens.onSurfaceMuted,
                    );
                  }),
                  iconTheme: WidgetStateProperty.resolveWith((states) {
                    final isSelected = states.contains(WidgetState.selected);
                    return IconThemeData(
                      size: 24,
                      color: isSelected ? tokens.accentText : tokens.onSurfaceMuted,
                    );
                  }),
                ),
                child: NavigationBar(
                  selectedIndex: selectedIndex,
                  backgroundColor: tokens.surface,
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
            ),
          ],
        );

        final targetHeight = isHidden ? bottomPadding : barHeight;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 250),
          curve: Curves.fastOutSlowIn,
          height: targetHeight,
          color: tokens.surface,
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
      },
    );
  }

  Widget _buildNavigationRail(bool isDark, int selectedIndex) {
    final tokens = Theme.of(context).extension<AppTokens>() ??
        (isDark ? AppTokens.dark : AppTokens.light);
    final selectedColor = tokens.accentText;
    final unselectedColor = tokens.onSurfaceMuted;
    final indicator = tokens.accentSoft;

    return NavigationRail(
      backgroundColor: tokens.surface,
      selectedIndex: selectedIndex,
      onDestinationSelected: _onTabSelected,
      labelType: NavigationRailLabelType.all,
      minWidth: 76,
      indicatorColor: indicator,
      indicatorShape: const StadiumBorder(),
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
            child: SyncAvatarButton(
              authService: widget.authService,
            ),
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
