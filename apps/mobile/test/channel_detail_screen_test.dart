import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/core/theme/theme_service.dart';
import 'package:mobile/features/channels/channel_detail_screen.dart';
import 'package:mobile/features/channels/channel_service.dart';
import 'package:mobile/shared/ui/video_card.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/notifications/services/channel_revocations.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);
  final ResponseBody Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

Video _makeVideo({
  required String id,
  String? type = 'VIDEO',
  String? duration = '45:00',
  bool isLive = false,
}) {
  return Video(
    id: id,
    title: 'Title $id',
    description: '',
    thumbnailUrl: '',
    channelId: 'UC1',
    channelTitle: 'Grace Church',
    publishedAt: DateTime(2026, 1, 1),
    duration: duration,
    viewCount: 0,
    isLive: isLive,
    type: type,
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    // Initialize the singleton's async queue outside a widget test's fake clock.
    expect(ChannelRevocations.instance.revision, 0);
  });

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('partitionChannelVideos', () {
    test('keeps 1-hour+ sermons in videos and partitions shorts & live streams exclusively', () {
      final result = partitionChannelVideos([
        _makeVideo(id: 'v_short_sermon', duration: '35:10'),
        _makeVideo(id: 'v_one_hour', duration: '1:15:00'),
        _makeVideo(id: 'v_two_hour', duration: '2:05:30'),
        _makeVideo(id: 's_1', type: 'SHORT', duration: '0:45'),
        _makeVideo(id: 's_lower', type: 'short', duration: '0:30'),
        _makeVideo(id: 'live_flag', isLive: true, duration: '1:10:00'),
        _makeVideo(id: 'live_dur', isLive: false, duration: 'Live'),
        _makeVideo(id: 'null_type', type: null, duration: '1:02:00'),
      ]);

      expect(
        result.videos.map((v) => v.id),
        unorderedEquals(['v_short_sermon', 'v_one_hour', 'v_two_hour', 'null_type']),
      );
      expect(
        result.shorts.map((v) => v.id),
        unorderedEquals(['s_1', 's_lower']),
      );
      expect(
        result.streams.map((v) => v.id),
        unorderedEquals(['live_flag', 'live_dur']),
      );
    });
  });

  group('ChannelDetailScreen widget states', () {
    Dio buildDio(ResponseBody Function(RequestOptions) handler) =>
        Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
          ..httpClientAdapter = _StubAdapter(handler);

    Widget wrap(Widget child, Size size) => MediaQuery(
          data: MediaQueryData(size: size),
          child: MaterialApp(
            theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
            home: child,
          ),
        );

    for (final mode in ['light', 'dark', 'amoled']) {
      for (final width in [320.0, 600.0, 840.0, 1400.0]) {
        testWidgets('follow contrast in $mode at ${width.toInt()}dp', (
          tester,
        ) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final themes = ThemeService();
          await themes.setColorTheme(AppColorTheme.youtubeBlack);
          await themes.setAmoled(mode == 'amoled');
          final theme = mode == 'light' ? themes.lightTheme : themes.darkTheme;
          final dio = buildDio(
            (opts) => ResponseBody.fromString(
              opts.path.contains('/videos')
                  ? '[]'
                  : jsonEncode({'id': 'UC1', 'name': 'Grace Church'}),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            ),
          );
          final service = ChannelService.forTesting(dio: dio);
          addTearDown(service.dispose);
          await tester.pumpWidget(
            MaterialApp(
              theme: theme,
              home: ChannelDetailScreen(
                channelId: 'UC1',
                channelService: service,
                dio: dio,
              ),
            ),
          );
          await tester.pumpAndSettle();
          var button = tester.widget<ElevatedButton>(
            find.widgetWithText(ElevatedButton, 'Follow'),
          );
          expect(
            button.style!.foregroundColor!.resolve({}),
            theme.colorScheme.onPrimary,
          );
          expect(
            button.style!.backgroundColor!.resolve({}),
            theme.colorScheme.primary,
          );
          expect(theme.colorScheme.onPrimary, isNot(theme.colorScheme.primary));
          service.seedSubscribedIds({'UC1'});
          await tester.pumpAndSettle();
          button = tester.widget<ElevatedButton>(
            find.widgetWithText(ElevatedButton, 'Following'),
          );
          final tokens = theme.extension<AppTokens>()!;
          expect(button.style!.foregroundColor!.resolve({}), tokens.onSurface);
          expect(
            button.style!.backgroundColor!.resolve({}),
            tokens.surfaceVariant,
          );
          expect(tester.takeException(), isNull);
        });
      }
    }

    testWidgets('shows Channel not found and Retry when fetch returns 404',
        (tester) async {
      final dio = buildDio((opts) => throw DioException.badResponse(
            requestOptions: opts,
            statusCode: 404,
            response: Response(requestOptions: opts, statusCode: 404),
          ));
      final channelService = ChannelService.forTesting(dio: dio);

      await tester.pumpWidget(
        wrap(
          ChannelDetailScreen(
            channelId: 'missing',
            channelService: channelService,
            dio: dio,
          ),
          const Size(360, 800),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Channel not found'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a removal invalidates an open channel detail immediately', (
      tester,
    ) async {
      const channel = 'UC_currently_open';
      final dio = buildDio(
        (opts) => ResponseBody.fromString(
          opts.path.contains('/videos')
              ? '[]'
              : jsonEncode({'id': channel, 'name': 'Open Church'}),
          200,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        ),
      );
      final channelService = ChannelService.forTesting(dio: dio);
      addTearDown(channelService.dispose);

      await tester.pumpWidget(
        wrap(
          ChannelDetailScreen(
            channelId: channel,
            channelService: channelService,
            dio: dio,
          ),
          const Size(360, 800),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Open Church'), findsWidgets);

      await tester.runAsync(() => ChannelRevocations.instance.apply(
            'different_channel',
            DateTime.now(),
          ));
      await tester.pumpAndSettle();
      expect(find.text('Open Church'), findsWidgets);
      await tester.runAsync(
        () => ChannelRevocations.instance.apply(channel, DateTime.now()),
      );
      await tester.pumpAndSettle();
      expect(find.text('Open Church'), findsNothing);
      expect(find.text('Channel not found'), findsOneWidget);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'renders loaded channel without fabricated @handle or overflow at ${width.toInt()}dp',
        (tester) async {
          tester.view.physicalSize = Size(width, 800);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);

          final dio = buildDio((opts) {
            if (opts.path.contains('/videos')) {
              return ResponseBody.fromString('[]', 200, headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              });
            }
            return ResponseBody.fromString(
              jsonEncode({
                'id': 'UC1',
                'name': 'Grace Church',
                'description': 'Biblical teaching',
                'subscriberCount': 12500,
                'videoCount': 42,
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          });
          final channelService = ChannelService.forTesting(dio: dio);

          await tester.pumpWidget(
            wrap(
              ChannelDetailScreen(
                channelId: 'UC1',
                channelService: channelService,
                dio: dio,
              ),
              Size(width, 800),
            ),
          );
          await tester.pumpAndSettle();

          expect(find.text('Grace Church'), findsOneWidget);
          expect(find.textContaining('@gracechurch'), findsNothing);
          expect(find.textContaining('42 videos'), findsOneWidget);
          expect(tester.takeException(), isNull);
        },
      );
    }

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets(
        'Videos tab renders without overflow at ${width.toInt()}dp with 1.8x text scale',
        (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);

          final dio = buildDio((opts) {
            if (opts.path.contains('/videos')) {
              return ResponseBody.fromString(
                jsonEncode([
                  {
                    'id': 'v1',
                    'title': 'A Very Long Sermon Title That Wraps Across Two Lines Easily',
                    'description': '',
                    'thumbnailUrl': '',
                    'channelId': 'UC1',
                    'channelTitle': 'Grace Church International Ministry',
                    'publishedAt': '2026-01-01T00:00:00.000Z',
                    'duration': '45:12',
                    'viewCount': 5400,
                    'type': 'VIDEO',
                  },
                  {
                    'id': 'v2',
                    'title': 'Second Sunday Teaching on Grace and Faithfulness',
                    'description': '',
                    'thumbnailUrl': '',
                    'channelId': 'UC1',
                    'channelTitle': 'Grace Church International Ministry',
                    'publishedAt': '2026-01-02T00:00:00.000Z',
                    'duration': '32:00',
                    'viewCount': 1200,
                    'type': 'VIDEO',
                  },
                ]),
                200,
                headers: {
                  Headers.contentTypeHeader: [Headers.jsonContentType],
                },
              );
            }
            return ResponseBody.fromString(
              jsonEncode({
                'id': 'UC1',
                'name': 'Grace Church',
                'description': 'Biblical teaching',
                'subscriberCount': 12500,
                'videoCount': 2,
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          });
          final channelService = ChannelService.forTesting(dio: dio);

          await tester.pumpWidget(
            MediaQuery(
              data: MediaQueryData(
                size: Size(width, 900),
                textScaler: const TextScaler.linear(1.8),
              ),
              child: MaterialApp(
                theme: ThemeData.light()
                    .copyWith(extensions: const [AppTokens.light]),
                home: ChannelDetailScreen(
                  channelId: 'UC1',
                  channelService: channelService,
                  dio: dio,
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();

          if (width < 600) {
            expect(find.byType(VideoCard), findsWidgets);
          } else {
            expect(find.byType(VideoGridCard), findsWidgets);
          }
          expect(tester.takeException(), isNull);
        },
      );
    }
  });
}
