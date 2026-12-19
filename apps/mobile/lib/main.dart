import 'dart:async' show unawaited;
import 'package:flutter/foundation.dart' show debugPrint, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:just_audio_background/just_audio_background.dart';
import 'core/analytics/analytics_route_observer.dart';
import 'core/analytics/analytics_service.dart';
import 'core/api/release_revision.dart';
import 'core/config/app_config.dart';
import 'core/config/app_restart.dart';
import 'core/engines/active_engine.g.dart';
import 'core/link/deep_link_controller.dart';
import 'core/models/playlist.dart';
import 'core/models/short.dart';
import 'core/models/video.dart';
import 'core/services/notification_service.dart';
import 'core/services/user_push_service.dart';
import 'core/theme/app_tokens.dart';
import 'core/theme/theme_service.dart';
import 'core/web/url_strategy.dart'
    if (dart.library.html) 'core/web/url_strategy_web.dart';
import 'features/auth/auth_service.dart';
import 'features/channels/channel_service.dart';
import 'features/channels/channels_screen.dart';
import 'features/engines/scripture/screens/saved_scriptures_screen.dart';
import 'features/engines/scripture/screens/scripture_screensaver_app.dart';
import 'features/feed/video_feed_screen.dart';
import 'features/help/controllers/help_tour_controller.dart';
import 'features/help/screens/help_hub_screen.dart';
import 'features/history/history_screen.dart';
import 'features/micro_feed/micro_feed_screen.dart';
import 'features/feed/video_service.dart';
import 'features/notifications/screens/notifications_screen.dart';
import 'features/notifications/services/content_notice.dart';
import 'features/notifications/services/channel_revocations.dart';
import 'features/notifications/services/pending_content_notices.dart';
import 'features/auth/services/auth_token_store.dart';
import 'features/channels/channel_detail_screen.dart';
import 'features/notifications/services/notifications_feed_service.dart';
import 'features/playlists/screens/playlist_detail_screen.dart';
import 'features/playlists/screens/playlists_screen.dart';
import 'features/playlists/screens/watch_later_screen.dart';
import 'features/playlists/services/playlist_service.dart';
import 'features/playlists/services/watch_later_service.dart';
import 'features/profile/admin_users_screen.dart';
import 'features/admin/screens/admin_analytics_screen.dart';
import 'features/admin/services/admin_analytics_route_guard.dart';
import 'features/admin/services/admin_fcm_service.dart';
import 'features/admin/services/admin_pending_requests_service.dart';
import 'features/profile/profile_screen.dart';
import 'core/services/ai_search_options.dart';
import 'features/profile/services/profile_settings_navigation.dart';
import 'features/profile/widgets/profile_appearance_screen.dart';
import 'features/profile/screens/language_settings_screen.dart';
import 'features/profile/screens/bible_settings_screen.dart';
import 'features/profile/screens/word_feed_settings_screen.dart';
import 'features/profile/screens/app_settings_screen.dart';
import 'features/profile/subscriptions_screen.dart';
import 'features/profile/user_service.dart';
import 'features/onboarding/screens/onboarding_screen.dart';
import 'core/navigation/app_page_transitions.dart';
import 'core/navigation/navigation_history_service.dart';
import 'core/navigation/navigation_history_coordinator.dart';
import 'core/services/user_preference_service.dart';
import 'features/search/models/video_search_models.dart';
import 'features/search/search_screen.dart';
import 'features/shorts/shorts_feed_screen.dart';
import 'features/user_items/services/user_item_sync_service.dart';
import 'features/sermon_moments/models/moment_playback_context.dart';
import 'features/watch/video_player_screen.dart';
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
  unawaited(AnalyticsService.instance.initialize());

  // Run secondary initializations in background to eliminate startup blank screen
  NotificationService().initialize().catchError((e) => debugPrint('Notification init error: $e'));
  LockScreenWordFeedService.instance.initialize().catchError((e) => debugPrint('LockScreenWordFeedService init error: $e'));
  LockScreenScreensaverService.instance.initialize().catchError((e) => debugPrint('LockScreenScreensaverService init error: $e'));
  NoteService.instance.initialize().catchError((e) => debugPrint('NoteService init error: $e'));
  WatchLaterService.instance.init().catchError((e) => debugPrint('WatchLaterService init error: $e'));
  PlaylistService.instance.init().catchError((e) => debugPrint('PlaylistService init error: $e'));
  HelpTourController.instance.initialize().catchError((e) => debugPrint('HelpTourController init error: $e'));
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

  runApp(ValueListenableBuilder<int>(
    valueListenable: AppRestart.generation,
    builder: (context, generation, _) => ChristianApp(key: ValueKey(generation)),
  ));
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
  unawaited(AnalyticsService.instance.initialize());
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
  AnalyticsRouteObserver? _analyticsRouteObserver;
  late final NavigationHistoryCoordinator _historyCoordinator;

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
      observers: [ExitConfirmationObserver(NavigationHistoryService.instance)],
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
          observers: [ExitConfirmationObserver(NavigationHistoryService.instance)],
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
              path: '/channels/:channelId',
              builder: (context, state) => ChannelDetailScreen(
                channelId: state.pathParameters['channelId']!,
                channelService: _channelService,
              ),
            ),
            GoRoute(
              path: '/notifications/notice',
              builder: (context, state) {
                final notice = state.extra;
                if (notice is! ContentNotice) return const NotificationsScreen();
                return Scaffold(
                  appBar: AppBar(title: const Text('Notification')),
                  body: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 640),
                      child: ListView(
                        padding: const EdgeInsets.all(24),
                        children: [
                          Text(notice.title, style: Theme.of(context).textTheme.headlineSmall),
                          const SizedBox(height: 12),
                          Text(notice.body),
                        ],
                      ),
                    ),
                  ),
                );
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
              redirect: (context, state) => '/feed',
            ),
            GoRoute(
              path: '/curated-videos/:id',
              redirect: (context, state) => '/watch/${state.pathParameters['id']}',
            ),
            GoRoute(
              path: '/submit-video',
              redirect: (context, state) => '/feed',
            ),
            GoRoute(
              path: '/request-video',
              redirect: (context, state) => '/feed',
            ),
            GoRoute(
              path: '/video-groups/edit',
              redirect: (context, state) => '/feed',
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
                final extra = state.extra;
                final series = extra is AudioSeries ? extra : null;
                final audio = extra is ContentNotice ? extra.audio : null;
                return AudioSeriesScreen(
                  seriesId: seriesId,
                  initialSeries: series,
                  noticeTarget: audio?.seriesId == seriesId ? audio : null,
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
                    (extraMap?['start'] as num?)?.toDouble() ??
                    (extraMap?['startAt'] as num?)?.toDouble();
                final rawMomentCtx = extraMap?['momentContext'];
                final momentCtx = rawMomentCtx is MomentPlaybackContext ? rawMomentCtx : null;

                return VideoPlayerScreen(
                  videoId: videoId,
                  initialVideo: video,
                  playlist: playlist,
                  playlistTitle: playlistTitle,
                  initialPlaylistIndex: initialIndex,
                  startSeconds: startSec,
                  playNow: extraMap?['playNow'] == true,
                  momentContext: momentCtx,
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
                final notice = extra is ContentNotice ? extra : null;
                final target = notice?.article;
                final lang = (state.uri.queryParameters['lang'] ??
                        extraMap?['lang'] as String?)
                    ?.trim();
                return AppPageTransitions.sharedAxis(
                  key: state.pageKey,
                  child: ArticleReaderScreen(
                    articleId: articleId,
                    initialTitle: notice?.title ?? extraMap?['title'] as String?,
                    lang: (lang == null || lang.isEmpty) ? 'en' : lang,
                    noticeTarget: target?.id == articleId &&
                            target?.language == lang
                        ? target
                        : null,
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
              redirect: (context, state) =>
                  legacyProfileSettingsLocation(state.uri),
            ),
            GoRoute(
              path: '/profile/settings/language',
              builder: (context, state) => LanguageSettingsScreen(authService: _authService),
            ),
            GoRoute(
              path: '/profile/settings/bible',
              builder: (context, state) => BibleSettingsScreen(authService: _authService),
            ),
            GoRoute(
              path: '/profile/settings/word-feed',
              builder: (context, state) => const WordFeedSettingsScreen(),
            ),
            GoRoute(
              path: '/profile/settings/appearance',
              builder: (context, state) =>
                  ProfileAppearanceScreen(themeService: _themeService),
            ),
            GoRoute(
              path: '/profile/settings/app',
              builder: (context, state) => const AppSettingsScreen(),
            ),
            GoRoute(
              path: AskAiOptions.path,
              builder: (context, state) => AskAiSettingsPage(
                initialTab: AskAiTarget.fromQuery(
                  state.uri.queryParameters['tab'],
                ),
              ),
            ),
            GoRoute(
              path: '/help',
              builder: (context, state) => const HelpHubScreen(),
            ),
            GoRoute(
              path: '/admin-users',
              builder: (context, state) =>
                  AdminUsersScreen(userService: _userService),
            ),
            GoRoute(
              path: '/admin/analytics',
              redirect: (context, state) =>
                  adminAnalyticsRedirect(_authService.isAdmin),
              builder: (context, state) => const AdminAnalyticsScreen(),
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
              builder: (context, state) {
                unawaited(NotificationService().replayPendingWatchLater());
                return const WatchLaterScreen();
              },
            ),
            GoRoute(
              path: '/notifications',
              builder: (context, state) => NotificationsScreen(
                onOpenNotice: _openContentNotice,
                onOpenRoute: (route, {bool playNow = false}) {
                  unawaited(VideoService().refreshVideos());
                  if (route.startsWith('/watch/')) {
                    _router.push(route, extra: {'playNow': playNow});
                  } else {
                    _router.push(route);
                  }
                },
              ),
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
          ],
        ),
      ],
    );
    _historyCoordinator = NavigationHistoryCoordinator(
      _router, NavigationHistoryService.instance,
    );
    BiblePassageNavigator.instance.init(_router);
    DeepLinkController.instance.attach(_router);
    _analyticsRouteObserver = AnalyticsRouteObserver(_router)..attach();
    NotificationService.onNotificationPayload = _handleNotificationOpen;
    UserPushService.instance.initialize(
      onNavigate: (route) => _handleNotificationOpen(route),
      authService: _authService,
    );
    NotificationsFeedService.instance
      ..onChannelRemoved = ChannelRevocations.instance.apply
      ..startWatching(authService: _authService);
    // Initialize admin FCM push & pending badge when signed in as Admin
    _wasAdmin = _authService.isAdmin;
    if (_wasAdmin) {
      AdminFcmService.instance.initializeForAdmin(
        onNavigate: (route) => _router.push(route),
      );
      AdminPendingRequestsService.instance.refresh();
    }
    _authService.addListener(_onAdminAuthChanged);
    unawaited(NotificationService().replayPendingWatchLater());
    NotificationService().plugin.getNotificationAppLaunchDetails().then((details) {
      final response = details?.notificationResponse;
      final payload = response?.payload;
      final actionId = response?.actionId;
      if (details?.didNotificationLaunchApp == true &&
          payload != null &&
          payload.isNotEmpty &&
          (actionId == null ||
              actionId.isEmpty ||
              actionId == NotificationService.actionPlayNow ||
              actionId == LockScreenWordFeedService.actionReadChapter)) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _handleNotificationOpen(payload);
        });
      }
    });
  }

  Future<void> _openContentNotice(ContentNotice notice) async {
    final audio = notice.audio;
    if (audio != null) {
      if (mounted) _router.push(audio.seriesUri.toString(), extra: notice);
      return;
    }
    final article = notice.article;
    if (article != null) {
      if (mounted) _router.push(article.readerUri.toString(), extra: notice);
      return;
    }
    final revocations = ChannelRevocations.instance;
    try {
      await revocations.load();
    } catch (_) {
      // A damaged local marker should not prevent opening the notice.
    }
    if (!mounted) return;
    final id = notice.channelId;
    if (notice.opensChannel && id != null &&
        !revocations.invalidates(id, notice.publishedAt)) {
      _router.push('/channels/${Uri.encodeComponent(id)}');
    } else {
      _router.push('/notifications/notice', extra: notice);
    }
  }

  Future<void> _handleContentNotificationOpen(
    Map<String, dynamic> data,
  ) async {
    final notice = ContentNotice.parse(data);
    final owner = data['notificationOwner'];
    if (notice == null || owner is! String || owner.isEmpty) return;
    final active = _authService.currentUser?.id;
    // A cold launch may tap before AuthService has restored the cached user.
    final cached = active ?? (await AuthTokenStore.instance.readUser())?.id;
    if (cached != owner) return;
    try {
      final scope = '${AppConfig.instanceId}:${Uri.encodeComponent(owner)}';
      await PendingContentNotices.write(scope, notice, read: true);
      if (active == owner) {
        unawaited(NotificationsFeedService.instance.refresh());
      }
    } catch (e) {
      debugPrint('Could not save opened content notice: $e');
    }
    final current = _authService.currentUser?.id;
    if (current != null && current != owner) {
      return;
    }
    await _openContentNotice(notice);
  }

  void _handleNotificationOpen(String rawPayload) {
    final parsed = NotificationService.parsePayload(rawPayload);
    if (parsed['type'] == 'content_notice') {
      unawaited(_handleContentNotificationOpen(parsed));
      return;
    }
    final route = parsed['route']?.toString().trim() ?? rawPayload.trim();
    if (route.isEmpty) return;

    final videoId = parsed['videoId']?.toString().trim();
    if (videoId != null && videoId.isNotEmpty) {
      unawaited(NotificationsFeedService.instance.markRead(videoId: videoId));
    }
    unawaited(VideoService().refreshVideos());

    if (route.startsWith('/watch/')) {
      _router.push(route, extra: const {'playNow': true});
    } else {
      _router.push(route);
    }
  }

  @override
  void dispose() {
    NotificationsFeedService.instance.stopWatching();
    _analyticsRouteObserver?.dispose();
    _historyCoordinator.dispose();
    _router.dispose();
    _authService.removeListener(_onAdminAuthChanged);
    _authService.dispose();
    super.dispose();
  }

  void _onAdminAuthChanged() {
    unawaited(NotificationService().replayPendingWatchLater());
    final isAdminNow = _authService.isAdmin;
    if (isAdminNow && !_wasAdmin) {
      AdminFcmService.instance.initializeForAdmin(
        onNavigate: (route) => _router.push(route),
      );
      AdminPendingRequestsService.instance.refresh();
    } else if (!isAdminNow && _wasAdmin) {
      AdminFcmService.instance.resetOnSignOut();
      AdminPendingRequestsService.instance.clear();
    }
    _wasAdmin = isAdminNow;
  }


  Widget _buildAudioSection(AudioFormat format, Object? extra) {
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

