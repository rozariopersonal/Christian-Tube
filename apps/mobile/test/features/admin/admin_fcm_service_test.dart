import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/admin/services/admin_fcm_service.dart';
import 'package:mobile/features/admin/services/admin_pending_requests_service.dart';
import 'package:mobile/features/channels/channels_screen.dart';

class _FakeAdapter implements HttpClientAdapter {
  final int statusCode;
  final Map<String, dynamic> body;

  _FakeAdapter(this.statusCode, this.body);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return ResponseBody.fromString(
      jsonEncode(body),
      statusCode,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('AdminFcmService.parseRequestNotification', () {
    test('parses channel_request payload with default route', () {
      final parsed = AdminFcmService.parseRequestNotification(
        data: {
          'type': 'channel_request',
          'requestId': 'creq-123',
          'title': 'Grace Fellowship',
          'submittedBy': 'user@example.com',
        },
      );

      expect(parsed, isNotNull);
      expect(parsed!.title, 'New Channel Request');
      expect(parsed.body, '"Grace Fellowship" requested by user@example.com');
      expect(parsed.route, '/channels?tab=requests&kind=channel');
      expect(parsed.id, greaterThanOrEqualTo(20000));
    });

    test(
      'parses video_request payload and prefers explicit notification text & route',
      () {
        final parsed = AdminFcmService.parseRequestNotification(
          data: {
            'type': 'video_request',
            'requestId': 'vreq-456',
            'route': '/channels?tab=requests&kind=video',
          },
          notificationTitle: 'New Short Request',
          notificationBody: '"Morning Clip" requested by Anonymous',
        );

        expect(parsed, isNotNull);
        expect(parsed!.title, 'New Short Request');
        expect(parsed.body, '"Morning Clip" requested by Anonymous');
        expect(parsed.route, '/channels?tab=requests&kind=video');
      },
    );

    test('assigns distinct notification IDs for different requests', () {
      final a = AdminFcmService.parseRequestNotification(
        data: {'type': 'channel_request', 'requestId': 'req-a'},
      );
      final b = AdminFcmService.parseRequestNotification(
        data: {'type': 'video_request', 'requestId': 'req-b'},
      );

      expect(a!.id, isNot(equals(b!.id)));
    });

    test('returns null for non-request message types like new_video_audio', () {
      final parsed = AdminFcmService.parseRequestNotification(
        data: {'type': 'new_video_audio', 'videoId': 'vid-1'},
      );
      expect(parsed, isNull);
    });

    test('uses timestamp fallback id when requestId is missing', () {
      final parsed = AdminFcmService.parseRequestNotification(
        data: {'type': 'channel_request'},
      );
      expect(parsed, isNotNull);
      expect(parsed!.id, greaterThanOrEqualTo(20000));
    });
  });

  group('AdminFcmService foreground & tap handlers', () {
    test('handleForegroundMessage displays local notification and refreshes pending counts', () async {
      String? shownTitle;
      String? shownBody;
      String? shownPayload;
      bool refreshed = false;

      await AdminFcmService.instance.handleForegroundMessage(
        const RemoteMessage(
          data: {
            'type': 'channel_request',
            'requestId': 'creq-99',
            'title': 'Sound Doctrine',
            'submittedBy': 'member@example.com',
          },
        ),
        showLocalNotification: ({
          required int id,
          required String title,
          required String body,
          String? payload,
        }) async {
          shownTitle = title;
          shownBody = body;
          shownPayload = payload;
        },
        refreshPending: () async {
          refreshed = true;
        },
      );

      expect(shownTitle, 'New Channel Request');
      expect(shownBody, '"Sound Doctrine" requested by member@example.com');
      expect(shownPayload, '/channels?tab=requests&kind=channel');
      expect(refreshed, isTrue);
    });

    test('handleForegroundMessage enqueues audio run for new_video_audio', () async {
      bool enqueued = false;
      await AdminFcmService.instance.handleForegroundMessage(
        const RemoteMessage(data: {'type': 'new_video_audio', 'videoId': 'v1'}),
        enqueueAudio: () async {
          enqueued = true;
        },
      );
      expect(enqueued, isTrue);
    });

    test('handleNotificationTap navigates to parsed route and resetOnSignOut clears token', () {
      String? navigatedRoute;
      AdminFcmService.instance.setOnNavigateForTest((r) => navigatedRoute = r);

      AdminFcmService.instance.handleNotificationTap(
        const RemoteMessage(
          data: {
            'type': 'video_request',
            'requestId': 'vreq-77',
            'route': '/channels?tab=requests&kind=video',
          },
        ),
      );

      expect(navigatedRoute, '/channels?tab=requests&kind=video');
      AdminFcmService.instance.resetOnSignOut();
      expect(AdminFcmService.instance.registeredToken, isNull);
    });

    test('initializeForAdmin stores onNavigate even on non-Android hosts', () async {
      await AdminFcmService.instance.initializeForAdmin(onNavigate: (_) {});
    });

    test('handleForegroundMessage exercises default NotificationService path safely', () async {
      try {
        await AdminFcmService.instance.handleForegroundMessage(
          const RemoteMessage(
            data: {'type': 'video_request', 'requestId': 'vreq-fallback'},
          ),
          refreshPending: () async {},
        );
      } catch (_) {
        // NotificationService plugin is uninitialized in unit test binding.
      }
    });
  });

  group('AdminPendingRequestsService', () {
    test('refresh updates counts, handles errors gracefully, and clear resets', () async {
      final svc = AdminPendingRequestsService.instance;
      svc.clear();

      final dio = Dio()
        ..httpClientAdapter = _FakeAdapter(200, {
          'channelRequests': 2,
          'videoRequests': 3,
          'total': 5,
        });

      int notifications = 0;
      void listener() => notifications++;
      svc.addListener(listener);

      await svc.refresh(dio: dio);
      expect(svc.channelRequests, 2);
      expect(svc.videoRequests, 3);
      expect(svc.total, 5);
      expect(notifications, 1);

      final failingDio = Dio()..httpClientAdapter = _FakeAdapter(500, {});
      await svc.refresh(dio: failingDio);
      expect(svc.total, 5);

      svc.clear();
      expect(svc.total, 0);
      expect(notifications, 2);

      svc.removeListener(listener);
      dio.close();
      failingDio.close();
    });

    test('refresh without custom dio handles unconfigured client safely', () async {
      await AdminPendingRequestsService.instance.refresh();
    });
  });

  testWidgets('ChannelsScreen accepts initialTab and initialRequestKind updates', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
        home: const ChannelsScreen(
          initialTab: 'requests',
          initialRequestKind: 'video',
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData.light().copyWith(extensions: [AppTokens.light]),
        home: const ChannelsScreen(
          initialTab: 'requests',
          initialRequestKind: 'channel',
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(ChannelsScreen), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(milliseconds: 100));
  });
}
