import 'dart:async' show unawaited;
import 'package:flutter/foundation.dart' show debugPrint, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:just_audio_background/just_audio_background.dart';
import 'core/api/release_revision.dart';
import 'core/config/app_config.dart';
import 'core/engines/active_engine.g.dart';
import 'core/link/deep_link_controller.dart';
import 'core/link/share_intent_controller.dart';
import 'core/link/share_intent_parser.dart';
import 'core/link/widgets/share_youtube_dialog.dart';
import 'core/models/playlist.dart';
import 'core/models/short.dart';
import 'core/models/video.dart';
import 'core/models/watch_plan.dart';
import 'core/services/notification_service.dart';
import 'core/services/user_push_service.dart';
import 'core/theme/app_tokens.dart';
import 'core/theme/theme_service.dart';
import 'core/web/url_strategy.dart'
    if (dart.library.html) 'core/web/url_strategy_web.dart';
import 'features/auth/auth_service.dart';
import 'features/channels/channel_service.dart';
import 'features/channels/channels_screen.dart';
import 'features/curated/screens/curated_video_detail_page.dart';
import 'features/curated/screens/curated_videos_page.dart';
import 'features/curated/screens/group_editor_page.dart';
import 'features/curated/screens/submit_video_page.dart';
import 'features/engines/scripture/screens/saved_scriptures_screen.dart';
import 'features/engines/scripture/screens/scripture_screensaver_app.dart';
import 'features/feed/video_feed_screen.dart';
import 'features/history/history_screen.dart';
import 'features/micro_feed/micro_feed_screen.dart';
import 'features/playlists/screens/playlist_detail_screen.dart';
import 'features/playlists/screens/playlists_screen.dart';
import 'features/playlists/screens/watch_later_screen.dart';
import 'features/playlists/services/playlist_service.dart';
import 'features/playlists/services/watch_later_service.dart';
import 'features/profile/admin_users_screen.dart';
import 'features/admin/screens/audio_processor_report_screen.dart';
import 'features/admin/services/admin_audio_route_guard.dart';
import 'features/admin/services/admin_audio_background_coordinator.dart';
import 'features/admin/services/admin_fcm_service.dart';
import 'features/admin/services/admin_pending_requests_service.dart';
import 'features/profile/profile_screen.dart';
import 'features/profile/settings_screen.dart';
import 'features/profile/subscriptions_screen.dart';
import 'features/profile/user_service.dart';
import 'features/onboarding/screens/onboarding_screen.dart';
import 'core/navigation/app_page_transitions.dart';
import 'core/navigation/navigation_history_service.dart';
import 'core/services/user_preference_service.dart';
import 'features/search/models/video_search_models.dart';
import 'features/search/search_screen.dart';
import 'features/shorts/shorts_feed_screen.dart';
import 'features/user_items/services/user_item_sync_service.dart';
import 'features/watch/video_player_screen.dart';
import 'features/watch_plans/watch_plan_detail_screen.dart';
import 'features/watch_plans/watch_plans_screen.dart';
import 'features/bible/screens/bible_screen.dart';
import 'features/bible/screens/bible_search_screen.dart';
import 'features/bible/services/bible_passage_navigator.dart';
import 'features/books/screens/books_catalog_screen.dart';
import 'features/books/screens/book_reader_screen.dart';
import 'shared/services/library_languages_controller.dart';
import 'features/downloads/models/download_category.dart';
import 'features/downloads/screens/downloads_manager_screen.dart';
import 'features/library/screens/library_screen.dart';
import 'features/audio/controllers/audio_library_controller.dart';
import 'features/audio/screens/audio_library_screen.dart';
import 'features/audio/screens/audio_section_screen.dart';
import 'features/audio/screens/audio_series_screen.dart';
import 'features/audio/models/audio_series.dart';
import 'features/articles/screens/article_browser_screen.dart';
import 'features/articles/screens/article_reader_screen.dart';
import 'features/songs/models/song.dart';
import 'core/database/database_init.dart';
import 'core/services/lockscreen_word_feed_service.dart';
import 'core/services/lockscreen_screensaver_service.dart';
import 'shared/services/note_service.dart';
import 'features/songs/screens/song_reader_screen.dart';
import 'features/songs/screens/songs_library_screen.dart';
import 'l10n/app_localizations.dart';
import 'layout/main_layout_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!kIsWeb) {
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  }
  initPlatformDatabases();
  // Web: use clean path-based URLs (no '#') so shared links like
  // /watch/<id> resolve to real routes in the browser, Android App Links
  // match the same paths, and the OG function can serve preview meta.
  // (Conditional import keeps web-only code out of native builds.)
  configureUrlStrategy();
  await AppConfig.initialize();

  // Seed cached dataset revision from prefs immediately, then refresh from
  // the live manifest in the background so startup never blocks on network IO.
  await ReleaseRevision.loadCached();
  unawaited(ReleaseRevision.load());
  await UserPreferenceService().initialize();

  // Run secondary initializations in background to eliminate startup blank screen
  NotificationService().initialize().catchError((e) => debugPrint('Notification init error: $e'));
  LockScreenWordFeedService.instance.initialize().catchError((e) => debugPrint('LockScreenWordFeedService init error: $e'));
  LockScreenScreensaverService.instance.initialize().catchError((e) => debugPrint('LockScreenScreensaverService init error: $e'));
  NoteService.instance.initialize().catchError((e) => debugPrint('NoteService init error: $e'));
  WatchLaterService.instance.init().catchError((e) => debugPrint('WatchLaterService init error: $e'));
  PlaylistService.instance.init().catchError((e) => debugPrint('PlaylistService init error: $e'));
  if (kMicroFeedEnabled) {
    try {
      final engine = createActiveFeedEngine();
      engine?.initialize().catchError((e) => debugPrint('Engine init error: $e'));
    } catch (_) {}
  }

  // Native: initialize background audio playback without blocking the first
  // Flutter frame so slow AudioService binding cannot hold the white splash.
  if (!kIsWeb) {
    unawaited(
      JustAudioBackground.init(
        androidNotificationChannelId: 'org.rozario.christiantube.mobile.channel.audio',
        androidNotificationChannelName: 'Audio playback',
        androidNotificationOngoing: true,
        androidNotificationIcon: 'mipmap/ic_launcher',
      ).timeout(const Duration(seconds: 3)).catchError((Object e) {
        debugPrint('JustAudioBackground init warning: $e');
      }),
    );
  }

  runApp(const ChristianApp());
}

/// Dedicated Dart entrypoint invoked by Android's `WordFeedDreamService`
/// (OS Screen Saver). Keeps initialization lightweight and skips audio/deep-link
/// background services.
@pragma('vm:entry-point')
Future<void> screensaverMain() async {
  WidgetsFlutterBinding.ensureInitialized();
  initPlatformDatabases();
  await AppConfig.initialize();
  await ReleaseRevision.loadCached();
  unawaited(ReleaseRevision.load());
  await UserPreferenceService().initialize();
  runApp(const ScriptureScreensaverApp());
}

class ChristianApp extends StatefulWidget {
  const ChristianApp({super.key});

  @override
  State<ChristianApp> createState() => _ChristianAppState();
}

class _ChristianAppState extends State<ChristianApp> {
  final ThemeService _themeService = ThemeService();
  final AuthService _authService = AuthService();
  final UserService _userService = UserService();
  final ChannelService _channelService = ChannelService();
  final UserPreferenceService _preferenceService = UserPreferenceService();
  bool _wasAdmin = false;

  final GlobalKey<NavigatorState> _rootNavigatorKey = GlobalKey<NavigatorState>();
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    _userService.fetchUserData();
    // Re-home device-local highlights/bookmarks/notes into the user tier and
    // sync with the backend when an account signs in or a cached session loads.
    UserItemSyncService.instance.attachTo(_authService);
    _channelService.attachToAuth(_authService);

    final defaultRoute = _preferenceService.defaultRoutePath;
    final initialLoc =
        _preferenceService.hasCompletedOnboarding ? defaultRoute : '/onboarding';
    if (_preferenceService.hasCompletedOnboarding) {
      NavigationHistoryService.instance.setInitialTab(defaultRoute);
    }

    _router = GoRouter(
      navigatorKey: _rootNavigatorKey,
      initialLocation: initialLoc,
      redirect: (context, state) {
        if (state.matchedLocation == '/' || state.matchedLocation.isEmpty) {
          return _preferenceService.hasCompletedOnboarding
              ? _preferenceService.defaultRoutePath
              : '/onboarding';
        }
        return null;
      },
      errorBuilder: (context, state) => const _NotFoundScreen(),
      routes: [
        GoRoute(
          path: '/onboarding',
          builder: (context, state) => OnboardingScreen(
            authService: _authService,
            themeService: _themeService,
          ),
        ),
        ShellRoute(
          builder: (context, state, child) {
            return MainLayoutScreen(authService: _authService, child: child);
          },
          routes: [
            GoRoute(
              path: '/feed',
              builder: (context, state) => VideoFeedScreen(authService: _authService),
            ),
            GoRoute(
              path: '/shorts',
              builder: (context, state) {
                final extraMap = state.extra is Map<String, dynamic>
                    ? state.extra as Map<String, dynamic>
                    : null;
                final shortId = state.uri.queryParameters['id'] ??
                    state.uri.queryParameters['videoId'] ??
                    extraMap?['shortId'] as String?;
                final initialIndex = extraMap?['initialIndex'] as int?;
                final rawShorts = extraMap?['initialShorts'];
                final initialShorts = rawShorts is List<Short>
                    ? rawShorts
                    : (rawShorts is List
                        ? rawShorts.whereType<Short>().toList(growable: false)
                        : null);
                return ShortsFeedScreen(
                  authService: _authService,
                  channelService: _channelService,
                  initialShortId: shortId,
                  initialIndex: initialIndex,
                  initialShorts: initialShorts,
                );
              },
            ),
            GoRoute(
              path: '/bible',
              builder: (context, state) {
                // Bible is only available for christian_tube, not centum_academy
                if (AppConfig.instanceId == 'centum_academy') {
                  return const Scaffold(
                    body: Center(
                      child: Text('Bible not available for this instance'),
                    ),
                  );
                }
                final qp = state.uri.queryParameters;
                final extra = state.extra as Map<String, dynamic>?;
                return BibleScreen(
                  initialVersionId: qp['version'] ?? extra?['version'] as String?,
                  initialBook: qp['book'] ?? extra?['book'] as String?,
                  initialChapter: int.tryParse(qp['chapter'] ?? '') ??
                      (extra?['chapter'] as int?) ??
                      1,
                  initialVerse: int.tryParse(qp['verse'] ?? '') ??
                      (extra?['verse'] as int?) ??
                      1,
                );
              },
            ),
            GoRoute(
              path: '/bible/search',
              builder: (context, state) {
                if (AppConfig.instanceId == 'centum_academy') {
                  return const Scaffold(
                    body: Center(
                      child: Text('Bible not available for this instance'),
                    ),
                  );
                }
                final qp = state.uri.queryParameters;
                final extra = state.extra as Map<String, dynamic>?;
                return BibleSearchScreen(
                  initialQuery: qp['q'] ?? extra?['q'] as String?,
                  versionId: qp['version'] ?? extra?['version'] as String?,
                  currentBook: qp['book'] ?? extra?['book'] as String?,
                  popWithResult: extra?['popWithResult'] == true,
                );
              },
            ),
            if (kMicroFeedEnabled)
              GoRoute(
                path: '/words',
                builder: (context, state) {
                  final engine = createActiveFeedEngine();
                  return engine != null
                      ? MicroFeedScreen(engine: engine)
                      : const SizedBox.shrink();
                },
              ),
            GoRoute(
              path: '/channels',
              builder: (context, state) => ChannelsScreen(
                initialTab: state.uri.queryParameters['tab'],
                initialRequestKind: state.uri.queryParameters['kind'],
              ),
            ),
            GoRoute(
              path: '/curated-videos',
              builder: (context, state) => CuratedVideosPage(
                initialKind: state.uri.queryParameters['kind'],
              ),
            ),
            GoRoute(
              path: '/curated-videos/:id',
              builder: (context, state) => CuratedVideoDetailPage(
                videoId: state.pathParameters['id'] ?? '',
                initialVideo: state.extra is Video ? state.extra as Video : null,
                args: state.extra is CuratedVideoDetailArgs
                    ? state.extra as CuratedVideoDetailArgs
                    : null,
              ),
            ),
            GoRoute(
              path: '/submit-video',
              builder: (context, state) => SubmitVideoPage(
                initialKind: state.uri.queryParameters['kind'],
              ),
            ),
            GoRoute(
              path: '/request-video',
              builder: (context, state) => SubmitVideoPage(
                initialKind: state.uri.queryParameters['kind'],
              ),
            ),
            GoRoute(
              path: '/video-groups/edit',
              builder: (context, state) => GroupEditorPage(
                initialGroupId: state.uri.queryParameters['id'],
              ),
            ),
            GoRoute(
              path: '/library',
              builder: (context, state) => const LibraryScreen(),
            ),
            GoRoute(
              path: '/books',
              builder: (context, state) => BooksCatalogScreen(
                langController:
                    LibraryLanguagesController.fromRouteExtra(state.extra),
              ),
            ),
            GoRoute(
              path: '/audio',
              builder: (context, state) {
                if (AppConfig.instanceId == 'centum_academy') {
                  return const Scaffold(
                    body: Center(
                      child: Text('Audio not available for this instance'),
                    ),
                  );
                }
                return AudioLibraryScreen(
                  langController:
                      LibraryLanguagesController.fromRouteExtra(state.extra),
                );
              },
            ),
            GoRoute(
              path: '/audio/youtube',
              builder: (context, state) => _buildAudioSection(
                AudioFormat.youtube,
                state.extra,
              ),
            ),
            GoRoute(
              path: '/audio/archive',
              builder: (context, state) => _buildAudioSection(
                AudioFormat.archive,
                state.extra,
              ),
            ),
            GoRoute(
              path: '/audio/songs',
              builder: (context, state) => _buildAudioSection(
                AudioFormat.songs,
                state.extra,
              ),
            ),
            GoRoute(
              path: '/audio/series/:id',
              builder: (context, state) {
                final seriesId = state.pathParameters['id'] ?? '';
                final series = state.extra as AudioSeries?;
                return AudioSeriesScreen(
                  seriesId: seriesId,
                  initialSeries: series,
                );
              },
            ),
            GoRoute(
              path: '/profile',
              builder: (context, state) => ProfileScreen(
                authService: _authService,
                userService: _userService,
                channelService: _channelService,
                themeService: _themeService,
              ),
            ),
            GoRoute(
              path: '/watch/:id',
              builder: (context, state) {
                final videoId = state.pathParameters['id'] ?? '';
                final extra = state.extra;
                final extraMap = extra is Map<String, dynamic> ? extra : null;
                final video = extra is Video ? extra : (extraMap?['video'] as Video?);
                final playlist = extraMap?['playlist'] as List<Video>?;
                final playlistTitle = extraMap?['playlistTitle'] as String?;
                final initialIndex = extraMap?['initialIndex'] as int? ?? 0;
                final startSec = double.tryParse(state.uri.queryParameters['start'] ?? '') ??
                    (extraMap?['start'] as num?)?.toDouble();

                return VideoPlayerScreen(
                  videoId: videoId,
                  initialVideo: video,
                  playlist: playlist,
                  playlistTitle: playlistTitle,
                  initialPlaylistIndex: initialIndex,
                  startSeconds: startSec,
                  playNow: extraMap?['playNow'] == true,
                );
              },
            ),
            GoRoute(
              path: '/search',
              builder: (context, state) {
                final filterParam = state.uri.queryParameters['filter'];
                final initialFilter = switch (filterParam) {
                  'shorts' => VideoSearchFilter.shorts,
                  'videos' => VideoSearchFilter.videos,
                  _ => VideoSearchFilter.all,
                };
                return SearchScreen(initialFilter: initialFilter);
              },
            ),
            GoRoute(
              path: '/articles',
              builder: (context, state) => ArticleBrowserScreen(
                langController:
                    LibraryLanguagesController.fromRouteExtra(state.extra),
              ),
            ),
            GoRoute(
              path: '/songs',
              builder: (context, state) => SongsLibraryScreen(
                langController:
                    LibraryLanguagesController.fromRouteExtra(state.extra),
              ),
            ),
            GoRoute(
              path: '/watch-plans',
              builder: (context, state) => const WatchPlansScreen(),
            ),
            GoRoute(
              path: '/downloads',
              builder: (context, state) {
                final tabStr = state.uri.queryParameters['tab'];
                final category = DownloadCategory.fromQueryParam(tabStr);
                return DownloadsManagerScreen(initialCategory: category);
              },
            ),
            GoRoute(
              path: '/books/:id',
              builder: (context, state) {
                final bookId = state.pathParameters['id'] ?? '';
                final qp = state.uri.queryParameters;
                final page = int.tryParse(qp['page'] ?? '');
                final line = int.tryParse(qp['line'] ?? '');
                final startLine = int.tryParse(qp['startLine'] ?? '');
                final endLine = int.tryParse(qp['endLine'] ?? '');
                return BookReaderScreen(
                  bookId: bookId,
                  initialPage: page,
                  initialLine: line,
                  highlightStartLine: startLine,
                  highlightEndLine: endLine,
                );
              },
            ),
            GoRoute(
              path: '/article/:id',
              pageBuilder: (context, state) {
                final articleId = state.pathParameters['id'] ?? '';
                final extra = state.extra;
                final extraMap = extra is Map<String, dynamic> ? extra : null;
                final lang = (state.uri.queryParameters['lang'] ??
                        extraMap?['lang'] as String?)
                    ?.trim();
                return AppPageTransitions.sharedAxis(
                  key: state.pageKey,
                  child: ArticleReaderScreen(
                    articleId: articleId,
                    initialTitle: extraMap?['title'] as String?,
                    lang: (lang == null || lang.isEmpty) ? 'en' : lang,
                  ),
                );
              },
            ),
            GoRoute(
              path: '/song/:id',
              pageBuilder: (context, state) {
                final songId = state.pathParameters['id'] ?? '';
                final extra = state.extra;
                final song = extra is Song ? extra : null;
                return AppPageTransitions.sharedAxis(
                  key: state.pageKey,
                  child: SongReaderScreen(
                    songId: songId,
                    initialSong: song,
                  ),
                );
              },
            ),
            GoRoute(
              path: '/history',
              builder: (context, state) => const HistoryScreen(),
            ),
            GoRoute(
              path: '/settings',
              builder: (context, state) => SettingsScreen(
                themeService: _themeService,
                authService: _authService,
                channelService: _channelService,
                initialTab: SettingsTab.fromQuery(
                  state.uri.queryParameters['tab'],
                ),
              ),
            ),
            GoRoute(
              path: '/preferences',
              redirect: (context, state) => '/settings?tab=content',
            ),
            GoRoute(
              path: '/admin-users',
              builder: (context, state) =>
                  AdminUsersScreen(userService: _userService),
            ),
            GoRoute(
              path: '/subscriptions',
              builder: (context, state) =>
                  SubscriptionsScreen(channelService: _channelService),
            ),
            GoRoute(
              path: '/saved-scriptures',
              builder: (context, state) => const SavedScripturesScreen(),
            ),
            GoRoute(
              path: '/watch-later',
              builder: (context, state) => const WatchLaterScreen(),
            ),
            GoRoute(
              path: '/playlists',
              builder: (context, state) => const PlaylistsScreen(),
            ),
            GoRoute(
              path: '/playlists/:id',
              builder: (context, state) {
                final playlistId = state.pathParameters['id'] ?? '';
                final playlist = state.extra is Playlist ? state.extra as Playlist : null;
                return PlaylistDetailScreen(
                  playlistId: playlistId,
                  initialPlaylist: playlist,
                );
              },
            ),
            GoRoute(
              path: '/watch-plans/:id',
              builder: (context, state) {
                final plan = state.extra is WatchPlan ? state.extra as WatchPlan : null;
                if (plan == null) {
                  return const Scaffold(
                    body: Center(child: Text('Watch plan not found')),
                  );
                }
                return WatchPlanDetailScreen(plan: plan);
              },
            ),
            GoRoute(
              path: '/admin/audio-processor',
              redirect: (context, state) =>
                  adminAudioProcessorRedirect(_authService.isAdmin),
              builder: (context, state) => const AudioProcessorReportScreen(),
            ),
          ],
        ),
      ],
    );
    BiblePassageNavigator.instance.init(_router);
    DeepLinkController.instance.attach(_router);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      ShareIntentController.instance.attach(
        authService: _authService,
        onTarget: _openSharedYoutubePopup,
        onUnsupported: () {
          _showShareMessage('Share a YouTube video or channel link.');
        },
        onRequireSignIn: () {
          _router.push('/profile');
          _showShareMessage('Sign in to add or request this YouTube link.');
        },
      );
    });
    NotificationService.onNotificationPayload = (payload) {
      _router.push(payload);
    };
    UserPushService.instance.initialize(
      onNavigate: (route) => _router.push(route),
    );
    // Initialize admin background audio processor, FCM push & pending badge when signed in as Admin
    _wasAdmin = _authService.isAdmin;
    if (_wasAdmin) {
      AdminAudioBackgroundCoordinator.instance.initializeForAdmin();
      AdminFcmService.instance.initializeForAdmin(
        onNavigate: (route) => _router.push(route),
      );
      AdminPendingRequestsService.instance.refresh();
    }
    _authService.addListener(_onAdminAuthChanged);
    NotificationService().plugin.getNotificationAppLaunchDetails().then((details) {
      final response = details?.notificationResponse;
      final payload = response?.payload;
      final actionId = response?.actionId;
      if (details?.didNotificationLaunchApp == true &&
          payload != null &&
          payload.isNotEmpty &&
          (actionId == null ||
              actionId.isEmpty ||
              actionId == LockScreenWordFeedService.actionReadChapter)) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _router.push(payload);
        });
      }
    });
  }

  void _openSharedYoutubePopup(ParsedShareTarget target, {int attempts = 0}) {
    if (!mounted) return;
    final ctx = _rootNavigatorKey.currentContext;
    if (ctx != null && ctx.mounted) {
      showShareYoutubeDialog(ctx, target: target);
      return;
    }
    if (attempts >= 10) return;
    Future.delayed(const Duration(milliseconds: 100), () {
      _openSharedYoutubePopup(target, attempts: attempts + 1);
    });
  }

  void _showShareMessage(String message, {int attempts = 0}) {
    if (!mounted) return;
    final ctx = _rootNavigatorKey.currentContext;
    if (ctx != null && ctx.mounted) {
      ScaffoldMessenger.maybeOf(ctx)?.showSnackBar(
        SnackBar(content: Text(message)),
      );
      return;
    }
    if (attempts >= 10) return;
    Future.delayed(const Duration(milliseconds: 100), () {
      _showShareMessage(message, attempts: attempts + 1);
    });
  }

  void _onAdminAuthChanged() {
    final isAdminNow = _authService.isAdmin;
    if (isAdminNow && !_wasAdmin) {
      AdminAudioBackgroundCoordinator.instance.initializeForAdmin();
      AdminFcmService.instance.initializeForAdmin(
        onNavigate: (route) => _router.push(route),
      );
      AdminPendingRequestsService.instance.refresh();
    } else if (!isAdminNow && _wasAdmin) {
      final token = AdminFcmService.instance.registeredToken;
      AdminAudioBackgroundCoordinator.instance.cleanupOnSignOut(
        fcmToken: token,
      );
      AdminFcmService.instance.resetOnSignOut();
      AdminPendingRequestsService.instance.clear();
    }
    _wasAdmin = isAdminNow;
  }

  Widget _buildAudioSection(AudioFormat format, Object? extra) {
    if (AppConfig.instanceId == 'centum_academy') {
      return const Scaffold(
        body: Center(
          child: Text('Audio not available for this instance'),
        ),
      );
    }
    return AudioSectionScreen(
      format: format,
      controller: extra is AudioLibraryController ? extra : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _themeService,
      builder: (context, _) {
        return MaterialApp.router(
          title: AppConfig.appName,
          debugShowCheckedModeBanner: false,
          theme: _themeService.lightTheme,
          darkTheme: _themeService.darkTheme,
          themeMode: _themeService.themeMode,
          routerConfig: _router,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
        );
      },
    );
  }
}

/// Fallback screen shown when a route does not match (404).
class _NotFoundScreen extends StatelessWidget {
  const _NotFoundScreen();

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: tokens.background,
        elevation: 0,
        title: Text(
          'Not Found',
          style: TextStyle(
            color: tokens.onSurface,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                Icons.link_off_rounded,
                size: 48,
                color: tokens.onSurfaceMuted,
              ),
              const SizedBox(height: 16),
              Text(
                'Page not found',
                style: theme.textTheme.titleMedium?.copyWith(
                  color: tokens.onSurface,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'The page you are looking for does not exist.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: () => context.go('/feed'),
                icon: const Icon(Icons.home_outlined),
                label: const Text('Back to feed'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
