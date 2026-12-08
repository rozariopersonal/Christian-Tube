import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/services/admin_fcm_service.dart';
import 'package:mobile/features/admin/services/admin_pending_requests_service.dart';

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

    test('parses video_request payload and prefers explicit notification text & route', () {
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
    });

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
  });

  group('AdminPendingRequestsService', () {
    test('clear resets counts and notifies listeners', () {
      final svc = AdminPendingRequestsService.instance;
      svc.clear();
      expect(svc.total, 0);
      expect(svc.channelRequests, 0);
      expect(svc.videoRequests, 0);
    });
  });
}
