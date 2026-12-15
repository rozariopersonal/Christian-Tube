import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/models/admin_analytics_models.dart';
import 'package:mobile/features/admin/widgets/ai_search_quality_section.dart';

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

AiSearchQualityReport _healthyReport() {
  return const AiSearchQualityReport(
    days: 30,
    platform: 'all',
    generatedAt: '2026-12-14T00:00:00Z',
    vectorSearch: VectorSearchSummary(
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
        VectorSourceMetric(
          source: 'bible_search',
          label: 'Bible Search',
          namespace: 'default',
          searches: 4610,
          zeroResultCount: 175,
          zeroResultRatePct: 3.8,
          degradedCount: 0,
          degradedRatePct: 0.0,
          avgLatencyMs: 118,
          avgTopScore: 0.87,
        ),
      ],
    ),
    llmCalls: LlmCallsSummary(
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
        LlmModelMetric(
          model: 'gemini-2.5-flash',
          calls: 185,
          successCount: 173,
          successRatePct: 93.5,
          avgLatencyMs: 890,
          p95LatencyMs: 1640,
          totalTokens: 37000,
        ),
      ],
    ),
  );
}

AiSearchQualityReport _alertReport() {
  return const AiSearchQualityReport(
    days: 7,
    platform: 'android',
    generatedAt: '2026-12-14T00:00:00Z',
    vectorSearch: VectorSearchSummary(
      totalSearches: 2410,
      zeroResultCount: 549,
      zeroResultRatePct: 22.8,
      degradedCount: 212,
      degradedRatePct: 8.8,
      cacheHitRatePct: 14.2,
      avgLatencyMs: 412,
      p50LatencyMs: 290,
      p95LatencyMs: 1240,
      avgTopScore: null,
      totalResultClicks: 0,
      ctrPct: 0.0,
      avgClickedRank: null,
      reformulationCount: 694,
      reformulationRatePct: 28.8,
      bySource: [
        VectorSourceMetric(
          source: 'sermon_moments',
          label: '',
          namespace: 'video-chunks',
          searches: 1180,
          zeroResultCount: 371,
          zeroResultRatePct: 31.4,
          degradedCount: 143,
          degradedRatePct: 12.1,
          avgLatencyMs: 540,
          avgTopScore: null,
        ),
      ],
    ),
    llmCalls: LlmCallsSummary(
      totalCalls: 1180,
      successRatePct: 84.2,
      cacheHitRatePct: 11.0,
      fallbackRatePct: 18.6,
      errorRatePct: 15.8,
      avgLatencyMs: 1420,
      p50LatencyMs: 1180,
      p95LatencyMs: 3180,
      totalPromptTokens: 900000,
      totalCompletionTokens: 350000,
      totalTokens: 1250000,
      queryChangedRatePct: 61.2,
      byModel: [
        LlmModelMetric(
          model: 'gemini-2.5-flash-lite',
          calls: 960,
          successCount: 786,
          successRatePct: 81.9,
          avgLatencyMs: 1380,
          p95LatencyMs: 3250,
          totalTokens: 1249580,
        ),
        LlmModelMetric(
          model: 'gemini-2.5-flash',
          calls: 12,
          successCount: 12,
          successRatePct: 92.0,
          avgLatencyMs: 650,
          p95LatencyMs: 900,
          totalTokens: 420,
        ),
      ],
    ),
  );
}

AiSearchQualityReport _emptyReport() {
  return const AiSearchQualityReport(
    days: 7,
    platform: 'ios',
    generatedAt: '2026-12-14T00:00:00Z',
    vectorSearch: VectorSearchSummary.empty(),
    llmCalls: LlmCallsSummary.empty(),
  );
}

Widget _wrapSection(
  AiSearchQualityReport report,
  ThemeData theme, {
  double textScale = 1.0,
}) {
  return MaterialApp(
    theme: theme,
    builder: (context, child) {
      final data = MediaQuery.of(context);
      return MediaQuery(
        data: data.copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      );
    },
    home: Scaffold(
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: AiSearchQualitySection(report: report),
      ),
    ),
  );
}

void main() {
  group('AiSearchQualitySection formatting helpers', () {
    test('formats compact tokens and grouped integers accurately', () {
      expect(formatCompactTokens(420), '420');
      expect(formatCompactTokens(551200), '551.2K');
      expect(formatCompactTokens(1250000), '1.25M');

      expect(formatGroupedInt(980), '980');
      expect(formatGroupedInt(14820), '14,820');
      expect(formatGroupedInt(-1234567), '-1,234,567');
    });
  });

  group('AiSearchQualitySection responsive & theme checks', () {
    final themes = <(String, ThemeData)>[
      ('light', _lightTheme()),
      ('dark/AMOLED', _amoledTheme()),
    ];

    for (final (themeLabel, themeData) in themes) {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        testWidgets(
          'renders populated state without overflow at ${width}px ($themeLabel)',
          (tester) async {
            _setSurfaceSize(tester, width, 1200);

            await tester.pumpWidget(
              _wrapSection(_healthyReport(), themeData),
            );
            await tester.pumpAndSettle();

            expect(
              tester.takeException(),
              isNull,
              reason: 'Unexpected overflow/exception at $width ($themeLabel)',
            );

            // Header & subtitle
            expect(find.text('AI & Search Quality'), findsOneWidget);
            expect(find.text('30d · all'), findsOneWidget);

            // 6 KPI cards & exact values
            expect(find.text('Zero-Result Rate'), findsOneWidget);
            expect(find.text('5.2%'), findsOneWidget);
            expect(find.text('771 / 14,820'), findsOneWidget);

            expect(find.text('Vector CTR'), findsOneWidget);
            expect(find.text('62.0%'), findsOneWidget);
            expect(find.text('Avg rank #1.7'), findsOneWidget);

            expect(find.text('Reformulation Rate'), findsOneWidget);
            expect(find.text('11.4%'), findsOneWidget);
            expect(find.text('1,689 retries <30s'), findsOneWidget);

            expect(find.text('LLM p95 Latency'), findsOneWidget);
            expect(find.text('1,180ms'), findsOneWidget);
            expect(find.text('p50 460ms · avg 540ms'), findsOneWidget);

            expect(find.text('LLM Error Rate'), findsOneWidget);
            expect(find.text('2.6%'), findsOneWidget);
            expect(find.text('Fallback 3.1%'), findsOneWidget);

            expect(find.text('LLM Tokens'), findsOneWidget);
            expect(find.text('551.2K'), findsOneWidget);
            expect(find.text('Cache 28.5% · Enriched 78.4%'), findsOneWidget);

            // Vector Sources cards
            expect(find.text('Vector Sources'), findsOneWidget);
            expect(find.text('Avg score 0.84'), findsOneWidget);
            expect(find.text('Video Search'), findsOneWidget);
            expect(find.text('videos'), findsOneWidget);
            expect(find.text('6,940 searches'), findsOneWidget);
            expect(find.text('Zero-Result 4.1%'), findsOneWidget);
            expect(find.text('Degraded 0.2%'), findsOneWidget);
            expect(find.text('Avg Latency 132ms'), findsOneWidget);
            expect(find.text('Top Score 0.86'), findsOneWidget);
            expect(find.text('Bible Search'), findsOneWidget);

            // LLM Models cards
            expect(find.text('LLM Models'), findsOneWidget);
            expect(find.text('551.2K tokens'), findsOneWidget);
            expect(find.text('gemini-2.5-flash-lite'), findsOneWidget);
            expect(find.text('3,085 calls'), findsOneWidget);
            expect(find.text('98.1% ok'), findsOneWidget);
            expect(find.text('p95 1,090ms'), findsOneWidget);
            expect(find.text('514.2K tokens'), findsOneWidget);

            // Verify adaptive column count & side-by-side breakdown layout
            final zeroPos = tester.getTopLeft(find.text('Zero-Result Rate'));
            final ctrPos = tester.getTopLeft(find.text('Vector CTR'));
            final reformPos =
                tester.getTopLeft(find.text('Reformulation Rate'));
            final p95Pos = tester.getTopLeft(find.text('LLM p95 Latency'));
            final vectorHeaderPos =
                tester.getTopLeft(find.text('Vector Sources'));
            final llmHeaderPos = tester.getTopLeft(find.text('LLM Models'));

            if (width >= 840) {
              // Expanded: 6 KPI columns (all on row 1) + side-by-side breakdown
              expect((p95Pos.dy - zeroPos.dy).abs(), lessThan(4.0));
              expect(llmHeaderPos.dx, greaterThan(vectorHeaderPos.dx));
              expect((llmHeaderPos.dy - vectorHeaderPos.dy).abs(), lessThan(4.0));
            } else if (width >= 600) {
              // Medium: 3 KPI columns (3rd on row 1, 4th on row 2) + stacked
              expect((reformPos.dy - zeroPos.dy).abs(), lessThan(4.0));
              expect(p95Pos.dy, greaterThan(zeroPos.dy + 20.0));
              expect(llmHeaderPos.dy, greaterThan(vectorHeaderPos.dy));
            } else {
              // Compact: 2 KPI columns (2nd on row 1, 3rd on row 2) + stacked
              expect((ctrPos.dy - zeroPos.dy).abs(), lessThan(4.0));
              expect(reformPos.dy, greaterThan(zeroPos.dy + 20.0));
              expect(llmHeaderPos.dy, greaterThan(vectorHeaderPos.dy));
            }
          },
        );

        testWidgets(
          'renders empty state without overflow at ${width}px ($themeLabel)',
          (tester) async {
            _setSurfaceSize(tester, width, 900);

            await tester.pumpWidget(
              _wrapSection(_emptyReport(), themeData),
            );
            await tester.pumpAndSettle();

            expect(
              tester.takeException(),
              isNull,
              reason: 'Unexpected overflow/exception in empty state at $width ($themeLabel)',
            );
            expect(find.text('AI & Search Quality'), findsOneWidget);
            expect(find.text('7d · ios'), findsOneWidget);
            expect(
              find.text('No AI or vector search events in this window'),
              findsOneWidget,
            );
            expect(
              find.text(
                'Vector queries (Video, Bible, Sermon Moments) and Gemini query expansions will appear here automatically.',
              ),
              findsOneWidget,
            );
            expect(find.text('Zero-Result Rate'), findsNothing);
          },
        );
      }
    }

    testWidgets(
      'renders high-friction thresholds, null averages, M/small tokens, and large text scale at 320px without overflow',
      (tester) async {
        _setSurfaceSize(tester, 320, 1200);

        await tester.pumpWidget(
          _wrapSection(_alertReport(), _lightTheme(), textScale: 1.6),
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.text('7d · android'), findsOneWidget);
        expect(find.text('22.8%'), findsOneWidget);
        expect(find.text('No clicks yet'), findsOneWidget);
        expect(find.text('28.8%'), findsOneWidget);
        expect(find.text('15.8%'), findsOneWidget);
        expect(find.text('1.25M'), findsOneWidget);
        expect(find.text('sermon_moments'), findsOneWidget);
        expect(find.text('Degraded 12.1%'), findsOneWidget);
        expect(find.text('Top Score —'), findsOneWidget);
        expect(find.text('81.9% ok'), findsOneWidget);
        expect(find.text('92.0% ok'), findsOneWidget);
        expect(find.text('420 tokens'), findsOneWidget);
      },
    );

    testWidgets('renders empty source/model sublist messages cleanly', (tester) async {
      _setSurfaceSize(tester, 600, 900);
      const partialReport = AiSearchQualityReport(
        days: 30,
        platform: 'web',
        generatedAt: '2026-12-14T00:00:00Z',
        vectorSearch: VectorSearchSummary(
          totalSearches: 5,
          zeroResultCount: 0,
          zeroResultRatePct: 0,
          degradedCount: 0,
          degradedRatePct: 0,
          cacheHitRatePct: 0,
          avgLatencyMs: 50,
          p50LatencyMs: 45,
          p95LatencyMs: 90,
          avgTopScore: 0.91,
          totalResultClicks: 2,
          ctrPct: 40,
          avgClickedRank: 1.0,
          reformulationCount: 0,
          reformulationRatePct: 0,
          bySource: [],
        ),
        llmCalls: LlmCallsSummary.empty(),
      );

      await tester.pumpWidget(_wrapSection(partialReport, _lightTheme()));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('No vector search sources recorded.'), findsOneWidget);
      expect(find.text('No LLM calls recorded.'), findsOneWidget);
    });
  });
}
