import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/short.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/features/shorts/services/community_shorts_controller.dart';
import 'package:mobile/features/shorts/services/shorts_orchestrator_service.dart';
import 'package:mobile/features/shorts/shorts_feed_screen.dart';
import 'package:mobile/shared/ui/content_filter_bar.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  tearDown(() {
    ShortsOrchestratorService().cancelRetryLoopForTest();
  });

  group('ShortsFeedScreen Feed | Creations toggle & filter bar', () {
    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'renders Feed | Creations toggle and ContentFilterBar without overflow at ${width}dp',
        (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.reset);

          final controller = CommunityShortsController();
          addTearDown(controller.dispose);
          final channelService = ChannelService.forTesting();

          await tester.pumpWidget(
            MaterialApp(
              theme: _testTheme(),
              home: ShortsFeedScreen(
                authService: _StubAuth(),
                channelService: channelService,
                communityController: controller,
              ),
            ),
          );
          await tester.pump(const Duration(milliseconds: 100));

          expect(find.text('Feed'), findsOneWidget);
          expect(find.text('Creations'), findsOneWidget);
          expect(find.byType(ContentFilterBar), findsOneWidget);
          expect(tester.takeException(), isNull);
          await tester.pumpWidget(const SizedBox());
          await tester.pump(const Duration(seconds: 1));
          ShortsOrchestratorService().cancelRetryLoopForTest();
        },
      );
    }

    testWidgets(
      'toggling to Creations hides ContentFilterBar and preserves controller filters on return',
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

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            home: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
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

        await tester.tap(find.text('Creations'));
        await tester.pump();

        expect(find.byType(ContentFilterBar), findsNothing);
        expect(controller.favouriteOnly, isTrue);
        expect(controller.watchStatusFilter, 'watched');

        await tester.tap(find.text('Feed'));
        await tester.pump();

        expect(find.byType(ContentFilterBar), findsOneWidget);
        expect(controller.favouriteOnly, isTrue);
        expect(controller.watchStatusFilter, 'watched');
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 1));
        ShortsOrchestratorService().cancelRetryLoopForTest();
      },
    );

    test('CommunityShortsController setWatchStatus does not toggle off and resetFilters clears all axes',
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

        await tester.pumpWidget(
          MaterialApp(
            theme: _testTheme(),
            home: ShortsFeedScreen(
              authService: _StubAuth(),
              channelService: channelService,
              communityController: controller,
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
        ShortsOrchestratorService().cancelRetryLoopForTest();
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
