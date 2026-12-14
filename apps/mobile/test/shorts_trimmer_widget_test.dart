import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/shorts/services/shorts_orchestrator_service.dart';
import 'package:mobile/features/watch/widgets/clip_preview_player.dart';
import 'package:mobile/features/watch/widgets/shorts_trimmer_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeHttpAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions options) onFetch;
  final List<RequestOptions> requests = [];

  _FakeHttpAdapter(this.onFetch);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return onFetch(options);
  }

  @override
  void close({bool force = false}) {}
}

ThemeData _testTheme() => ThemeData.dark().copyWith(
      extensions: const [AppTokens.dark],
    );

Future<void> _pumpFrames(WidgetTester tester, [int count = 6]) async {
  for (var i = 0; i < count; i++) {
    await tester.pump(const Duration(milliseconds: 80));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets(
      'ShortsTrimmerSheet renders on-preview 9:16 viewfinder and controls',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final auth = AuthService(registerAsShared: false, skipInitialLoad: true);
    addTearDown(auth.dispose);

    double? lastSeekTimestamp;

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: ShortsTrimmerSheet(
            sourceVideoId: 'video_test_123',
            sourceVideoTitle: 'Overcoming Storms by Faith',
            sourceVideoThumbnail:
                'https://img.youtube.com/vi/video_test_123/hqdefault.jpg',
            currentPlayheadSeconds: 240.0,
            totalDurationSeconds: 1800.0,
            authService: auth,
            onLiveSeek: (timestamp) {
              lastSeekTimestamp = timestamp;
            },
          ),
        ),
      ),
    );

    await tester.pump();

    expect(find.text('Create Short (Up to 3 mins)'), findsOneWidget);
    expect(find.byType(ClipPreviewPlayer), findsOneWidget);
    expect(find.text('LIVE PREVIEW'), findsOneWidget);
    expect(find.text('Center'), findsOneWidget);
    expect(find.text('9:16 Short'), findsWidgets);
    expect(find.text('16:9 Landscape'), findsWidgets);
    expect(
      find.text(
          'Drag on the preview to move the 9:16 crop window across the stage'),
      findsOneWidget,
    );
    expect(find.text('CLIP DURATION'), findsOneWidget);
    expect(find.text('POSITION IN FULL VIDEO'), findsOneWidget);
    expect(find.text('SHORT DETAILS'), findsOneWidget);
    expect(find.text('01:00'), findsWidgets);
    expect(find.text('15s'), findsOneWidget);
    expect(find.text('30s'), findsOneWidget);
    expect(find.text('60s (Standard)'), findsOneWidget);
    expect(find.text('180s (Max)'), findsOneWidget);
    expect(find.text('-1s'), findsNWidgets(2));
    expect(find.text('+1s'), findsNWidgets(2));
    expect(find.text('Overcoming Storms by Faith #Shorts'), findsOneWidget);
    expect(find.text('Submit Short Request'), findsOneWidget);

    await tester.drag(find.byType(ClipPreviewPlayer), const Offset(-100, 0));
    await tester.pump();

    await tester.tap(find.text('16:9 Landscape'));
    await tester.pump();
    expect(find.text('16:9 Landscape'), findsWidgets);

    await tester.tap(find.text('30s'));
    await tester.pump();
    expect(find.text('00:30'), findsWidgets);

    await tester.tap(find.text('+1s').first);
    await tester.pump(const Duration(milliseconds: 100));
    expect(lastSeekTimestamp, isNotNull);
  });

  testWidgets('Submit Short Request requires sign-in and keeps sheet open',
      (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final auth = AuthService(
      registerAsShared: false,
      skipInitialLoad: true,
      initialUserForTesting: null,
    );
    addTearDown(auth.dispose);

    final apiClient = ApiClient();
    final adapter = _FakeHttpAdapter((_) async {
      fail('Should not call backend when signed out');
    });
    apiClient.dio.httpClientAdapter = adapter;
    final orchestrator = ShortsOrchestratorService.forTesting(
      apiClient: apiClient,
      initialItems: [],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () {
                showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => ShortsTrimmerSheet(
                    sourceVideoId: 'vid_1',
                    sourceVideoTitle: 'Grace Sermon',
                    currentPlayheadSeconds: 120.0,
                    totalDurationSeconds: 600.0,
                    authService: auth,
                    orchestrator: orchestrator,
                  ),
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await _pumpFrames(tester);

    await tester.ensureVisible(find.text('Submit Short Request'));
    await tester.tap(find.text('Submit Short Request'));
    await _pumpFrames(tester, 2);

    expect(find.text('Please sign in to submit a Short request'), findsOneWidget);
    expect(find.byType(ShortsTrimmerSheet), findsOneWidget);
    expect(adapter.requests, isEmpty);
  });

  testWidgets(
      'Submit Short Request sends sourceChannel metadata, shows loading, closes sheet, and shows confirmation snackbar',
      (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final auth = AuthService(
      registerAsShared: false,
      skipInitialLoad: true,
      initialUserForTesting: const User(
        id: 'u_1',
        email: 'arul@example.com',
        displayName: 'Arul',
      ),
    );
    addTearDown(auth.dispose);

    final responseCompleter = Completer<ResponseBody>();
    final apiClient = ApiClient();
    final adapter = _FakeHttpAdapter((options) => responseCompleter.future);
    apiClient.dio.httpClientAdapter = adapter;
    final orchestrator = ShortsOrchestratorService.forTesting(
      apiClient: apiClient,
      initialItems: [],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () {
                showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => ShortsTrimmerSheet(
                    sourceVideoId: 'vid_1',
                    sourceVideoTitle: 'Grace Sermon',
                    sourceVideoThumbnail: 'https://example.com/thumb.jpg',
                    sourceChannelId: 'ch_99',
                    sourceChannelName: 'Grace Church',
                    sourceChannelThumbnail: 'https://example.com/ch.jpg',
                    language: 'en',
                    currentPlayheadSeconds: 120.0,
                    totalDurationSeconds: 600.0,
                    authService: auth,
                    orchestrator: orchestrator,
                  ),
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await _pumpFrames(tester);

    await tester.ensureVisible(find.text('Submit Short Request'));
    await tester.tap(find.text('Submit Short Request'));
    await tester.pump();

    expect(find.text('Submitting...'), findsOneWidget);

    responseCompleter.complete(
      ResponseBody.fromString(
        jsonEncode({
          'id': 'req_42',
          'status': 'PENDING',
          'createdAt': '2026-12-14T05:00:00.000Z',
        }),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      ),
    );
    await _pumpFrames(tester);

    expect(find.byType(ShortsTrimmerSheet), findsNothing);
    expect(
      find.text('Short request submitted! Track status under Contributions.'),
      findsOneWidget,
    );
    expect(adapter.requests, hasLength(1));
    expect(adapter.requests.first.path, '/shorts/requests');
    expect(adapter.requests.first.data['sourceChannelId'], 'ch_99');
    expect(adapter.requests.first.data['sourceChannelName'], 'Grace Church');
    expect(
      adapter.requests.first.data['sourceChannelThumbnail'],
      'https://example.com/ch.jpg',
    );
    expect(adapter.requests.first.data['language'], 'en');
    expect(orchestrator.localShorts, hasLength(1));
  });

  testWidgets('Submit Short Request surfaces API error without closing sheet',
      (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    final auth = AuthService(
      registerAsShared: false,
      skipInitialLoad: true,
      initialUserForTesting: const User(
        id: 'u_1',
        email: 'arul@example.com',
        displayName: 'Arul',
      ),
    );
    addTearDown(auth.dispose);

    final apiClient = ApiClient();
    final adapter = _FakeHttpAdapter((options) async {
      throw DioException(
        requestOptions: options,
        response: Response(requestOptions: options, statusCode: 422),
        type: DioExceptionType.badResponse,
      );
    });
    apiClient.dio.httpClientAdapter = adapter;
    final orchestrator = ShortsOrchestratorService.forTesting(
      apiClient: apiClient,
      initialItems: [],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: _testTheme(),
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () {
                showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => ShortsTrimmerSheet(
                    sourceVideoId: 'vid_1',
                    sourceVideoTitle: 'Grace Sermon',
                    currentPlayheadSeconds: 120.0,
                    totalDurationSeconds: 600.0,
                    authService: auth,
                    orchestrator: orchestrator,
                  ),
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await _pumpFrames(tester);

    await tester.ensureVisible(find.text('Submit Short Request'));
    await tester.tap(find.text('Submit Short Request'));
    await _pumpFrames(tester);

    expect(find.byType(ShortsTrimmerSheet), findsOneWidget);
    expect(find.text('Submit Short Request'), findsOneWidget);
    expect(
      find.text('Could not submit Short request. Please try again.'),
      findsOneWidget,
    );
    expect(orchestrator.localShorts, isEmpty);
  });
}
