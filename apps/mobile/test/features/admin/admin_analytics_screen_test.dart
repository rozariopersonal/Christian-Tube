import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/controllers/admin_analytics_controller.dart';
import 'package:mobile/features/admin/models/admin_analytics_models.dart';
import 'package:mobile/features/admin/models/usage_trends_models.dart';
import 'package:mobile/features/admin/screens/admin_analytics_screen.dart';
import 'package:mobile/features/admin/services/admin_analytics_route_guard.dart';
import 'package:mobile/features/admin/services/admin_analytics_service.dart';
import 'package:mobile/features/admin/widgets/analytics_heatmap_sections.dart';
import 'package:mobile/features/admin/widgets/usage_trends_ops_panel.dart';
import 'package:mobile/features/admin/widgets/usage_trends_section.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';

void _setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData _lightTheme() => ThemeData(
      brightness: Brightness.light,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppTokens.light.accent,
        brightness: Brightness.light,
      ),
      extensions: const [AppTokens.light],
    );

ThemeData _amoledTheme() => ThemeData(
      brightness: Brightness.dark,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppTokens.dark.accent,
        brightness: Brightness.dark,
      ),
      extensions: [
        AppTokens.dark.copyWith(background: const Color(0xFF000000)),
      ],
    );

class _FakeAdapter implements HttpClientAdapter {
  final Map<String, dynamic> body;
  String? lastUri;

  _FakeAdapter(this.body);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastUri = options.uri.toString();
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _FakeApiClient implements ApiClient {
  @override
  late final Dio dio;

  _FakeApiClient(HttpClientAdapter adapter) {
    dio = Dio(BaseOptions(baseUrl: 'https://example.test'));
    dio.httpClientAdapter = adapter;
  }
}

class _FakeAdminAnalyticsService extends AdminAnalyticsService {
  int heatmapCalls = 0;
  int aiSearchQualityCalls = 0;
  int? lastDays;
  String? lastPlatform;
  int rollupCalls = 0;
  bool throwOnAiSearchQuality = false;

  @override
  Future<HeatmapReport> getHeatmap({
    int days = 30,
    String platform = 'all',
  }) async {
    heatmapCalls += 1;
    lastDays = days;
    lastPlatform = platform;
    return _sampleHeatmap(days: days, platform: platform);
  }

  @override
  Future<SettingsHeatmapReport> getSettings({
    int days = 30,
    String platform = 'all',
  }) async {
    return _sampleSettings(days: days, platform: platform);
  }

  @override
  Future<ActivityGridReport> getActivityGrid({
    int days = 30,
    String platform = 'all',
    int tzOffsetMinutes = 0,
    String timeBasis = 'ops',
    String? featureKey,
  }) async {
    return _sampleActivityGrid(days: days, platform: platform);
  }

  @override
  Future<HiddenGemsReport> getHiddenGems({
    int days = 30,
    String platform = 'all',
  }) async {
    return _sampleHiddenGems(days: days, platform: platform);
  }

  @override
  Future<AiSearchQualityReport> fetchAiSearchQuality({
    required int days,
    required String platform,
  }) async {
    aiSearchQualityCalls += 1;
    if (throwOnAiSearchQuality) {
      throw Exception('AI search quality endpoint unavailable');
    }
    return _sampleAiSearchQuality(days: days, platform: platform);
  }

  @override
  Future<UsageTrendsData> fetchUsageTrends({
    int days = 30,
    String platform = 'all',
    int tzOffsetMinutes = 0,
    String timeBasis = 'ops',
  }) async {
    return const UsageTrendsData.empty();
  }

  @override
  Future<RollupResult> runRollup({int days = 30}) async {
    rollupCalls += 1;
    return RollupResult(daysProcessed: days, rowsUpserted: 42);
  }
}

class _FakeAdminAnalyticsController extends AdminAnalyticsController {
  final List<int> setDaysCalls = [];
  final List<String> setPlatformCalls = [];
  int loadCalls = 0;

  _FakeAdminAnalyticsController({required AdminAnalyticsState initialState})
      : super(service: _FakeAdminAnalyticsService(), initialState: initialState);

  @override
  Future<void> load() async {
    loadCalls += 1;
  }

  @override
  Future<void> setDays(int days) async {
    setDaysCalls.add(days);
    await super.setDays(days);
  }

  @override
  Future<void> setPlatform(String platform) async {
    setPlatformCalls.add(platform);
    await super.setPlatform(platform);
  }
}

HeatmapReport _sampleHeatmap({int days = 30, String platform = 'all'}) {
  return HeatmapReport(
    days: days,
    platform: platform,
    generatedAt: '2026-12-14T04:00:00.000Z',
    totalActiveActors: 124,
    totalEvents: 980,
    avgSessionDwellSec: 42.5,
    features: const [
      FeatureHeatmapRow(
        featureKey: 'bible_reader',
        label: 'Bible Reader',
        activeActors: 92,
        adoptionPct: 74.2,
        totalEvents: 520,
        eventsPerUser: 5.7,
        avgDwellSec: 88.0,
        repeat7dPct: 61.5,
        hiddenGemScore: 9.8,
        trendDeltaPct: 12.4,
      ),
      FeatureHeatmapRow(
        featureKey: 'video_feed',
        label: 'Video Feed',
        activeActors: 80,
        adoptionPct: 64.5,
        totalEvents: 460,
        eventsPerUser: 5.8,
        avgDwellSec: 36.2,
        repeat7dPct: 48.0,
        hiddenGemScore: 6.4,
        trendDeltaPct: -4.2,
      ),
    ],
    nudgeSummary: const NudgeFunnelSummary(
      totalShown: 200,
      totalClicked: 48,
      totalDismissed: 60,
      totalConverted: 28,
      ctrPct: 24.0,
      treatmentConversionPct: 14.0,
      holdoutConversionPct: 5.6,
      liftPct: 8.4,
    ),
  );
}

HiddenGemsReport _sampleHiddenGems({int days = 30, String platform = 'all'}) {
  return HiddenGemsReport(
    days: days,
    platform: platform,
    generatedAt: '2026-12-14T04:00:00.000Z',
    totalActiveActors: 124,
    gems: const [
      FeatureHeatmapRow(
        featureKey: 'verse_study',
        label: 'Verse Study',
        activeActors: 18,
        adoptionPct: 14.5,
        totalEvents: 112,
        eventsPerUser: 6.2,
        avgDwellSec: 95.0,
        repeat7dPct: 55.0,
        hiddenGemScore: 24.5,
        trendDeltaPct: 18.0,
      ),
    ],
  );
}

SettingsHeatmapReport _sampleSettings({int days = 30, String platform = 'all'}) {
  return SettingsHeatmapReport(
    days: days,
    platform: platform,
    generatedAt: '2026-12-14T04:00:00.000Z',
    settings: const [
      SettingHeatmapRow(
        settingKey: 'bible_font_size',
        defaultValue: '16',
        uniqueChangers: 40,
        totalChanges: 58,
        nonDefaultPct: 72.5,
        toggleChurnPct: 15.0,
        distribution: [
          SettingDistributionItem(
            value: '18',
            count: 22,
            pct: 55.0,
            isDefault: false,
          ),
          SettingDistributionItem(
            value: '16',
            count: 11,
            pct: 27.5,
            isDefault: true,
          ),
        ],
      ),
    ],
  );
}

ActivityGridReport _sampleActivityGrid({int days = 30, String platform = 'all'}) {
  final cells = <ActivityGridCell>[
    for (int dow = 0; dow < 7; dow++)
      for (int hour = 0; hour < 24; hour++)
        ActivityGridCell(
          dow: dow,
          hour: hour,
          events: (dow == 0 && hour == 10) ? 35 : (hour % 4 == 0 ? 8 : 0),
          uniqueActors: (dow == 0 && hour == 10) ? 14 : 3,
        ),
  ];
  return ActivityGridReport(
    days: days,
    platform: platform,
    generatedAt: '2026-12-14T04:00:00.000Z',
    maxEvents: 35,
    cells: cells,
  );
}

AiSearchQualityReport _sampleAiSearchQuality({
  int days = 30,
  String platform = 'all',
}) {
  return AiSearchQualityReport(
    days: days,
    platform: platform,
    generatedAt: '2026-12-14T04:00:00.000Z',
    vectorSearch: const VectorSearchSummary(
      totalSearches: 14820,
      zeroResultCount: 771,
      zeroResultRatePct: 5.2,
      degradedCount: 59,
      degradedRatePct: 0.4,
      cacheHitRatePct: 34.6,
      avgLatencyMs: 148,
      p50LatencyMs: 112,
      p95LatencyMs: 340,
      avgTopScore: 0.84,
      totalResultClicks: 9188,
      ctrPct: 62.0,
      avgClickedRank: 1.7,
      reformulationCount: 1689,
      reformulationRatePct: 11.4,
      bySource: [
        VectorSourceMetric(
          source: 'video_vector',
          label: 'Video Search',
          namespace: 'videos',
          searches: 6940,
          zeroResultCount: 285,
          zeroResultRatePct: 4.1,
          degradedCount: 14,
          degradedRatePct: 0.2,
          avgLatencyMs: 132,
          avgTopScore: 0.86,
        ),
      ],
    ),
    llmCalls: const LlmCallsSummary(
      totalCalls: 3270,
      successRatePct: 97.4,
      cacheHitRatePct: 28.5,
      fallbackRatePct: 3.1,
      errorRatePct: 2.6,
      avgLatencyMs: 540,
      p50LatencyMs: 460,
      p95LatencyMs: 1180,
      totalPromptTokens: 412800,
      totalCompletionTokens: 138400,
      totalTokens: 551200,
      queryChangedRatePct: 78.4,
      byModel: [
        LlmModelMetric(
          model: 'gemini-2.5-flash-lite',
          calls: 3085,
          successCount: 3026,
          successRatePct: 98.1,
          avgLatencyMs: 510,
          p95LatencyMs: 1090,
          totalTokens: 514200,
        ),
      ],
    ),
  );
}

AdminAnalyticsState _populatedState() {
  return AdminAnalyticsState(
    days: 30,
    platform: 'all',
    heatmap: _sampleHeatmap(),
    hiddenGems: _sampleHiddenGems(),
    settings: _sampleSettings(),
    activityGrid: _sampleActivityGrid(),
    aiSearchQuality: _sampleAiSearchQuality(),
  );
}

void main() {
  group('adminAnalyticsRedirect', () {
    test('redirects non-admin users to /profile and allows admins', () {
      expect(adminAnalyticsRedirect(false), '/profile');
      expect(adminAnalyticsRedirect(true), isNull);
    });
  });

  group('AdminAnalyticsService', () {
    test('fetchAiSearchQuality calls ai-search-quality endpoint and parses response', () async {
      final adapter = _FakeAdapter({
        'days': 14,
        'platform': 'android',
        'generatedAt': '2026-12-14T00:00:00Z',
        'vectorSearch': {
          'totalSearches': 42,
          'zeroResultCount': 2,
          'zeroResultRatePct': 4.8,
          'bySource': [],
        },
        'llmCalls': {
          'totalCalls': 10,
          'totalTokens': 2400,
          'byModel': [],
        },
      });
      final service = AdminAnalyticsService(apiClient: _FakeApiClient(adapter));

      final report = await service.fetchAiSearchQuality(
        days: 14,
        platform: 'android',
      );

      expect(
        adapter.lastUri,
        'https://example.test/api/admin/analytics/ai-search-quality?days=14&platform=android',
      );
      expect(report.days, 14);
      expect(report.platform, 'android');
      expect(report.vectorSearch.totalSearches, 42);
      expect(report.llmCalls.totalTokens, 2400);
    });
  });

  group('AdminAnalyticsController', () {
    test('loads all reports and updates filters + rollup', () async {
      final service = _FakeAdminAnalyticsService();
      final controller = AdminAnalyticsController(service: service);
      addTearDown(controller.dispose);

      await controller.load();
      expect(service.heatmapCalls, 1);
      expect(service.aiSearchQualityCalls, 1);
      expect(controller.state.heatmap?.totalActiveActors, 124);
      expect(controller.state.settings?.settings.length, 1);
      expect(controller.state.hiddenGems?.gems.length, 1);
      expect(controller.state.activityGrid?.cells.length, 168);
      expect(controller.state.aiSearchQuality?.vectorSearch.totalSearches, 14820);

      await controller.setDays(7);
      expect(controller.state.days, 7);
      expect(service.lastDays, 7);
      expect(service.heatmapCalls, 2);
      expect(controller.state.aiSearchQuality?.days, 7);

      await controller.setPlatform('android');
      expect(controller.state.platform, 'android');
      expect(service.lastPlatform, 'android');
      expect(service.heatmapCalls, 2);
      expect(controller.state.aiSearchQuality?.platform, 'android');

      final rollup = await controller.runRollup();
      expect(rollup?.rowsUpserted, 42);
      expect(service.rollupCalls, 1);
      expect(service.heatmapCalls, 3);
    });

    test('falls back aiSearchQuality to null when fetchAiSearchQuality fails without failing load', () async {
      final service = _FakeAdminAnalyticsService();
      final controller = AdminAnalyticsController(service: service);
      addTearDown(controller.dispose);

      await controller.load();
      expect(controller.state.aiSearchQuality, isNotNull);

      service.throwOnAiSearchQuality = true;
      await controller.setDays(7);

      expect(controller.state.errorMessage, isNull);
      expect(controller.state.heatmap, isNotNull);
      expect(controller.state.aiSearchQuality, isNull);
    });
  });

  group('AdminAnalyticsScreen responsive & theme checks', () {
    final themes = <(String, ThemeData)>[
      ('light', _lightTheme()),
      ('dark/AMOLED', _amoledTheme()),
    ];

    for (final (themeLabel, themeData) in themes) {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        testWidgets(
            'renders KPI, Hidden Gems, Feature Heatmap, and Settings without overflow at ${width}px ($themeLabel)',
            (tester) async {
          _setSurfaceSize(tester, width, 900);
          final controller =
              _FakeAdminAnalyticsController(initialState: _populatedState());
          addTearDown(controller.dispose);

          await tester.pumpWidget(
            MaterialApp(
              theme: themeData,
              home: AdminAnalyticsScreen(controller: controller),
            ),
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull,
              reason: 'Unexpected exception/overflow at $width ($themeLabel)');
          expect(find.byIcon(Icons.arrow_back), findsNothing);
          expect(find.text('Android Analytics'), findsOneWidget);

          // KPI values
          expect(find.text('124'), findsOneWidget);
          expect(find.text('980'), findsOneWidget);
          expect(find.text('42.5s'), findsOneWidget);
          expect(find.text('+8.4%'), findsOneWidget);

          // Hidden Gems
          expect(find.text('Hidden Gems'), findsOneWidget);
          expect(find.text('Verse Study'), findsOneWidget);
          expect(find.text('Score 24.5'), findsOneWidget);

          // Feature Heatmap rows
          expect(find.text('Feature Usage Heatmap'), findsOneWidget);
          expect(find.text('Bible Reader'), findsOneWidget);
          expect(find.text('Video Feed'), findsOneWidget);

          // Scroll down to verify Settings section & Activity Grid render cleanly
          await tester.scrollUntilVisible(
            find.text('bible_font_size'),
            250,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
          expect(find.text('Settings Usage & Toggle Churn'), findsOneWidget);
          expect(find.text('bible_font_size'), findsOneWidget);
          expect(find.text('Churn 15.0%'), findsOneWidget);

          // Scroll further down to verify AI & Search Quality section renders cleanly
          await tester.scrollUntilVisible(
            find.text('AI & Search Quality'),
            250,
            scrollable: find.byType(Scrollable).first,
          );
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull,
              reason: 'Unexpected exception/overflow in AI section at $width ($themeLabel)');
          expect(find.text('AI & Search Quality'), findsOneWidget);
          expect(find.text('30d · all'), findsOneWidget);
        });
      }
    }

    testWidgets('tapping 7d filter chip calls controller.setDays(7)',
        (tester) async {
      _setSurfaceSize(tester, 600, 900);
      final controller =
          _FakeAdminAnalyticsController(initialState: _populatedState());
      addTearDown(controller.dispose);

      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: AdminAnalyticsScreen(controller: controller),
        ),
      );
      await tester.pumpAndSettle();

      final chips = tester.widgetList<AppChoiceChip>(
        find.byType(AppChoiceChip),
      );
      expect(
        chips.map((chip) => chip.label),
        orderedEquals(['7d', '14d', '30d', '90d']),
      );
      expect(chips.singleWhere((chip) => chip.selected).label, '30d');

      await tester.tap(find.text('7d'));
      await tester.pumpAndSettle();

      expect(controller.setDaysCalls, [7]);
      expect(controller.state.days, 7);
    });


    testWidgets('activity feature choice has a full touch target at phone width',
        (tester) async {
      _setSurfaceSize(tester, 320, 700);
      final changes = <String?>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: Scaffold(
            body: ActivityGridSection(
              report: _sampleActivityGrid(),
              onFeatureChanged: changes.add,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Activity feature'), findsOneWidget);
      final dropdown = find.byWidgetPredicate(
        (widget) => widget is DropdownButton<String>,
      );
      expect(tester.getSize(dropdown).height, greaterThanOrEqualTo(48));
      await tester.tap(dropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Shorts').last);
      await tester.pumpAndSettle();

      expect(changes, ['shorts']);
      expect(tester.takeException(), isNull);
    });

    testWidgets('uses shared time-basis chips without repeating the selected action',
        (tester) async {
      _setSurfaceSize(tester, 320, 700);
      final changes = <AdminTimeMode>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: _lightTheme(),
          home: Scaffold(
            body: UsageTrendsSection(
              data: null,
              timeMode: AdminTimeMode.ops,
              localTzOffsetMinutes: 330,
              enabled: true,
              onTimeModeChanged: changes.add,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final chips = tester.widgetList<AppChoiceChip>(
        find.byType(AppChoiceChip),
      );
      expect(chips.length, 3);
      expect(
        chips.singleWhere((chip) => chip.selected).label,
        AdminTimeMode.ops.shortLabel,
      );
      await tester.tap(find.text(AdminTimeMode.ops.shortLabel));
      expect(changes, isEmpty);
      await tester.tap(find.text(AdminTimeMode.utc.shortLabel));
      expect(changes, [AdminTimeMode.utc]);
      expect(tester.takeException(), isNull);
    });
    testWidgets('traffic panel labels confirmed low data but not legacy or lagged zero',
        (tester) async {
      _setSurfaceSize(tester, 320, 700);
      for (final coverage in [null, 'insufficient_data', 'observed']) {
        final observed = coverage == 'observed';
        await tester.pumpWidget(
          MaterialApp(
            theme: _lightTheme(),
            home: Scaffold(
              body: MaintenanceReadinessPanel(
                days: 30,
                livePulse: LivePulseData(
                  activeActorsLast15m: observed ? 3 : 0,
                  typicalActorsForSlot: 12,
                  status: 'quiet',
                  dataStatus: coverage,
                  safeToDeployNow: !observed,
                ),
                recommendedWindows: const [],
                avoidPeaks: const [],
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          find.text(observed ? 'Low observed traffic' : 'Insufficient data'),
          findsOneWidget,
        );
        expect(
          find.text('3 active in the last 15 minutes'),
          observed ? findsOneWidget : findsNothing,
        );
        expect(find.text('0 active in the last 15 minutes'), findsNothing);
        expect(find.textContaining('SAFE TO DEPLOY'), findsNothing);
        expect(tester.takeException(), isNull);
      }
    });

  });
}
