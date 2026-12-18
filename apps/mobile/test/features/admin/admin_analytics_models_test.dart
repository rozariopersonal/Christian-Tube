import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/models/admin_analytics_models.dart';

import 'package:mobile/features/admin/models/usage_trends_models.dart';

void main() {
  test('pulse requires confirmed observation and treats unknown status as unavailable', () {
    final legacy = LivePulseData.fromJson({
      'status': 'quiet',
      'activeActorsLast15m': 0,
      'safeToDeployNow': true,
    });
    expect(legacy.hasObservedTraffic, isFalse);
    expect(const LivePulseData.empty().hasObservedTraffic, isFalse);
    expect(const LivePulseData.empty().safeToDeployNow, isFalse);
    expect(
      LivePulseData.fromJson({'status': 'new_server_status', 'dataStatus': 'observed'})
          .hasObservedTraffic,
      isFalse,
    );
    expect(
      LivePulseData.fromJson({'status': 'quiet', 'dataStatus': 'observed'})
          .hasObservedTraffic,
      isTrue,
    );
  });

  group('AdminAnalyticsModels.fromJson', () {
    test('parses HeatmapReport with features and nudgeSummary', () {
      final report = HeatmapReport.fromJson({
        'days': 30,
        'platform': 'all',
        'generatedAt': '2026-12-14T00:00:00Z',
        'totalActiveActors': 120,
        'totalEvents': 4500,
        'avgSessionDwellSec': 42.5,
        'features': [
          {
            'featureKey': 'video',
            'label': 'Videos',
            'activeActors': 100,
            'adoptionPct': 83.3,
            'totalEvents': 2000,
            'eventsPerUser': 20.0,
            'avgDwellSec': 60.0,
            'repeat7dPct': 50.0,
            'hiddenGemScore': 12.0,
            'trendDeltaPct': 5.5,
          },
        ],
        'nudgeSummary': {
          'totalShown': 50,
          'totalClicked': 10,
          'totalDismissed': 5,
          'totalConverted': 4,
          'ctrPct': 20.0,
          'treatmentConversionPct': 8.0,
          'holdoutConversionPct': 2.0,
          'liftPct': 300.0,
        },
      });

      expect(report.days, 30);
      expect(report.platform, 'all');
      expect(report.totalActiveActors, 120);
      expect(report.features, hasLength(1));
      expect(report.features.first.featureKey, 'video');
      expect(report.features.first.adoptionPct, 83.3);
      expect(report.nudgeSummary.totalShown, 50);
      expect(report.nudgeSummary.liftPct, 300.0);
    });

    test('parses populated AiSearchQualityReport.fromJson', () {
      final report = AiSearchQualityReport.fromJson(const {
        'days': 30,
        'platform': 'all',
        'generatedAt': '2026-12-14T00:00:00Z',
        'vectorSearch': {
          'totalSearches': 14820,
          'zeroResultCount': 771,
          'zeroResultRatePct': 5.2,
          'degradedCount': 59,
          'degradedRatePct': 0.4,
          'cacheHitRatePct': 34.6,
          'avgLatencyMs': 148,
          'p50LatencyMs': 112,
          'p95LatencyMs': 340,
          'avgTopScore': 0.84,
          'totalResultClicks': 9188,
          'ctrPct': 62.0,
          'avgClickedRank': 1.7,
          'reformulationCount': 1689,
          'reformulationRatePct': 11.4,
          'bySource': [
            {
              'source': 'video_vector',
              'label': 'Video Search',
              'namespace': 'videos',
              'searches': 6940,
              'zeroResultCount': 285,
              'zeroResultRatePct': 4.1,
              'degradedCount': 14,
              'degradedRatePct': 0.2,
              'avgLatencyMs': 132,
              'avgTopScore': 0.86,
            },
            {
              'source': 'bible_search',
              'label': 'Bible Search',
              'namespace': 'default',
              'searches': 120,
              'zeroResultCount': 120,
              'zeroResultRatePct': 100.0,
              'degradedCount': 0,
              'degradedRatePct': 0.0,
              'avgLatencyMs': 95,
              'avgTopScore': null,
            },
          ],
        },
        'llmCalls': {
          'totalCalls': 3270,
          'successRatePct': 97.4,
          'cacheHitRatePct': 28.5,
          'fallbackRatePct': 3.1,
          'errorRatePct': 2.6,
          'avgLatencyMs': 540,
          'p50LatencyMs': 460,
          'p95LatencyMs': 1180,
          'totalPromptTokens': 412800,
          'totalCompletionTokens': 138400,
          'totalTokens': 551200,
          'queryChangedRatePct': 78.4,
          'byModel': [
            {
              'model': 'gemini-2.5-flash-lite',
              'calls': 3085,
              'successCount': 3026,
              'successRatePct': 98.1,
              'avgLatencyMs': 510,
              'p95LatencyMs': 1090,
              'totalTokens': 514200,
            },
          ],
        },
      });

      expect(report.isEmpty, isFalse);
      expect(report.days, 30);
      expect(report.platform, 'all');
      expect(report.generatedAt, '2026-12-14T00:00:00Z');

      expect(report.vectorSearch.totalSearches, 14820);
      expect(report.vectorSearch.zeroResultCount, 771);
      expect(report.vectorSearch.zeroResultRatePct, 5.2);
      expect(report.vectorSearch.degradedCount, 59);
      expect(report.vectorSearch.degradedRatePct, 0.4);
      expect(report.vectorSearch.cacheHitRatePct, 34.6);
      expect(report.vectorSearch.avgLatencyMs, 148);
      expect(report.vectorSearch.p50LatencyMs, 112);
      expect(report.vectorSearch.p95LatencyMs, 340);
      expect(report.vectorSearch.avgTopScore, 0.84);
      expect(report.vectorSearch.totalResultClicks, 9188);
      expect(report.vectorSearch.ctrPct, 62.0);
      expect(report.vectorSearch.avgClickedRank, 1.7);
      expect(report.vectorSearch.reformulationCount, 1689);
      expect(report.vectorSearch.reformulationRatePct, 11.4);
      expect(report.vectorSearch.bySource, hasLength(2));
      expect(report.vectorSearch.bySource[0].source, 'video_vector');
      expect(report.vectorSearch.bySource[0].label, 'Video Search');
      expect(report.vectorSearch.bySource[0].namespace, 'videos');
      expect(report.vectorSearch.bySource[0].searches, 6940);
      expect(report.vectorSearch.bySource[0].avgTopScore, 0.86);
      expect(report.vectorSearch.bySource[1].avgTopScore, isNull);

      expect(report.llmCalls.totalCalls, 3270);
      expect(report.llmCalls.successRatePct, 97.4);
      expect(report.llmCalls.cacheHitRatePct, 28.5);
      expect(report.llmCalls.fallbackRatePct, 3.1);
      expect(report.llmCalls.errorRatePct, 2.6);
      expect(report.llmCalls.avgLatencyMs, 540);
      expect(report.llmCalls.p50LatencyMs, 460);
      expect(report.llmCalls.p95LatencyMs, 1180);
      expect(report.llmCalls.totalPromptTokens, 412800);
      expect(report.llmCalls.totalCompletionTokens, 138400);
      expect(report.llmCalls.totalTokens, 551200);
      expect(report.llmCalls.queryChangedRatePct, 78.4);
      expect(report.llmCalls.byModel, hasLength(1));
      expect(report.llmCalls.byModel.first.model, 'gemini-2.5-flash-lite');
      expect(report.llmCalls.byModel.first.calls, 3085);
      expect(report.llmCalls.byModel.first.successCount, 3026);
      expect(report.llmCalls.byModel.first.successRatePct, 98.1);
      expect(report.llmCalls.byModel.first.avgLatencyMs, 510);
      expect(report.llmCalls.byModel.first.p95LatencyMs, 1090);
      expect(report.llmCalls.byModel.first.totalTokens, 514200);
    });

    test('parses empty AiSearchQualityReport.fromJson and handles missing sub-objects', () {
      final zeroReport = AiSearchQualityReport.fromJson(const {
        'days': 7,
        'platform': 'ios',
        'generatedAt': '2026-12-14T00:00:00Z',
        'vectorSearch': {
          'totalSearches': 0,
          'avgTopScore': null,
          'avgClickedRank': null,
          'bySource': [],
        },
        'llmCalls': {
          'totalCalls': 0,
          'byModel': [],
        },
      });

      expect(zeroReport.isEmpty, isTrue);
      expect(zeroReport.days, 7);
      expect(zeroReport.platform, 'ios');
      expect(zeroReport.vectorSearch.totalSearches, 0);
      expect(zeroReport.vectorSearch.avgTopScore, isNull);
      expect(zeroReport.vectorSearch.avgClickedRank, isNull);
      expect(zeroReport.vectorSearch.bySource, isEmpty);
      expect(zeroReport.llmCalls.totalCalls, 0);
      expect(zeroReport.llmCalls.byModel, isEmpty);

      final missingSubObjects = AiSearchQualityReport.fromJson(const {});
      expect(missingSubObjects.isEmpty, isTrue);
      expect(missingSubObjects.days, 0);
      expect(missingSubObjects.platform, 'android');
      expect(missingSubObjects.vectorSearch.bySource, isEmpty);
      expect(missingSubObjects.llmCalls.byModel, isEmpty);
    });
  });
}
