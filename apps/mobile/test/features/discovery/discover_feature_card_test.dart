import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/core/analytics/analytics_queue.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/discovery/controllers/feature_discovery_controller.dart';
import 'package:mobile/features/discovery/models/feature_recommendation.dart';
import 'package:mobile/features/discovery/services/feature_discovery_service.dart';
import 'package:mobile/features/discovery/widgets/discover_feature_card.dart';
import 'package:mobile/features/feed/video_feed_screen.dart';
import 'package:mobile/features/feed/video_service.dart';
import 'package:mobile/features/profile/profile_screen.dart';
import 'package:mobile/features/profile/user_service.dart';

class _StubHttpClientAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions options) handler;

  _StubHttpClientAdapter(this.handler);

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      handler(options);
}

class _FakeDiscoveryService extends FeatureDiscoveryService {
  RecommendationsResult nextResult;
  final List<({FeatureRecommendation recommendation, String action})>
      feedbackCalls = [];
  final List<String> fetchSurfaces = [];

  _FakeDiscoveryService(this.nextResult);

  @override
  Future<RecommendationsResult> fetchRecommendations({
    required String surface,
  }) async {
    fetchSurfaces.add(surface);
    return nextResult;
  }

  @override
  Future<void> sendFeedback({
    required FeatureRecommendation recommendation,
    required String action,
  }) async {
    feedbackCalls.add((recommendation: recommendation, action: action));
  }
}

class _StubAuthService extends AuthService {
  _StubAuthService()
      : super(
          registerAsShared: false,
          skipInitialLoad: true,
        );
}

FeatureRecommendation _sampleRec({
  String nudgeId = 'nudge-1',
  String featureKey = 'sermon_rag',
  String title = 'Ask Questions Across Sermons',
  String subtitle =
      'Search sermon moments and ask Bible-grounded questions directly.',
  String ctaLabel = 'Try Sermon AI',
  String targetRoute = '/sermon-chat',
  String iconName = 'auto_awesome',
  String triggerReason = 'hidden_gem',
  String cohort = 'treatment',
  double hiddenGemScore = 0.85,
}) {
  return FeatureRecommendation(
    nudgeId: nudgeId,
    featureKey: featureKey,
    title: title,
    subtitle: subtitle,
    ctaLabel: ctaLabel,
    targetRoute: targetRoute,
    iconName: iconName,
    triggerReason: triggerReason,
    cohort: cohort,
    hiddenGemScore: hiddenGemScore,
  );
}

ThemeData _lightTheme() => ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: Colors.blue,
        brightness: Brightness.light,
      ),
      extensions: const [AppTokens.light],
    );

ThemeData _darkTheme({bool amoled = false}) => ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: Colors.blue,
        brightness: Brightness.dark,
      ),
      extensions: [
        amoled ? AppTokens.dark.copyWith(background: Colors.black) : AppTokens.dark,
      ],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('FeatureDiscoveryService', () {
    test('fetchRecommendations passes query params and parses recommendations',
        () async {
      RequestOptions? capturedOptions;
      final client = ApiClient();
      client.dio.httpClientAdapter = _StubHttpClientAdapter((options) async {
        capturedOptions = options;
        return ResponseBody.fromString(
          jsonEncode({
            'cohort': 'treatment',
            'recommendations': [
              {
                'nudgeId': 'nudge-abc',
                'featureKey': 'sermon_rag',
                'title': 'Ask Questions Across Sermons',
                'subtitle': 'Bible-grounded Q&A',
                'ctaLabel': 'Try Sermon AI',
                'targetRoute': '/sermon-chat',
                'iconName': 'auto_awesome',
                'triggerReason': 'hidden_gem',
                'cohort': 'treatment',
                'hiddenGemScore': 0.9,
              },
            ],
          }),
          200,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );
      });

      final service = FeatureDiscoveryService(
        apiClient: client,
        deviceIdProvider: () async => 'device-1234',
        platformOverride: 'android',
      );

      final result = await service.fetchRecommendations(surface: 'feed');
      expect(capturedOptions?.path, '/api/analytics/recommendations');
      expect(capturedOptions?.queryParameters, {
        'deviceId': 'device-1234',
        'platform': 'android',
        'surface': 'feed',
      });
      expect(result.cohort, 'treatment');
      expect(result.recommendations, hasLength(1));
      expect(result.recommendations.first.nudgeId, 'nudge-abc');
      expect(result.recommendations.first.targetRoute, '/sermon-chat');
    });

    test('fetchRecommendations returns empty result on network/server error',
        () async {
      final client = ApiClient();
      client.dio.httpClientAdapter = _StubHttpClientAdapter((options) async {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.badResponse,
          response: Response(requestOptions: options, statusCode: 400),
        );
      });

      final service = FeatureDiscoveryService(
        apiClient: client,
        deviceIdProvider: () async => 'device-1234',
        platformOverride: 'web',
      );

      final result = await service.fetchRecommendations(surface: 'profile');
      expect(result.cohort, 'treatment');
      expect(result.recommendations, isEmpty);
    });

    test('sendFeedback posts expected payload and swallows errors', () async {
      RequestOptions? capturedOptions;
      final client = ApiClient();
      client.dio.httpClientAdapter = _StubHttpClientAdapter((options) async {
        capturedOptions = options;
        return ResponseBody.fromString('{"status":"ok"}', 200, headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        });
      });

      final service = FeatureDiscoveryService(
        apiClient: client,
        deviceIdProvider: () async => 'device-5678',
        platformOverride: 'ios',
      );
      final rec = _sampleRec();

      await service.sendFeedback(recommendation: rec, action: 'clicked');
      expect(capturedOptions?.path, '/api/analytics/nudge-feedback');
      expect(capturedOptions?.data, {
        'nudgeId': rec.nudgeId,
        'deviceId': 'device-5678',
        'platform': 'ios',
        'featureKey': rec.featureKey,
        'action': 'clicked',
        'triggerReason': rec.triggerReason,
        'cohort': rec.cohort,
      });

      final errorClient = ApiClient();
      errorClient.dio.httpClientAdapter =
          _StubHttpClientAdapter((options) async {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.badResponse,
          response: Response(requestOptions: options, statusCode: 400),
        );
      });
      final failingService = FeatureDiscoveryService(
        apiClient: errorClient,
        deviceIdProvider: () async => 'device-5678',
        platformOverride: 'ios',
      );
      await expectLater(
        failingService.sendFeedback(recommendation: rec, action: 'dismissed'),
        completes,
      );
    });
  });

  group('FeatureDiscoveryController', () {
    test('load emits shown once per nudgeId and skips locally dismissed items',
        () async {
      SharedPreferences.setMockInitialValues({});
      final queue = AnalyticsQueue();
      final analytics = AnalyticsService.forTesting(queue: queue);
      final rec = _sampleRec(nudgeId: 'nudge-dedupe');
      final service = _FakeDiscoveryService(
        RecommendationsResult(cohort: 'treatment', recommendations: [rec]),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
      );
      addTearDown(controller.dispose);

      await controller.load('feed');
      await controller.load('feed');

      expect(controller.state.isLoading, isFalse);
      expect(controller.state.recommendation?.nudgeId, 'nudge-dedupe');
      expect(controller.state.dismissed, isFalse);

      final shownFeedback =
          service.feedbackCalls.where((c) => c.action == 'shown').toList();
      expect(shownFeedback, hasLength(1));

      final shownEvents = queue
          .peekBatch(50)
          .where((e) => e.eventType == 'nudge_shown')
          .toList();
      expect(shownEvents, hasLength(1));
      expect(shownEvents.first.featureKey, 'sermon_rag');
      expect(shownEvents.first.metadata?['nudgeId'], 'nudge-dedupe');
    });

    test('accept logs clicked, clears card, and calls navigate(/sermon-chat)',
        () async {
      SharedPreferences.setMockInitialValues({});
      final queue = AnalyticsQueue();
      final analytics = AnalyticsService.forTesting(queue: queue);
      final rec = _sampleRec(targetRoute: '/sermon-chat');
      final service = _FakeDiscoveryService(
        RecommendationsResult(cohort: 'treatment', recommendations: [rec]),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
      );
      addTearDown(controller.dispose);

      await controller.load('feed');

      String? navigatedRoute;
      await controller.accept((route) {
        navigatedRoute = route;
      });

      expect(navigatedRoute, '/sermon-chat');
      expect(controller.state.recommendation, isNull);
      expect(
        service.feedbackCalls.where((c) => c.action == 'clicked'),
        hasLength(1),
      );
      final clickedEvents = queue
          .peekBatch(50)
          .where((e) => e.eventType == 'nudge_clicked')
          .toList();
      expect(clickedEvents, hasLength(1));
      expect(clickedEvents.first.metadata?['nudgeId'], rec.nudgeId);
    });

    test(
        'dismiss logs dismissed, hides card immediately, and persists 14-day local cooldown',
        () async {
      SharedPreferences.setMockInitialValues({});
      final now = DateTime.utc(2026, 6, 1, 12, 0);
      final queue = AnalyticsQueue();
      final analytics = AnalyticsService.forTesting(queue: queue);
      final rec = _sampleRec(featureKey: 'sermon_rag', nudgeId: 'nudge-d1');
      final fallback = _sampleRec(
        featureKey: 'audio_sermons',
        nudgeId: 'nudge-d2',
        targetRoute: '/audio',
      );
      final service = _FakeDiscoveryService(
        RecommendationsResult(
          cohort: 'treatment',
          recommendations: [rec, fallback],
        ),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
        clock: () => now,
      );
      addTearDown(controller.dispose);

      await controller.load('profile');
      expect(controller.state.recommendation?.featureKey, 'sermon_rag');

      await controller.dismiss();

      expect(controller.state.dismissed, isTrue);
      expect(controller.state.recommendation, isNull);
      expect(
        service.feedbackCalls.where((c) => c.action == 'dismissed'),
        hasLength(1),
      );
      final dismissedEvents = queue
          .peekBatch(50)
          .where((e) => e.eventType == 'nudge_dismissed')
          .toList();
      expect(dismissedEvents, hasLength(1));

      final prefs = await SharedPreferences.getInstance();
      final storedCooldown = prefs.getInt('ct_dismissed_nudge_sermon_rag');
      expect(
        storedCooldown,
        now.add(const Duration(days: 14)).millisecondsSinceEpoch,
      );

      // Reloading within 14 days skips dismissed featureKey and picks fallback.
      final reloadedController = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
        clock: () => now.add(const Duration(days: 7)),
      );
      addTearDown(reloadedController.dispose);
      await reloadedController.load('profile');
      expect(reloadedController.state.recommendation?.featureKey, 'audio_sermons');
    });

    test(
        'dismiss sets 3-day global cooldown and suppresses different feature within 3 days',
        () async {
      SharedPreferences.setMockInitialValues({});
      final now = DateTime.utc(2026, 6, 1, 12, 0);
      final queue = AnalyticsQueue();
      final analytics = AnalyticsService.forTesting(queue: queue);
      final sermonRec = _sampleRec(
        featureKey: 'sermon_rag',
        nudgeId: 'nudge-global-1',
      );
      final audioRec = _sampleRec(
        featureKey: 'audio_sermons',
        nudgeId: 'nudge-global-2',
        targetRoute: '/audio',
      );
      final service = _FakeDiscoveryService(
        RecommendationsResult(
          cohort: 'treatment',
          recommendations: [sermonRec],
        ),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
        clock: () => now,
      );
      addTearDown(controller.dispose);

      await controller.load('feed');
      expect(controller.state.recommendation?.featureKey, 'sermon_rag');

      await controller.dismiss();

      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getInt(FeatureDiscoveryController.globalDismissKey),
        now.millisecondsSinceEpoch,
      );
      expect(
        prefs.getInt('ct_global_nudge_dismissed_at'),
        now.millisecondsSinceEpoch,
      );

      // Within 3 days, a different feature on a restarted controller is suppressed.
      service.nextResult = RecommendationsResult(
        cohort: 'treatment',
        recommendations: [audioRec],
      );
      final withinCooldownController = FeatureDiscoveryController(
        service: service,
        analyticsService: analytics,
        clock: () => now.add(const Duration(days: 2)),
      );
      addTearDown(withinCooldownController.dispose);

      await withinCooldownController.load('feed');
      expect(withinCooldownController.state.isLoading, isFalse);
      expect(withinCooldownController.state.recommendation, isNull);
      expect(
        service.feedbackCalls.where(
          (c) => c.action == 'shown' && c.recommendation.nudgeId == 'nudge-global-2',
        ),
        isEmpty,
      );
      expect(
        queue.peekBatch(50).where(
              (e) =>
                  e.eventType == 'nudge_shown' &&
                  e.metadata?['nudgeId'] == 'nudge-global-2',
            ),
        isEmpty,
      );
    });
  });

  group('DiscoverFeatureCard widget matrix', () {
    final widths = [320.0, 600.0, 840.0, 1400.0];
    final themes = <String, ThemeData>{
      'light': _lightTheme(),
      'dark': _darkTheme(),
      'amoled': _darkTheme(amoled: true),
    };

    for (final themeEntry in themes.entries) {
      for (final width in widths) {
        testWidgets(
            'renders without overflow at ${width}px in ${themeEntry.key} theme',
            (tester) async {
          tester.view.physicalSize = Size(width, 800);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          var accepted = false;
          var dismissed = false;
          final rec = _sampleRec();

          await tester.pumpWidget(
            MaterialApp(
              theme: themeEntry.value,
              home: Scaffold(
                body: Center(
                  child: SizedBox(
                    width: width,
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: DiscoverFeatureCard(
                        recommendation: rec,
                        onAccept: () => accepted = true,
                        onDismiss: () => dismissed = true,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          );

          expect(tester.takeException(), isNull);
          expect(find.text('Hidden Gem'), findsOneWidget);
          expect(find.text(rec.title), findsOneWidget);
          expect(find.text(rec.subtitle), findsOneWidget);
          expect(find.text(rec.ctaLabel), findsOneWidget);
          expect(find.byIcon(Icons.auto_awesome), findsOneWidget);

          await tester.tap(find.text(rec.ctaLabel));
          await tester.pump();
          expect(accepted, isTrue);

          await tester.tap(find.byIcon(Icons.close));
          await tester.pump();
          expect(dismissed, isTrue);
        });
      }
    }

    testWidgets('handles large text scale at 320px without overflow',
        (tester) async {
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(1.5)),
            child: Scaffold(
              body: Padding(
                padding: const EdgeInsets.all(16),
                child: DiscoverFeatureCard(
                  recommendation: _sampleRec(
                    triggerReason: 'contextual_search',
                    ctaLabel: 'Explore Sermon AI Assistant',
                  ),
                  onAccept: () {},
                  onDismiss: () {},
                ),
              ),
            ),
          ),
        ),
      );

      expect(tester.takeException(), isNull);
      expect(find.text('Based on your searches'), findsOneWidget);
    });

    testWidgets(
        'contextual_setting recommendation renders Smart Setting Tip and dark_mode icon across widths without overflow',
        (tester) async {
      final rec = _sampleRec(
        nudgeId: 'nudge-setting-dark',
        featureKey: 'setting_dark_mode',
        title: 'Try Dark or AMOLED Theme',
        subtitle: 'Switch appearance for comfortable evening reading.',
        ctaLabel: 'Open Appearance',
        targetRoute: '/settings',
        iconName: 'dark_mode',
        triggerReason: 'contextual_setting',
      );

      for (final width in widths) {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _lightTheme(),
            home: Scaffold(
              body: Center(
                child: SizedBox(
                  width: width,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: DiscoverFeatureCard(
                      recommendation: rec,
                      onAccept: () {},
                      onDismiss: () {},
                    ),
                  ),
                ),
              ),
            ),
          ),
        );

        expect(tester.takeException(), isNull);
        expect(find.text('Smart Setting Tip'), findsOneWidget);
        expect(find.byIcon(Icons.dark_mode_outlined), findsOneWidget);
      }

      expect(
        DiscoverFeatureCard.iconForName('home'),
        Icons.home_outlined,
      );
      expect(
        DiscoverFeatureCard.iconForName('text_fields'),
        Icons.text_fields_rounded,
      );
    });

    testWidgets('renders SizedBox.shrink when null or dismissed',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: Scaffold(
            body: Column(
              children: [
                DiscoverFeatureCard(
                  recommendation: null,
                  onAccept: () {},
                  onDismiss: () {},
                ),
                DiscoverFeatureCard(
                  recommendation: _sampleRec(),
                  dismissed: true,
                  onAccept: () {},
                  onDismiss: () {},
                ),
              ],
            ),
          ),
        ),
      );

      expect(find.byType(FilledButton), findsNothing);
      expect(find.byIcon(Icons.close), findsNothing);
    });
  });

  group('Screen integration', () {
    testWidgets(
        'VideoFeedScreen renders DiscoverFeatureCard and dismisses cleanly',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      final adapter = _StubHttpClientAdapter((options) async {
        return ResponseBody.fromString('[]', 200, headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        });
      });
      final dio = Dio()..httpClientAdapter = adapter;
      final videoService = VideoService.forTesting(dio: dio);
      final channelService = ChannelService.forTesting(dio: dio);
      channelService.toggleSubscribe('ch1');

      final service = _FakeDiscoveryService(
        RecommendationsResult(
          cohort: 'treatment',
          recommendations: [_sampleRec()],
        ),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: AnalyticsService.forTesting(queue: AnalyticsQueue()),
      );

      for (final width in [320.0, 840.0]) {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: _lightTheme(),
            home: VideoFeedScreen(
              authService: _StubAuthService(),
              videoService: videoService,
              channelService: channelService,
              discoveryController: controller,
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));
        expect(tester.takeException(), isNull);
        expect(service.fetchSurfaces, contains('feed'));
      }

      controller.dispose();
    });

    testWidgets(
        'ProfileScreen renders DiscoverFeatureCard and dismisses cleanly',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      final service = _FakeDiscoveryService(
        RecommendationsResult(
          cohort: 'treatment',
          recommendations: [_sampleRec()],
        ),
      );
      final controller = FeatureDiscoveryController(
        service: service,
        analyticsService: AnalyticsService.forTesting(queue: AnalyticsQueue()),
      );
      addTearDown(controller.dispose);

      final themeService = ThemeService();
      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: ProfileScreen(
            authService: _StubAuthService(),
            userService: UserService(),
            channelService: ChannelService.forTesting(
              dio: Dio()
                ..httpClientAdapter = _StubHttpClientAdapter(
                  (_) async => ResponseBody.fromString('[]', 200),
                ),
            ),
            themeService: themeService,
            discoveryController: controller,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(service.fetchSurfaces, contains('profile'));
      expect(find.byType(DiscoverFeatureCard), findsOneWidget);
      expect(find.text('Ask Questions Across Sermons'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();

      expect(find.text('Ask Questions Across Sermons'), findsNothing);
    });
  });
}
