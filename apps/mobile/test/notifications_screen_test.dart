import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/notifications/screens/notifications_screen.dart';
import 'package:mobile/features/notifications/services/notifications_feed_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockDio extends Mock implements Dio {}

class _MockAuthService extends Mock implements AuthService {}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('NotificationsScreen renders items, marks read, and opens route with playNow',
      (tester) async {
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.isAuthenticated).thenReturn(true);
    when(
      () => mockDio.get(
        '/api/notifications',
        queryParameters: any(named: 'queryParameters'),
      ),
    ).thenAnswer(
      (_) async => Response(
        requestOptions: RequestOptions(path: '/api/notifications'),
        statusCode: 200,
        data: {
          'unreadCount': 2,
          'items': [
            {
              'videoId': 'v1',
              'title': 'Grace Sermon',
              'thumbnail': '',
              'duration': '14:20',
              'publishedAt': DateTime.now()
                  .subtract(const Duration(minutes: 5))
                  .toIso8601String(),
              'type': 'VIDEO',
              'mediaKind': 'VIDEO',
              'channelId': 'UC1',
              'channelName': 'Grace Church',
              'route': '/watch/v1',
              'isRead': false,
            },
            {
              'videoId': 's1',
              'title': 'Short Clip',
              'thumbnail': '',
              'duration': '0:45',
              'publishedAt': DateTime.now()
                  .subtract(const Duration(hours: 2))
                  .toIso8601String(),
              'type': 'SHORT',
              'mediaKind': 'SHORT',
              'channelId': 'UC1',
              'channelName': 'Grace Church',
              'isRead': false,
            },
          ],
        },
      ),
    );
    when(
      () => mockDio.post(
        '/api/notifications/read',
        data: any(named: 'data'),
      ),
    ).thenAnswer(
      (_) async => Response(
        requestOptions: RequestOptions(path: '/api/notifications/read'),
        statusCode: 200,
        data: {'status': 'ok'},
      ),
    );

    final service = NotificationsFeedService.forTesting(
      dio: mockDio,
      authService: mockAuth,
    );

    String? openedRoute;
    bool? openedPlayNow;

    await tester.pumpWidget(
      MaterialApp(
        home: NotificationsScreen(
          feedService: service,
          onOpenRoute: (route, {bool playNow = false}) {
            openedRoute = route;
            openedPlayNow = playNow;
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Grace Church: Grace Sermon'), findsOneWidget);
    expect(find.text('14:20'), findsOneWidget);
    expect(find.text('5m ago'), findsOneWidget);
    expect(find.text('2h ago'), findsOneWidget);
    expect(find.text('Mark all read'), findsOneWidget);

    await tester.tap(find.byType(PopupMenuButton<String>).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save to Watch Later'));
    await tester.pumpAndSettle();
    expect(find.text('Saved to Watch Later'), findsOneWidget);

    await tester.tap(find.text('Grace Church: Grace Sermon'));
    await tester.pumpAndSettle();

    expect(openedRoute, '/watch/v1');
    expect(openedPlayNow, isTrue);
    expect(service.unreadCount, 1);

    await tester.tap(find.text('Mark all read'));
    await tester.pumpAndSettle();
    expect(service.unreadCount, 0);
  });

  testWidgets('NotificationsScreen renders empty state and handles unauthenticated refresh',
      (tester) async {
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.isAuthenticated).thenReturn(false);

    final service = NotificationsFeedService.forTesting(
      dio: mockDio,
      authService: mockAuth,
    );

    await tester.pumpWidget(
      MaterialApp(
        home: NotificationsScreen(feedService: service),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Your notifications live here'), findsOneWidget);
    expect(service.items, isEmpty);
    await service.markRead(markAll: true);
  });
}
