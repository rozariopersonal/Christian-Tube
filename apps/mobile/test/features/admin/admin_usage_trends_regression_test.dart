import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/controllers/admin_analytics_controller.dart';
import 'package:mobile/features/admin/models/usage_trends_models.dart';
import 'package:mobile/features/admin/services/admin_analytics_service.dart';
import 'package:mobile/features/admin/widgets/usage_trends_chart.dart';
import 'package:mobile/features/admin/widgets/usage_trends_insights_panels.dart';
import 'package:mobile/features/admin/widgets/usage_trends_ops_panel.dart';
import 'package:mobile/features/admin/widgets/usage_trends_section.dart';

Map<String, dynamic> _data({
  String pulse = 'normal',
  bool detailed = true,
  double stickiness = 28,
  double trend = 12,
}) => {
  'days': 14,
  'platform': 'android',
  'tzOffsetMinutes': 330,
  'timeBasis': 'ops',
  'generatedAt': '2026-12-14T00:00:00Z',
  'summary': {
    'avgDau': '9.5',
    'wau': '44',
    'mau': 120,
    'stickinessPct': stickiness,
    'totalSessions': 160,
    'avgSessionSec': 172,
    'sessionsPerUserPerDay': 1.2,
    'dauTrendDeltaPct': trend,
    'eventsTrendDeltaPct': 4,
    'livePulse': {
      'activeActorsLast15m': 4,
      'typicalActorsForSlot': '6.5',
      'status': pulse,
      'safeToDeployNow': false,
    },
  },
  if (detailed) ...{
    'dailySeries': [
      for (final (date, dau, returning, newActors, avg) in [
        ('2026-12-12', 7, 5, 2, 6.0),
        ('2026-12-13', 12, 8, 4, 9.5),
        ('2026-12-14', 14, 9, 5, 11.0),
        ('', 3, 0, 0, 9.0),
      ])
        {
          'date': date,
          'dau': dau,
          'newActors': newActors,
          'returningActors': returning,
          'events': dau * 3,
          'sessions': dau,
          'avgSessionSec': 173,
          'ma7Dau': avg,
          'byPlatform': {'android': dau},
        },
    ],
    'maintenanceWindows': {
      'recommended': [
        for (final (rank, dow, risk) in [
          (1, 0, 'low'), (2, 1, 'medium'), (3, 2, 'high'),
        ])
          {
            'rank': rank,
            'dow': dow,
            'startHour': 3,
            'endHour': 5,
            'localLabel': 'Quiet slot $rank',
            'utcLabel': 'UTC slot $rank',
            'avgActiveActors': 1.2,
            'pctOfDailyPeak': rank * 12,
            'risk': risk,
          },
      ],
      'avoidPeaks': [
        {
          'dow': 1,
          'startHour': 18,
          'endHour': 20,
          'localLabel': 'Monday evening',
          'avgActiveActors': 22,
          'pctOfDailyPeak': 100,
        },
      ],
    },
    'daypartBreakdown': [
      {
        'key': 'morning',
        'label': 'Morning activity',
        'events': 102,
        'uniqueActors': 21,
        'sharePct': 43.2,
        'topFeatures': [
          {'featureKey': 'bible_reader', 'label': 'Bible Reader', 'sharePct': 65},
        ],
      },
      {
        'key': 'night',
        'label': 'Night activity',
        'events': 4,
        'uniqueActors': 1,
        'sharePct': 2.4,
      },
    ],
    'weekdayVsWeekend': {
      'weekdayAvgDau': 12,
      'saturdayAvgDau': 10,
      'sundayAvgDau': 14,
      'sundayLiftPct': trend,
      'weekdayAvgEvents': 80,
      'weekendAvgEvents': 98,
    },
    'featureTrends': [
      for (final (key, label, delta, sparkline) in [
        ('bible_reader', 'Bible Reader momentum', 22.4, [7, 9, 2, 16]),
        ('shorts', 'Shorts momentum', -14.0, [2, 2, 2, 2]),
      ])
        {
          'featureKey': key,
          'label': label,
          'currentEvents': 87,
          'previousEvents': 73,
          'trendDeltaPct': delta,
          'peakDaypart': 'morning',
          'dailySparkline': sparkline,
        },
    ],
    'versionAdoption': [
      for (final (version, count, delta) in [
        ('2.4.0', 72, 13), ('2.3.9', 48, -19),
      ])
        {
          'appVersion': version,
          'platform': 'android',
          'activeActors': count,
          'sharePct': count / 120 * 100,
          'events': count * 12,
          'firstSeenDate': '2026-12-01',
          'lastSeenDate': '2026-12-14',
          'trend7dPct': delta,
        },
    ],
    'sessionDepth': {
      'durationBuckets': [
        {'key': '1_to_5m', 'label': '1–5 min sessions', 'sessions': 80, 'sharePct': 50},
        {'key': 'under_1m', 'label': 'Short sessions', 'sessions': 38, 'sharePct': 23.75},
      ],
      'returnCadence': [
        {'key': 'daily', 'label': 'Daily return', 'actors': 40, 'sharePct': 33.3},
        {'key': 'once', 'label': 'One day active', 'actors': 30, 'sharePct': 25},
      ],
    },
  },
};

class _ApiFixture implements ApiClient, HttpClientAdapter {
  @override
  late final Dio dio;
  final requests = <Uri>[];
  final failed = <String>{};

  _ApiFixture() {
    dio = Dio(BaseOptions(baseUrl: 'https://example.test'));
    dio.httpClientAdapter = this;
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final uri = options.uri;
    requests.add(uri);
    final endpoint = uri.pathSegments.last;
    final params = uri.queryParameters;
    final body = <String, dynamic>{
      if (endpoint == 'usage-trends') ..._data(),
      'days': int.tryParse(params['days'] ?? '') ?? 30,
      'platform': params['platform'] ?? 'android',
      'tzOffsetMinutes': int.tryParse(params['tzOffsetMinutes'] ?? '') ?? 0,
      'timeBasis': params['timeBasis'] ?? 'ops',
      if (params['featureKey'] != null) 'featureKey': params['featureKey'],
      if (endpoint == 'activity-grid')
        'cells': [
          {'dow': 1, 'hour': 14, 'events': 42, 'uniqueActors': 8},
        ],
      if (endpoint == 'rollup') ...{'daysProcessed': 14, 'rowsUpserted': 3},
    };
    return ResponseBody.fromString(
      jsonEncode(failed.contains(endpoint) ? {'message': 'offline'} : body),
      failed.contains(endpoint) ? 500 : 200,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    );
  }

  @override
  void close({bool force = false}) {}
}

Widget _scaffold(Widget child, {bool dark = false}) {
  final tokens = dark ? AppTokens.dark : AppTokens.light;
  return MaterialApp(
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: tokens.accent,
        brightness: dark ? Brightness.dark : Brightness.light,
      ),
      extensions: [tokens],
    ),
    home: Scaffold(body: SingleChildScrollView(child: child)),
  );
}

Widget _section(UsageTrendsData? data, AdminTimeMode mode) =>
    UsageTrendsSection(
      data: data,
      timeMode: mode,
      localTzOffsetMinutes: 330,
      onTimeModeChanged: (_) {},
    );

void main() {
  test('decodes numeric strings, nested groups and sparse analytics payloads', () {
    final data = UsageTrendsData.fromJson(_data());
    expect(data.isEmpty, isFalse);
    expect(data.summary.avgDau, 9.5);
    expect(data.summary.wau, 44);
    expect(data.summary.livePulse.typicalActorsForSlot, 6.5);
    expect(data.dailySeries[1].byPlatform['android'], 12);
    expect(data.recommendedWindows.map((w) => w.rank), [1, 2, 3]);
    expect(data.avoidPeaks.single.localLabel, 'Monday evening');
    expect(data.daypartBreakdown.first.topFeatures.single.sharePct, 65);
    expect(data.weekdayVsWeekend.sundayAvgDau, 14);
    expect(data.featureTrends.first.dailySparkline, [7, 9, 2, 16]);
    expect(data.versionAdoption.first.activeActors, 72);
    expect(data.durationBuckets.first.count, 80);
    expect(data.returnCadence.first.count, 40);
    expect(UsageTrendsData.fromJson({'dailySeries': ['bad row']}).isEmpty, isTrue);
    expect(formatUtcOffset(330), 'UTC+05:30');
  });

  test('controller sends time and feature filters to the real service only as needed', () async {
    final api = _ApiFixture();
    final service = AdminAnalyticsService(apiClient: api);
    final controller = AdminAnalyticsController(
      service: service,
      localTzOffsetProvider: () => 330,
    );
    addTearDown(controller.dispose);

    await controller.setTimeMode(AdminTimeMode.utc);
    expect(controller.state.errorMessage, isNull);
    expect(controller.state.usageTrends!.versionAdoption.first.appVersion, '2.4.0');
    expect(api.requests, hasLength(6));
    expect(controller.effectiveTzOffsetMinutes, 0);
    api.requests.clear();

    await controller.setTimeMode(AdminTimeMode.userLocal);
    expect(controller.effectiveTzOffsetMinutes, 330);
    expect(api.requests.map((uri) => uri.pathSegments.last),
      unorderedEquals(['activity-grid', 'usage-trends']));
    expect(api.requests.every((uri) => uri.queryParameters['timeBasis'] == 'user_local'), isTrue);
    expect(api.requests.every((uri) => uri.queryParameters['tzOffsetMinutes'] == '330'), isTrue);
    api.requests.clear();

    await controller.setActivityFeatureKey(' bible_reader ');
    expect(api.requests.single.queryParameters['featureKey'], 'bible_reader');
    expect(controller.state.activityFeatureKey, 'bible_reader');
    expect(controller.state.activityGrid!.cells.single.events, 42);
    api.requests.clear();
    await controller.setActivityFeatureKey('all');
    expect(api.requests.single.queryParameters.containsKey('featureKey'), isFalse);
    expect(controller.state.activityFeatureKey, isNull);

    api.failed.add('usage-trends');
    await controller.setDays(14);
    expect(controller.state.days, 14);
    expect(controller.state.usageTrends, isNull);
    expect(controller.state.heatmap, isNotNull);
    expect(controller.state.errorMessage, isNull);

    api.failed
      ..clear()
      ..add('activity-grid');
    await controller.setActivityFeatureKey('shorts');
    expect(controller.state.errorMessage, contains('Failed to filter activity grid'));
    await controller.setTimeMode(AdminTimeMode.ops);
    expect(controller.state.errorMessage, contains('Failed to update timezone view'));
    api.failed.clear();
    final rollup = await controller.runRollup();
    expect(rollup!.rowsUpserted, 3);
    expect(controller.state.errorMessage, isNull);
    expect(controller.state.usageTrends, isNotNull);
  });

  for (final (width, mode, status, stickiness, trend) in [
    (320.0, AdminTimeMode.ops, 'quiet', 28.0, 12.0),
    (600.0, AdminTimeMode.utc, 'normal', 16.0, -12.0),
    (840.0, AdminTimeMode.userLocal, 'busy', 9.0, 12.0),
    (1400.0, AdminTimeMode.ops, 'peak', 28.0, -12.0),
  ]) {
    testWidgets('populated trends fit a ${width.toInt()}px viewport', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = Size(width, 1000);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_scaffold(
        _section(UsageTrendsData.fromJson(_data(pulse: status, stickiness: stickiness, trend: trend)), mode),
        dark: width > 600,
      ));
      await tester.pumpAndSettle();

      expect(find.byType(MaintenanceReadinessPanel), findsOneWidget);
      expect(find.byType(UsageTrendsGrowthPanel), findsOneWidget);
      expect(find.byType(DaypartBreakdownPanel), findsOneWidget);
      expect(find.byType(WeekdayAndMomentumPanel), findsOneWidget);
      expect(find.byType(VersionAdoptionPanel), findsOneWidget);
      expect(find.byType(SessionDepthPanel), findsOneWidget);
      expect(find.textContaining('2.4.0'), findsOneWidget);
      expect(find.text('Quiet slot 1'), findsOneWidget);
      expect(find.text('Morning activity'), findsOneWidget);
      expect(find.text('Daily return'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('chart paints, inspects a Sunday, clears the selection, and handles a shorter series', (tester) async {
    final points = UsageTrendsData.fromJson(_data()).dailySeries;
    Future<void> show(List<DailyUsagePoint> items) async {
      await tester.pumpWidget(_scaffold(UsageTrendsChart(series: items, days: 14)));
      await tester.pumpAndSettle();
    }

    await show(points);
    final plot = find.descendant(
      of: find.byType(UsageTrendsChart),
      matching: find.byWidgetPredicate((w) => w is CustomPaint && w.painter != null),
    );
    expect(plot, findsOneWidget);
    final rect = tester.getRect(plot);
    final sunday = Offset(rect.left + rect.width * 0.4, rect.center.dy);
    await tester.tapAt(sunday);
    await tester.pumpAndSettle();
    expect(find.text('2026-12-13 (Sun)'), findsOneWidget);
    expect(find.text('DAU 12'), findsOneWidget);

    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();
    expect(find.text('DAU 12'), findsNothing);

    await tester.dragFrom(sunday, Offset(rect.width * 0.48, 0));
    await tester.pumpAndSettle();
    expect(find.text('DAU 3'), findsOneWidget);

    await show(points.take(1).toList());
    expect(find.text('DAU 3'), findsNothing);
    await show([]);
    expect(find.textContaining('No daily active user trend data'), findsOneWidget);
  });

  testWidgets('distinguishes unavailable, empty, and partially populated trends', (tester) async {
    await tester.pumpWidget(_scaffold(_section(null, AdminTimeMode.utc)));
    expect(find.text('Usage trends are unavailable right now'), findsOneWidget);
    await tester.pumpWidget(_scaffold(_section(
      const UsageTrendsData.empty(), AdminTimeMode.userLocal,
    )));
    expect(find.text('No usage trend events recorded in this window'), findsOneWidget);
    await tester.pumpWidget(_scaffold(_section(
      UsageTrendsData.fromJson(_data(detailed: false)), AdminTimeMode.ops,
    )));
    await tester.pumpAndSettle();
    expect(find.text('No daypart activity recorded.'), findsOneWidget);
    expect(find.text('No feature momentum data recorded.'), findsOneWidget);
    expect(find.text('No app version telemetry recorded in this window.'), findsOneWidget);
    expect(find.text('No session duration data recorded.'), findsOneWidget);
    expect(find.text('No weekly cadence data recorded.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
