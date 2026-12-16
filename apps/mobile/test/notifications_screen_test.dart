import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/notifications/screens/notifications_screen.dart';
import 'package:mobile/features/notifications/services/notifications_feed_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockDio extends Mock implements Dio {}

class _MockAuthService extends Mock implements AuthService {}

const _reader = User(
  id: 'reader',
  email: 'reader@example.test',
  displayName: 'Reader',
);

Response<dynamic> _feedResponse(Map<String, bool> readById) => Response(
      requestOptions: RequestOptions(path: '/api/notifications'),
      statusCode: 200,
      data: {
        'items': readById.entries
            .map((entry) => {
                  'videoId': entry.key,
                  'isRead': entry.value,
                })
            .toList(),
      },
    );

Response<dynamic> _readResponse() => Response(
      requestOptions: RequestOptions(path: '/api/notifications/read'),
      statusCode: 201,
      data: {'status': 'ok'},
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('NotificationsScreen renders items, marks read, and opens route with playNow',
      (tester) async {
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.currentUser).thenReturn(_reader);
    var failWrites = false;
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
      (_) async {
        if (failWrites) {
          throw DioException(
            requestOptions: RequestOptions(path: '/api/notifications/read'),
          );
        }
        return _readResponse();
      },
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
    expect(service.unseenCount, 0);
    expect(service.unreadCount, 2);
    verifyNever(() => mockDio.post(
          '/api/notifications/read',
          data: any(named: 'data'),
        ));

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

    failWrites = true;
    await tester.tap(find.text('Mark all read'));
    await tester.pumpAndSettle();
    expect(service.unreadCount, 1);
    expect(find.text('Could not mark notifications as read. Try again.'),
        findsOneWidget);

    failWrites = false;
    await tester.tap(find.text('Mark all read'));
    await tester.pumpAndSettle();
    expect(service.unreadCount, 0);
  });

  testWidgets('NotificationsScreen renders empty state and handles unauthenticated refresh',
      (tester) async {
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.currentUser).thenReturn(null);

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

  testWidgets('seen state survives reopening and is scoped to the account',
      (tester) async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    var currentUser = _reader;
    var read = {'old': false};
    when(() => auth.currentUser).thenAnswer((_) => currentUser);
    when(() => dio.get('/api/notifications',
            queryParameters: any(named: 'queryParameters')))
        .thenAnswer((_) async => _feedResponse(read));

    await tester.runAsync(() async {
      final first = NotificationsFeedService.forTesting(dio: dio, authService: auth);
      await first.refresh();
      expect(first.unseenCount, 1);
      await first.refresh(markSeenIf: () => true);
      expect(first.unseenCount, 0);
      expect(first.unreadCount, 1);

      final reopened = NotificationsFeedService.forTesting(dio: dio, authService: auth);
      read = {'new': false, 'old': false};
      await reopened.refresh();
      expect(reopened.unseenCount, 1);
      expect(reopened.unreadCount, 2);

      currentUser = const User(
        id: 'other-reader',
        email: 'other@example.test',
        displayName: 'Other Reader',
      );
      expect(reopened.items, isEmpty);
      await reopened.refresh();
      expect(reopened.unseenCount, 2);
    });
  });

  testWidgets('failed or invalid acknowledgements leave read state intact',
      (tester) async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    when(() => auth.currentUser).thenReturn(_reader);
    when(() => dio.get('/api/notifications',
            queryParameters: any(named: 'queryParameters')))
        .thenAnswer((_) async => _feedResponse({'old': false}));
    when(() => dio.post('/api/notifications/read', data: any(named: 'data')))
        .thenAnswer((_) async => Response(
              requestOptions: RequestOptions(path: '/api/notifications/read'),
              statusCode: 200,
              data: {'status': 'not_saved'},
            ));

    await tester.runAsync(() async {
      final service = NotificationsFeedService.forTesting(dio: dio, authService: auth);
      await service.refresh();
      expect(await service.markRead(), isFalse);
      expect(await service.markRead(markAll: true), isFalse);
      expect(service.unreadCount, 1);
      expect(service.unseenCount, 1);
    });
  });

  testWidgets('a refresh cannot overwrite a confirmed mark-all response',
      (tester) async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    final firstResponse = Completer<Response<dynamic>>();
    final firstRequested = Completer<void>();
    var requests = 0;
    var serverRead = false;
    when(() => auth.currentUser).thenReturn(_reader);
    when(() => dio.get('/api/notifications',
            queryParameters: any(named: 'queryParameters')))
        .thenAnswer((_) async {
      if (requests++ == 0) {
        firstRequested.complete();
        return firstResponse.future;
      }
      return _feedResponse({'old': serverRead, 'new': false});
    });
    when(() => dio.post('/api/notifications/read', data: any(named: 'data')))
        .thenAnswer((_) async {
      serverRead = true;
      return _readResponse();
    });

    await tester.runAsync(() async {
      final service = NotificationsFeedService.forTesting(dio: dio, authService: auth);
      final oldRefresh = service.refresh();
      await firstRequested.future;
      final mark = service.markRead(markAll: true);
      final freshRefresh = service.refresh();
      firstResponse.complete(_feedResponse({'old': false}));

      await oldRefresh;
      expect(await mark, isTrue);
      await freshRefresh;
      expect(service.unreadCount, 1);
      expect(service.unseenCount, 1);
      expect(service.items.singleWhere((item) => item.videoId == 'old').isRead, isTrue);
    });
  });

}
