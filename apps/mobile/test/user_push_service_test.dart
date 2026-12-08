import 'package:dio/dio.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/notification_service.dart';
import 'package:mobile/core/services/user_push_service.dart';
import 'package:mocktail/mocktail.dart';

class _MockNotificationService extends Mock implements NotificationService {}

class _MockDio extends Mock implements Dio {}

void main() {
  group('UserPushService.extractRouteFromMessage', () {
    test('returns explicit route for new_video message', () {
      const msg = RemoteMessage(
        data: {
          'type': 'new_video',
          'videoId': 'abc123',
          'route': '/watch/abc123',
        },
      );
      expect(UserPushService.extractRouteFromMessage(msg), '/watch/abc123');
    });

    test('falls back to /shorts when mediaKind is SHORT and route is absent', () {
      const msg = RemoteMessage(
        data: {
          'type': 'new_video',
          'videoId': 'short1',
          'mediaKind': 'SHORT',
        },
      );
      expect(UserPushService.extractRouteFromMessage(msg), '/shorts');
    });

    test('returns null for non-new_video message types', () {
      const msg = RemoteMessage(
        data: {
          'type': 'new_video_audio',
          'videoId': 'abc123',
        },
      );
      expect(UserPushService.extractRouteFromMessage(msg), isNull);
    });
  });

  group('UserPushService foreground & token lifecycle', () {
    test('handleForegroundMessage shows local notification for new_video', () async {
      final mockNotif = _MockNotificationService();
      when(
        () => mockNotif.showNewVideoNotification(
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
        ),
      ).thenAnswer((_) async {});

      const msg = RemoteMessage(
        notification: RemoteNotification(
          title: 'Grace Church',
          body: 'Sunday Sermon',
        ),
        data: {
          'type': 'new_video',
          'videoId': 'vid99',
          'route': '/watch/vid99',
        },
      );

      await UserPushService.instance.handleForegroundMessage(
        msg,
        notificationService: mockNotif,
      );

      verify(
        () => mockNotif.showNewVideoNotification(
          id: any(named: 'id'),
          title: 'Grace Church',
          body: 'Sunday Sermon',
          payload: '/watch/vid99',
        ),
      ).called(1);
    });

    test('handleForegroundMessage ignores non-new_video messages', () async {
      final mockNotif = _MockNotificationService();
      const msg = RemoteMessage(data: {'type': 'other'});

      await UserPushService.instance.handleForegroundMessage(
        msg,
        notificationService: mockNotif,
      );

      verifyNever(
        () => mockNotif.showNewVideoNotification(
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
        ),
      );
    });

    test('syncTokenIfSignedIn and unregisterOnSignOut no-op cleanly when no token', () async {
      final mockDio = _MockDio();
      await UserPushService.instance.syncTokenIfSignedIn(dio: mockDio);
      await UserPushService.instance.unregisterOnSignOut(dio: mockDio);
      verifyZeroInteractions(mockDio);
    });
  });
}
