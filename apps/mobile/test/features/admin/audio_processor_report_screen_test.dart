import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/controllers/audio_processor_report_controller.dart';
import 'package:mobile/features/admin/models/audio_processor_models.dart';
import 'package:mobile/features/admin/screens/audio_processor_report_screen.dart';
import 'package:mobile/features/admin/services/admin_audio_background_coordinator.dart';
import 'package:mobile/features/admin/services/admin_audio_job_store.dart';
import 'package:mobile/features/admin/services/admin_audio_processor_api.dart';

class _FakeApi extends AdminAudioProcessorApi {
  final AudioProcessorReport fakeReport;
  final List<String> ignoredVideos = [];
  _FakeApi(this.fakeReport) : super();

  @override
  Future<AudioProcessorReport> fetchReport() async => fakeReport;

  @override
  Future<void> markIgnored(String videoId, {String? reason}) async {
    ignoredVideos.add(videoId);
  }
}

class _FakeCoordinator implements AdminAudioBackgroundCoordinator {
  AudioProcessorSettings _settings = const AudioProcessorSettings();
  int stopRequests = 0;
  int recordedFailures = 0;
  bool failRun = false;

  @override
  bool get isAndroidSupported => true;

  @override
  Future<AudioProcessorSettings> loadSettings() async => _settings;

  @override
  Future<void> saveSettings(AudioProcessorSettings settings) async {
    _settings = settings;
  }

  @override
  Future<void> initializeForAdmin() async {}

  @override
  Future<void> schedulePeriodicCatchUp() async {}

  @override
  Future<void> enqueueImmediateRun({bool forceProcess = false}) async {}

  @override
  Future<void> requestStop() async {
    stopRequests++;
  }

  @override
  Future<LocalAudioProcessorRunSnapshot> loadRunSnapshot() async =>
      const LocalAudioProcessorRunSnapshot();

  @override
  Future<void> recordRunFailure(Object error) async {
    recordedFailures++;
  }

  @override
  Future<void> cleanupOnSignOut({String? fcmToken}) async {}

  @override
  Future<int> runBackgroundCheck({
    bool forceProcess = false,
    void Function(String status, int done, int total)? onProgress,
  }) async {
    onProgress?.call('Processing 1/1: Sunday service', 0, 1);
    if (failRun) throw StateError('processor unavailable');
    return 1;
  }
}

class _FakeJobStore implements AdminAudioJobStore {
  @override
  Future<List<LocalAudioJobRecord>> listRecent({int limit = 50}) async =>
      const [];

  @override
  Future<LocalAudioJobSummary> summarize() async => const LocalAudioJobSummary(
        total: 2,
        completed: 1,
        errors: 1,
      );

  @override
  Future<void> upsert(LocalAudioJobRecord record) async {}

  @override
  Future<LocalAudioJobRecord?> getByVideoId(String videoId) async => null;

  @override
  Future<void> clearAll() async {}
}

void main() {
  final sampleReport = AudioProcessorReport(
    pendingCount: 3,
    videoTotals: const AudioProcessorVideoTotals(
      total: 100,
      completed: 60,
      pending: 35,
      errors: 4,
      skipped: 1,
    ),
    channelStats: const [
      AudioProcessorChannelStats(
        channelName: 'CFC DAILY DEVOTION TAMIL',
        total: 25,
        completed: 20,
        pending: 4,
        errors: 1,
        streamReady: 15,
        streamAwaiting: 5,
      ),
    ],
    last24h: const AudioProcessorWindowStats(
      completed: 4,
      failed: 1,
      skipped: 2,
      mobileCompleted: 3,
      desktopCompleted: 1,
    ),
    last7d: const AudioProcessorWindowStats(
      completed: 18,
      failed: 2,
      skipped: 5,
      mobileCompleted: 10,
      desktopCompleted: 8,
    ),
    streamUrlStats: const AudioProcessorStreamUrlStats(
      uploaded: 40,
      resolved: 31,
      awaiting: 9,
      requeued: 2,
    ),
    lastDesktopSyncAt: DateTime.utc(2026, 11, 27, 6, 30),
    audioComAuthError: 'Audio.com returned 401 Unauthorized',
    fcmConfigured: true,
    fcmDeviceCount: 1,
    recentActivity: [
      AudioProcessorActivityItem(
        videoId: 'vid_1',
        title: 'Sunday Morning Message — Walking in Humility',
        channelName: 'CFC India',
        status: 'completed',
        source: 'mobile',
        at: DateTime.utc(2026, 11, 27, 5, 0),
      ),
      AudioProcessorActivityItem(
        videoId: 'vid_2',
        title: 'Livestream Recording',
        channelName: 'CHENNAI CFC',
        status: 'failed',
        source: 'mobile',
        error: 'M4A stream not ready yet',
        at: DateTime.utc(2026, 11, 27, 4, 0),
      ),
    ],
  );

  test('parses stream URL processing counts from report JSON', () {
    final report = AudioProcessorReport.fromJson({
      'streamUrlStats': {
        'uploaded': 12,
        'resolved': 8,
        'awaiting': 3,
        'requeued': 1,
      },
    });

    expect(report.streamUrlStats.uploaded, 12);
    expect(report.streamUrlStats.resolved, 8);
    expect(report.streamUrlStats.awaiting, 3);
    expect(report.streamUrlStats.requeued, 1);
  });

  test('parses all-time totals and channel processing counts', () {
    final report = AudioProcessorReport.fromJson({
      'videoTotals': {
        'total': 12,
        'completed': 8,
        'pending': 3,
        'errors': 1,
      },
      'channelStats': [
        {
          'channelName': 'CFC India',
          'total': 12,
          'completed': 8,
          'pending': 3,
          'errors': 1,
          'streamReady': 7,
          'streamAwaiting': 1,
        },
      ],
    });

    expect(report.videoTotals.total, 12);
    expect(report.videoTotals.completed, 8);
    expect(report.channelStats.single.channelName, 'CFC India');
    expect(report.channelStats.single.streamAwaiting, 1);
  });

  test('parses per-device local job totals from the job store', () {
    final summary = LocalAudioJobSummary.fromDbRow({
      'total': 8,
      'completed': 5,
      'pending': 1,
      'errors': 1,
      'skipped': 1,
      'lastCompletedAt': '2026-12-07T10:00:00.000Z',
    });

    expect(summary.total, 8);
    expect(summary.completed, 5);
    expect(summary.errors, 1);
    expect(summary.lastCompletedAt, DateTime.utc(2026, 12, 7, 10));
  });

  test('marks stale background run snapshots as no longer running', () {
    final snapshot = LocalAudioProcessorRunSnapshot.fromJson({
      'running': true,
      'status': 'Processing video 1/2',
      'updatedAt': DateTime.now()
          .toUtc()
          .subtract(const Duration(minutes: 20))
          .toIso8601String(),
    });

    expect(snapshot.running, isFalse);
    expect(snapshot.status, 'Last run stopped responding');
  });

  test('controller filters activity and updates this-device settings',
      () async {
    final api = _FakeApi(sampleReport);
    final coordinator = _FakeCoordinator();
    final controller = AudioProcessorReportController(
      api: api,
      coordinator: coordinator,
      jobStore: _FakeJobStore(),
    );
    await controller.load();

    controller.setFilter(ActivityFilter.failed);
    expect(controller.state.filteredActivity.map((e) => e.videoId), ['vid_2']);
    controller.setFilter(ActivityFilter.skipped);
    expect(controller.state.filteredActivity, isEmpty);

    await controller.updateSettings(
      const AudioProcessorSettings(autoProcess: true, wifiOnly: false),
    );
    expect(coordinator._settings.autoProcess, isTrue);
    expect(coordinator._settings.wifiOnly, isFalse);
  });

  test('controller starts and stops its local run', () async {
    final coordinator = _FakeCoordinator();
    final controller = AudioProcessorReportController(
      api: _FakeApi(sampleReport),
      coordinator: coordinator,
      jobStore: _FakeJobStore(),
    );

    await controller.runNow();
    expect(controller.state.running, isFalse);
    expect(controller.state.liveStatus, 'Idle');
    expect(controller.state.report, sampleReport);

    await controller.stopRun();
    expect(coordinator.stopRequests, 1);
  });

  test('controller keeps a run error visible after reloading the report',
      () async {
    final coordinator = _FakeCoordinator()..failRun = true;
    final controller = AudioProcessorReportController(
      api: _FakeApi(sampleReport),
      coordinator: coordinator,
      jobStore: _FakeJobStore(),
    );

    await controller.runNow();

    expect(coordinator.recordedFailures, 1);
    expect(controller.state.errorMessage, contains('processor unavailable'));
  });

  test('controller marks an activity item ignored on the server', () async {
    final api = _FakeApi(sampleReport);
    final controller = AudioProcessorReportController(
      api: api,
      coordinator: _FakeCoordinator(),
      jobStore: _FakeJobStore(),
    );

    await controller.markIgnored('vid_2');

    expect(api.ignoredVideos, ['vid_2']);
  });

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('renders without overflow at ${width.toInt()}px',
        (tester) async {
      tester.view.physicalSize = Size(width, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final controller = AudioProcessorReportController(
        api: _FakeApi(sampleReport),
        coordinator: _FakeCoordinator(),
        jobStore: _FakeJobStore(),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
          home: AudioProcessorReportScreen(
            controller: controller,
            isAndroidOverride: true,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Audio Processor Report'), findsOneWidget);
      expect(find.text('Audio.com Token Expired'), findsOneWidget);
      expect(find.text('Auto-Process without asking'), findsOneWidget);
      expect(find.text('Audio.com Stream URLs'), findsOneWidget);
      expect(find.text('Queued to re-upload'), findsOneWidget);
      expect(find.text('This Android device'), findsOneWidget);
      expect(find.text('Per-channel progress'), findsOneWidget);
      expect(find.text('Tracked 2'), findsOneWidget);
      expect(find.text('CFC DAILY DEVOTION TAMIL'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
