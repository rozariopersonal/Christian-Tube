import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:mobile/core/analytics/analytics_service.dart';
import 'package:mobile/features/sermon_moments/controllers/moment_search_controller.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_moments/services/sermon_rag_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _StorageMock extends Mock implements FlutterSecureStorage {}

SermonMoment _moment(String id, int start, double score) => SermonMoment(
      chunkId: '$id-$start',
      videoId: id,
      title: 'Sermon $id',
      channelName: 'CFC',
      quote: 'Grace and peace in Christ.',
      startSeconds: start,
      endSeconds: start + 30,
      score: score,
    );

void main() {
  final expectedTzOffsetMinutes = DateTime.now().timeZoneOffset.inMinutes;

  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  test('detects reformulation within 30s without click and clears flag on click or expiry',
      () async {
    var now = DateTime.utc(2026, 12, 14, 10, 0, 0);
    final events = <Map<String, dynamic>>[];
    final analytics = AnalyticsService.forTesting(
      clock: () => now,
      deviceIdProvider: () async => 'device-ctrl-1',
      platformOverride: 'android',
      sender: (payload) async {
        events.addAll(
          (payload['events'] as List).cast<Map<String, dynamic>>(),
        );
      },
    );
    await analytics.initialize();

    final storage = _StorageMock();
    when(() => storage.write(key: any(named: 'key'), value: any(named: 'value')))
        .thenAnswer((_) async {});
    when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});

    final api = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) => handler.resolve(Response(
          requestOptions: options,
          data: {
            'geminiApiKey': null,
            'upstashVector': {
              'restUrl': 'https://vector.example',
              'readOnlyToken': 'ro-token',
              'namespace': 'video-chunks',
            },
          },
        )),
      ));

    final vector = Dio()
      ..interceptors.add(InterceptorsWrapper(
        onRequest: (options, handler) => handler.resolve(Response(
          requestOptions: options,
          data: {
            'result': [
              {
                'id': 'c1',
                'score': 0.88,
                'metadata': {
                  'videoId': 'vid-1',
                  'videoTitle': 'Grace',
                  'displayText': 'Grace quote',
                  'startSeconds': 40,
                  'endSeconds': 70,
                },
              }
            ],
          },
        )),
      ));

    final ragService = SermonRagService(
      apiDio: api,
      vectorDio: vector,
      storage: storage,
      analyticsService: analytics,
    );

    final controller = MomentSearchController(
      service: ragService,
      analyticsService: analytics,
      clock: () => now,
    );
    addTearDown(controller.dispose);

    // 1. Initial search -> isReformulation: false
    await controller.search('grace');
    expect(controller.lastIsReformulation, isFalse);

    // 2. Search again 10s later with NO click -> isReformulation: true
    now = now.add(const Duration(seconds: 10));
    await controller.search('amazing grace');
    expect(controller.lastIsReformulation, isTrue);

    // 3. Click a result 2.5s later -> resets reformulation, emits click event
    now = now.add(const Duration(milliseconds: 2500));
    controller.trackResultClick(
      rank: 1,
      score: 0.88,
      videoId: 'vid-1',
    );

    // 4. Search again 5s after click -> isReformulation: false
    now = now.add(const Duration(seconds: 5));
    await controller.search('grace and truth');
    expect(controller.lastIsReformulation, isFalse);

    // 5. Search again 31s later with no click -> expired, isReformulation: false
    now = now.add(const Duration(seconds: 31));
    await controller.search('hope');
    expect(controller.lastIsReformulation, isFalse);

    // 6. Search at exact 30s boundary with no click -> isReformulation: true
    now = now.add(const Duration(seconds: 30));
    await controller.search('living hope');
    expect(controller.lastIsReformulation, isTrue);

    await analytics.flush();

    final vectorEvents =
        events.where((e) => e['eventType'] == 'vector_search').toList();
    expect(vectorEvents, hasLength(5));
    expect(vectorEvents[0]['metadata']['isReformulation'], isFalse);
    expect(vectorEvents[1]['metadata']['isReformulation'], isTrue);
    expect(vectorEvents[2]['metadata']['isReformulation'], isFalse);
    expect(vectorEvents[3]['metadata']['isReformulation'], isFalse);
    expect(vectorEvents[4]['metadata']['isReformulation'], isTrue);

    final clickEvents =
        events.where((e) => e['eventType'] == 'feature_action').toList();
    expect(clickEvents, hasLength(1));
    expect(clickEvents.single['featureKey'], 'sermon_rag');
    expect(clickEvents.single['actionName'], 'vector_result_clicked');
    expect(clickEvents.single['metadata'], {
      'source': 'sermon_moments',
      'rank': 1,
      'score': 0.88,
      'videoId': 'vid-1',
      'latencySinceSearchMs': 2500,
      'tzOffsetMinutes': expectedTzOffsetMinutes,
    });
  });

  test('trackResultClick works before any search and clear resets state safely',
      () async {
    final events = <Map<String, dynamic>>[];
    final analytics = AnalyticsService.forTesting(
      deviceIdProvider: () async => 'device-ctrl-2',
      platformOverride: 'ios',
      sender: (payload) async {
        events.addAll(
          (payload['events'] as List).cast<Map<String, dynamic>>(),
        );
      },
    );
    await analytics.initialize();

    final controller = MomentSearchController(
      searcher: (_) async => [_moment('v1', 10, 0.7)],
      analyticsService: analytics,
    );
    addTearDown(controller.dispose);

    controller.trackResultClick(rank: 2, score: 0.7, videoId: 'v1');
    await controller.search('peace');
    expect(controller.state.status, MomentSearchStatus.results);
    controller.clear();
    expect(controller.state.status, MomentSearchStatus.idle);

    await analytics.flush();
    expect(events, hasLength(1));
    expect(events.single['metadata']['latencySinceSearchMs'], 0);
  });
}
