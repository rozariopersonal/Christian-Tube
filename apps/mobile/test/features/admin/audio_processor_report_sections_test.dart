import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/models/audio_processor_models.dart';
import 'package:mobile/features/admin/widgets/audio_processor_report_sections.dart';

void main() {
  const channel = AudioProcessorChannelStats(
    channelName: 'CFC DAILY DEVOTION TAMIL',
    total: 120,
    completed: 100,
    pending: 15,
    errors: 2,
    skipped: 3,
    streamReady: 80,
    streamAwaiting: 20,
  );

  Widget host(Widget child, double width) {
    return MaterialApp(
      theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
      home: MediaQuery(
        data: MediaQueryData(size: Size(width, 1000)),
        child: Scaffold(body: ListView(children: [child])),
      ),
    );
  }

  testWidgets('compact channel report shows every processing and stream count',
      (tester) async {
    tester.view.physicalSize = const Size(320, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      host(const AudioProcessorChannelSection(channels: [channel]), 320),
    );
    await tester.pumpAndSettle();

    expect(find.text('CFC DAILY DEVOTION TAMIL'), findsOneWidget);
    expect(find.textContaining('Processed 100'), findsOneWidget);
    expect(find.textContaining('Awaiting URL 20'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('expanded channel report builds the sortable table layout',
      (tester) async {
    tester.view.physicalSize = const Size(1000, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      host(const AudioProcessorChannelSection(channels: [channel]), 1000),
    );
    await tester.pumpAndSettle();

    expect(find.text('Stream ready'), findsOneWidget);
    expect(find.text('Awaiting URL'), findsOneWidget);
    expect(find.text('120'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('empty channel report has an explicit empty state',
      (tester) async {
    await tester.pumpWidget(
      host(const AudioProcessorChannelSection(channels: []), 600),
    );
    await tester.pumpAndSettle();
    expect(find.text('No channel totals are available yet.'), findsOneWidget);
  });

  testWidgets('device section shows active run progress and local totals',
      (tester) async {
    await tester.pumpWidget(
      host(
        const AudioProcessorDeviceSection(
          summary: LocalAudioJobSummary(
            total: 9,
            completed: 6,
            pending: 1,
            errors: 1,
            skipped: 1,
          ),
          recentJobs: [],
          running: false,
          liveStatus: 'Idle',
          progressDone: 0,
          progressTotal: 0,
          runSnapshot: LocalAudioProcessorRunSnapshot(
            running: true,
            status: 'Processing 1/2: Sunday service',
            completed: 0,
            total: 2,
          ),
        ),
        600,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Processing'), findsOneWidget);
    expect(find.text('Processing 1/2: Sunday service'), findsOneWidget);
    expect(find.textContaining('Tracked 9'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('device section shows recent failed local jobs when idle',
      (tester) async {
    final job = LocalAudioJobRecord(
      videoId: 'video-1',
      title: 'Sunday service',
      channelName: 'CFC India',
      status: 'failed',
      error: 'Temporary download failure',
      updatedAt: DateTime.now().toUtc(),
    );
    await tester.pumpWidget(
      host(
        AudioProcessorDeviceSection(
          summary: const LocalAudioJobSummary(total: 1, errors: 1),
          recentJobs: [job],
          running: false,
          liveStatus: 'Idle',
          progressDone: 0,
          progressTotal: 0,
          runSnapshot: const LocalAudioProcessorRunSnapshot(),
        ),
        600,
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Recent jobs on this device'), findsOneWidget);
    expect(find.textContaining('Temporary download failure'), findsOneWidget);
    expect(find.text('failed'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
