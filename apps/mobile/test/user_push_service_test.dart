import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/user_push_service.dart';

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
}
