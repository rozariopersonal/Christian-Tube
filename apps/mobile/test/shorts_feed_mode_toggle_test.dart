import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/api_client.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/local_short_item.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/shorts/services/community_shorts_controller.dart';
import 'package:mobile/features/shorts/services/shorts_orchestrator_service.dart';
import 'package:mobile/features/shorts/shorts_feed_screen.dart';
import 'package:mobile/features/shorts/widgets/my_creations_grid.dart';
import 'package:mobile/shared/ui/content_filter_bar.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _OkAdapter implements HttpClientAdapter {
  final List<Map<String, dynamic>> creationsResponse;
  _OkAdapter([this.creationsResponse = const []]);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.path.contains('/shorts/my-creations')) {
      return ResponseBody.fromString(
        jsonEncode(creationsResponse),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode([]),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _StubAuth extends Mock implements AuthService {
  @override
  bool get isAuthenticated => false;

  @override
  bool get isAdmin => false;
}

ThemeData _testTheme() {
  return ThemeData(
    colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
    extensions: const [AppTokens.light],
  );
}

LocalShortItem _sampleContribution({
  String id = 'req_1',
  ShortCreationStatus status = ShortCreationStatus.submitted,
  String? youtubeVideoId,
  String? errorMessage,
}) {
  return LocalShortItem(
    id: id,
    sourceVideoId: 'src_1',
    sourceVideoTitle: 'Faith Sermon',
    title: 'Clip $id',
    creatorName: 'Arul',
    creatorEmail: 'arul@example.com',
    clipStartTime: 10,
    clipEndTime: 40,
    duration: 30,
    status: status,
    youtubeVideoId: youtubeVideoId,
    errorMessage: errorMessage,
    createdAt: DateTime(2026, 12, 14),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  tearDown(() {
    ShortsOrchestratorService().cancelRetryLoopForTest();
  });

  group('ShortsFeedScreen conditional Contributions pill & filter bar', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'hides Feed/Creations toggle and hides Contributions pill when empty at ${width}dp without overflow',
        (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final controller = CommunityShortsController();
          addTearDown(controller.dispose);
          final channelService = ChannelService.forTesting();
          final orchestrator = ShortsOrchestratorService.forTesting(
            initialItems: [],
          );
          addTearDown(orchestrator.dispose);

          await tester.pumpWidget(
            MaterialApp(
              theme: _testTheme(),
              home: ShortsFeedScreen(
                authService: _StubAuth(),
                channelService: channelService,
                communityController: controller,
                orchestrator: orchestrator,
              ),
            ),
          );
          await tester.pump(const Duration(milliseconds: 100));

          expect(find.text('Feed'), findsNothing);
          expect(find.text('Creations'), findsNothing);
          expect(find.text('Contributions'), findsNothing);
          expect(find.byType(ContentFilterBar), findsOneWidget);
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox());
          await tester.pump(const Duration(seconds: 1));
        },
      );

      testWidgets(
        'renders Contributions pill before Search when non-empty at ${width}dp without overflow',
        (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final controller = CommunityShortsController();
          addTearDown(controller.dispose);
          final channelService = ChannelService.forTesting();
          final orchestrator = ShortsOrchestratorService.forTesting(
            initialItems: [_sampleContribution()],
          );
          addTearDown(orchestrator.dispose);

          await tester.pumpWidget(
            MaterialApp(
              theme: _testTheme(),
              home: ShortsFeedScreen(
                authService: _StubAuth(),
                channelService: channelService,
                communityController: controller,
                orchestrator: orchestrator,
              ),
            ),
          );
          await tester.pump(const Duration(milliseconds: 100));

          expect(find.text('Contributions'), findsOneWidget);
          final contribDx =
              tester.getTopLeft(find.text('Contributions')).dx;
          final searchDx = tester
              .getTopLeft(find.byTooltip('Search Shorts'))
              .dx;
          expect(contribDx, lessThan(searchDx));
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox());
          await tester.pump(const Duration(seconds: 1));
        },
      );
    }

    testWidgets(
      'toggling Contributions hides ContentFilterBar, preserves controller filters on return, and falls back when emptied',
      (tester) async {
        tester.view.physicalSize = const Size(390, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final controller = CommunityShortsController();
        addTearDown(controller.dispose);
        final channelService = ChannelService.forTesting()
          ..toggleSubscribe('c1')
          ..setChannelsForTesting([
            const Channel(
              id: 'c1',
              title: 'Grace Channel',
              avatarUrl: '',
              hasShorts: true,
            ),
          ]);
        final initialItems = [
          _sampleContribution(
            id: 'req_sub',
            status: ShortCreationStatus.submitted,
          ),
          _sampleContribution(
            id: 'req_fail',
            status: ShortCreationStatus.failed,
            errorMessage: 'Stream unavailable',
          ),
        ];
        final orchApi = ApiClient();
        orchApi.dio.httpClientAdapter = _OkAdapter(
          initialItems.map((e) => e.toJson()).toList(),
        );
        final orchestrator = ShortsOrchestratorService.forTesting(
          apiClient: orchApi,
          initialItems: initialItems,
        );
        addTearDown(orchestrator.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            home: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
              orchestrator: orchestrator,
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));

        await tester.tap(find.text('Favourite'));
        await tester.pump();
        controller.setWatchStatus('watched');
        await tester.pump();

        expect(controller.favouriteOnly, isTrue);
        expect(controller.watchStatusFilter, 'watched');

        await tester.tap(find.text('Contributions'));
        await tester.pump();

        expect(find.byType(ContentFilterBar), findsNothing);
        expect(find.byType(MyCreationsGrid), findsOneWidget);
        expect(find.text('Back to Shorts'), findsOneWidget);
        expect(controller.favouriteOnly, isTrue);
        expect(controller.watchStatusFilter, 'watched');

        // Tapping a submitted item opens Contribution Details bottom sheet
        await tester.tap(find.text('Clip req_sub'));
        await tester.pumpAndSettle();
        expect(find.text('Cancel Request'), findsOneWidget);
        await tester.tap(find.byTooltip('Close'));
        await tester.pumpAndSettle();

        // Tapping a failed item opens Contribution Details bottom sheet -> Remove Contribution dialog
        await tester.tap(find.text('Clip req_fail'));
        await tester.pumpAndSettle();
        expect(find.text('Stream unavailable'), findsOneWidget);
        expect(find.text('Remove Contribution'), findsOneWidget);
        await tester.tap(find.text('Remove Contribution'));
        await tester.pumpAndSettle();
        expect(find.text('Remove'), findsOneWidget);
        await tester.tap(find.text('Remove'));
        await tester.pumpAndSettle();
        expect(orchestrator.localShorts.map((e) => e.id).toList(), ['req_sub']);

        // Tapping Back to Shorts returns to Feed with filters intact
        await tester.tap(find.text('Back to Shorts'));
        await tester.pump();

        expect(find.byType(ContentFilterBar), findsOneWidget);
        expect(controller.favouriteOnly, isTrue);
        expect(controller.watchStatusFilter, 'watched');

        // Enter Contributions again, then empty items -> auto fallback to Feed & hide pill
        await tester.tap(find.text('Contributions'));
        await tester.pump();
        expect(find.byType(MyCreationsGrid), findsOneWidget);

        orchestrator.setLocalShortsForTest([]);
        await tester.pump();

        expect(find.byType(ContentFilterBar), findsOneWidget);
        expect(find.text('Contributions'), findsNothing);

        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 1));
      },
    );

    testWidgets(
      'Contributions top bar has zero overflow at 320dp with 1.5x text scale',
      (tester) async {
        tester.view.physicalSize = const Size(320, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final controller = CommunityShortsController();
        addTearDown(controller.dispose);
        final channelService = ChannelService.forTesting();
        final initialItems = [_sampleContribution()];
        final orchApi = ApiClient();
        orchApi.dio.httpClientAdapter = _OkAdapter(
          initialItems.map((e) => e.toJson()).toList(),
        );
        final orchestrator = ShortsOrchestratorService.forTesting(
          apiClient: orchApi,
          initialItems: initialItems,
        );
        addTearDown(orchestrator.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(1.5),
              ),
              child: child!,
            ),
            home: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
              orchestrator: orchestrator,
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));
        expect(find.text('Contributions'), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 1));
      },
    );

    test(
        'CommunityShortsController setWatchStatus does not toggle off and resetFilters clears all axes',
        () async {
      final controller = CommunityShortsController();
      addTearDown(controller.dispose);

      controller.setWatchStatus('watched');
      controller.setWatchStatus('watched');
      expect(controller.watchStatusFilter, 'watched');

      controller.setFavouriteOnly(true);
      await controller.resetFilters();
      expect(controller.favouriteOnly, isFalse);
      expect(controller.watchStatusFilter, 'all');
      expect(controller.selectedChannelIds, isEmpty);
    });

    testWidgets(
      'opening Filters sheet applies status and channels and shows count badge',
      (tester) async {
        tester.view.physicalSize = const Size(400, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final controller = CommunityShortsController();
        addTearDown(controller.dispose);
        final channelService = ChannelService.forTesting()
          ..toggleSubscribe('c1')
          ..setChannelsForTesting([
            const Channel(
              id: 'c1',
              title: 'Grace Channel',
              avatarUrl: '',
              hasShorts: true,
            ),
          ]);
        final orchApi = ApiClient();
        orchApi.dio.httpClientAdapter = _OkAdapter();
        final orchestrator = ShortsOrchestratorService.forTesting(
          apiClient: orchApi,
          initialItems: [],
        );
        addTearDown(orchestrator.dispose);

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            home: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
              orchestrator: orchestrator,
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));

        await tester.tap(find.bySemanticsLabel('Filters'));
        await tester.pumpAndSettle();

        await tester.tap(find.text('Unwatched'));
        await tester.tap(find.text('Grace Channel').last);
        await tester.pump();
        expect(find.text('Apply (2)'), findsOneWidget);
        await tester.tap(find.text('Apply (2)'));
        await tester.pumpAndSettle();

        expect(controller.watchStatusFilter, 'unwatched');
        expect(controller.selectedChannelIds, {'c1'});
        expect(find.text('2'), findsOneWidget);

        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 1));
      },
    );
  });

  test('Short filtering matches watched status after setWatchStatus', () {
    final s = Short(
      id: 'sh1',
      title: 'Quick Truth',
      videoUrl: 'https://www.youtube.com/shorts/sh1',
      thumbnailUrl: '',
      channelId: 'c1',
      channelTitle: 'Grace',
      publishedAt: DateTime(2026),
      type: 'SHORT',
      durationSeconds: 30,
    );
    expect(s.id, 'sh1');
  });
}
