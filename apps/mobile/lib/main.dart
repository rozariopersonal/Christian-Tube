import 'package:flutter/foundation.dart' show debugPrint, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'core/api/release_revision.dart';
import 'core/config/app_config.dart';
import 'core/engines/active_engine.g.dart';
import 'core/link/deep_link_controller.dart';
import 'core/models/playlist.dart';
import 'core/models/video.dart';
import 'core/models/watch_plan.dart';
import 'core/services/notification_service.dart';
import 'core/theme/app_tokens.dart';
import 'core/theme/theme_service.dart';
import 'core/web/url_strategy.dart'
    if (dart.library.html) 'core/web/url_strategy_web.dart';
import 'features/auth/auth_service.dart';
import 'features/channels/channel_detail_screen.dart';
import 'features/channels/channel_service.dart';
import 'features/channels/channels_screen.dart';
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
import 'features/admin/services/admin_audio_background_coordinator.dart';
import 'features/admin/services/admin_fcm_service.dart';
import 'features/profile/profile_screen.dart';
import 'features/profile/settings_screen.dart';
import 'features/profile/screens/content_preferences_screen.dart';
import 'features/profile/subscriptions_screen.dart';
import 'features/profile/user_service.dart';
import 'features/onboarding/screens/onboarding_screen.dart';
import 'core/navigation/navigation_history_service.dart';
import 'core/services/user_preference_service.dart';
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
import 'features/downloads/screens/downloads_manager_screen.dart';
import 'features/library/screens/library_screen.dart';
import 'features/audio/controllers/audio_downloads_controller.dart';
import 'features/audio/models/audio_series.dart';
import 'features/audio/models/user_playlist_model.dart';
import 'features/audio/screens/audio_collection_screen.dart';
import 'features/audio/screens/audio_library_screen.dart';
import 'features/audio/screens/audio_playlist_detail_screen.dart';
import 'features/audio/screens/audio_search_screen.dart';
import 'features/audio/screens/audio_series_screen.dart';
import 'features/audio/services/audio_background_handler.dart';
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

  // Resolve the dataset revision (used to cache-bust every release-asset URL)
  // before the first frame so book covers / fonts render at the current
  // revision instead of a stale cached copy.
  await ReleaseRevision.load();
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

  // Native: initialize custom AudioBackgroundHandler (zero-speaker MediaItem)
  // and reconcile offline audio downloads off the UI thread.
  if (!kIsWeb) {
    try {
      await AudioBackgroundHandler.init(
        notificationChannelId: 'org.rozario.christiantube.mobile.channel.audio',
        notificationChannelName: 'Audio playback',
      ).timeout(const Duration(seconds: 3));
    } catch (e) {
      debugPrint('AudioBackgroundHandler init warning: $e');
    }
    AudioDownloadsController().reconcileOnStartup().then(
          (_) {},
          onError: (Object e) => debugPrint('Audio downloads reconcile warning: $e'),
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
  await ReleaseRevision.load();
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
                return ShortsFeedScreen(
                  authService: _authService,
                  channelService: _channelService,
                  initialShortId: shortId,
                  initialIndex: initialIndex,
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
              builder: (context, state) => const ChannelsScreen(),
            ),
            GoRoute(
              path: '/channels/:id',
              builder: (context, state) => ChannelDetailScreen(
                channelId: state.pathParameters['id'] ?? '',
                channelService: _channelService,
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
                final qp = state.uri.queryParameters;
                return AudioLibraryScreen(
                  langController:
                      LibraryLanguagesController.fromRouteExtra(state.extra),
                  initialView: qp['view'],
                  initialScope: qp['scope'],
                );
              },
            ),
            GoRoute(
              path: '/audio/search',
              builder: (context, state) => AudioSearchScreen(
                initialQuery: state.uri.queryParameters['q'],
              ),
            ),
            GoRoute(
              path: '/audio/series/:id',
              builder: (context, state) {
                final seriesId = state.pathParameters['id'] ?? '';
                final series = state.extra is AudioSeries
                    ? state.extra as AudioSeries
                    : null;
                return AudioSeriesScreen(
                  seriesId: seriesId,
                  initialSeries: series,
                );
              },
            ),
            GoRoute(
              path: '/audio/tracks/:id',
              builder: (context, state) => AudioCollectionScreen(
                kind: AudioCollectionKind.standaloneTrack,
                resourceId: state.pathParameters['id'] ?? '',
                startSeconds: int.tryParse(state.uri.queryParameters['t'] ?? ''),
              ),
            ),
            GoRoute(
              path: '/audio/channel/:id',
              builder: (context, state) => ChannelDetailScreen(
                channelId: state.pathParameters['id'] ?? '',
                channelService: _channelService,
                initialTab: 3, // Audio tab
              ),
            ),
            GoRoute(
              path: '/audio/playlists/:id',
              builder: (context, state) => AudioPlaylistDetailScreen(
                playlistId: state.pathParameters['id'] ?? '',
                initialPlaylist: state.extra is UserPlaylistModel
                    ? state.extra as UserPlaylistModel
                    : null,
              ),
            ),
            GoRoute(
              path: '/audio/collections/:id',
              builder: (context, state) => AudioCollectionScreen(
                kind: AudioCollectionKind.editorialCollection,
                resourceId: state.pathParameters['id'] ?? '',
              ),
            ),
            GoRoute(
              path: '/audio/browse',
              builder: (context, state) => AudioCollectionScreen(
                kind: AudioCollectionKind.browse,
                scope: state.uri.queryParameters['scope'],
                sort: state.uri.queryParameters['sort'],
              ),
            ),
            GoRoute(
              path: '/audio/liked',
              builder: (context, state) => const AudioCollectionScreen(
                kind: AudioCollectionKind.liked,
              ),
            ),
            GoRoute(
              path: '/audio/watch-later',
              builder: (context, state) => const AudioCollectionScreen(
                kind: AudioCollectionKind.watchLater,
              ),
            ),
            GoRoute(
              path: '/audio/downloads',
              builder: (context, state) => const AudioCollectionScreen(
                kind: AudioCollectionKind.downloads,
              ),
            ),
            GoRoute(
              path: '/audio/history',
              builder: (context, state) => const AudioCollectionScreen(
                kind: AudioCollectionKind.history,
              ),
            ),
            GoRoute(
              path: '/audio/followed',
              builder: (context, state) => const AudioCollectionScreen(
                kind: AudioCollectionKind.followed,
              ),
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
                );
              },
            ),
            GoRoute(
              path: '/search',
              builder: (context, state) => const SearchScreen(),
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
                final tabStr = state.uri.queryParameters['tab']?.toLowerCase();
                var tab = int.tryParse(tabStr ?? '') ?? 0;
                if (tabStr == 'bibles' || tabStr == 'bible') tab = 1;
                if (tabStr == 'dictionaries' || tabStr == 'dict') tab = 2;
                if (tabStr == 'books' || tabStr == 'book') tab = 3;
                if (tabStr == 'audio' || tabStr == 'sermons') tab = 4;
                if (tabStr == 'songs' || tabStr == 'hymns') tab = 5;
                if (tabStr == 'fonts' || tabStr == 'font') tab = 6;
                return DownloadsManagerScreen(initialTab: tab);
              },
            ),
            GoRoute(
              path: '/bible-manager',
              builder: (context, state) => const DownloadsManagerScreen(initialTab: 1),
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
              builder: (context, state) {
                final articleId = state.pathParameters['id'] ?? '';
                final extra = state.extra;
                final extraMap = extra is Map<String, dynamic> ? extra : null;
                final lang = (state.uri.queryParameters['lang'] ??
                        extraMap?['lang'] as String?)
                    ?.trim();
                return ArticleReaderScreen(
                  articleId: articleId,
                  initialTitle: extraMap?['title'] as String?,
                  lang: (lang == null || lang.isEmpty) ? 'en' : lang,
                );
              },
            ),
            GoRoute(
              path: '/song/:id',
              builder: (context, state) {
                final songId = state.pathParameters['id'] ?? '';
                final extra = state.extra;
                final song = extra is Song ? extra : null;
                return SongReaderScreen(
                  songId: songId,
                  initialSong: song,
                );
              },
            ),
            GoRoute(
              path: '/history',
              builder: (context, state) => const HistoryScreen(),
            ),
            GoRoute(
              path: '/settings',
              builder: (context, state) =>
                  SettingsScreen(themeService: _themeService),
            ),
            GoRoute(
              path: '/preferences',
              builder: (context, state) => ContentPreferencesScreen(
                authService: _authService,
                themeService: _themeService,
              ),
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
                  AuthService().isAdmin ? null : '/profile',
              builder: (context, state) => const AudioProcessorReportScreen(),
            ),
          ],
        ),
      ],
    );
    BiblePassageNavigator.instance.init(_router);
    DeepLinkController.instance.attach(_router);
    NotificationService.onNotificationPayload = (payload) {
      _router.push(payload);
    };
    // Initialize admin background audio processor & FCM push when signed in as Admin
    if (AuthService().isAdmin) {
      AdminAudioBackgroundCoordinator.instance.initializeForAdmin();
      AdminFcmService.instance.initializeForAdmin();
    }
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
          locale: _themeService.locale,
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
