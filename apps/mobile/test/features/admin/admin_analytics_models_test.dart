import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/models/admin_analytics_models.dart';

void main() {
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
  });
}
