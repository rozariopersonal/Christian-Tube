import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/feed/video_feed_screen.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mobile/features/notifications/screens/notifications_screen.dart';
import 'package:mobile/features/notifications/services/notifications_feed_service.dart';
import 'package:mobile/features/notifications/services/notification_inbox_store.dart';
import 'package:mobile/features/notifications/services/content_notice.dart';
import 'package:mobile/features/notifications/services/channel_revocations.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MockDio extends Mock implements Dio {}

class _MockAuthService extends Mock implements AuthService {}

class _ObservableAuthService extends _MockAuthService {
  @override
  User? currentUser;
  final _listeners = <VoidCallback>{};

  @override
  void addListener(VoidCallback listener) => _listeners.add(listener);

  @override
  void removeListener(VoidCallback listener) => _listeners.remove(listener);

  void setUser(User? user) {
    currentUser = user;
    for (final listener in _listeners.toList()) {
      listener();
    }
  }
}

class _MemoryInboxStore implements NotificationInboxStore {
  final rows = <String, String>{};
  bool failRead = false;
  bool failWrite = false;

  @override
  Future<String?> read(String scope) async {
    if (failRead) throw StateError('Storage temporarily unavailable');
    return rows[scope];
  }

  @override
  Future<void> write(String scope, String snapshot) async {
    if (failWrite) throw StateError('Storage is full');
    rows[scope] = snapshot;
  }
}

const _reader = User(
  id: 'reader',
  email: 'reader@example.test',
  displayName: 'Reader',
);
const _otherReader = User(
  id: 'other-reader',
  email: 'other@example.test',
  displayName: 'Other Reader',
);

Response<dynamic> _feedResponse(
  List<String> ids, {
  bool legacyRead = false,
  DateTime? publishedAt,
}) =>
    Response(
      requestOptions: RequestOptions(path: '/api/notifications'),
      statusCode: 200,
      data: {
        'items': ids
            .map((id) => {
                  'videoId': id,
                  'isRead': legacyRead,
                  if (publishedAt != null)
                    'publishedAt': publishedAt.toIso8601String(),
                })
            .toList(),
      },
    );

void _stubFeed(_MockDio dio, Future<Response<dynamic>> Function() fetch) {
  when(() => dio.get('/api/notifications',
          queryParameters: any(named: 'queryParameters')))
      .thenAnswer((_) => fetch());
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('catch-up and offline tray replay share one account-scoped card', () async {
    final dio = _MockDio();
    final auth = _ObservableAuthService()..setUser(_reader);
    final store = _MemoryInboxStore();
    final date = DateTime.now();
    final notice = ContentNotice(
      id: 'notice-1',
      kind: 'channel_removed',
      title: 'Channel removed',
      body: 'This channel is no longer available.',
      publishedAt: date,
      channelId: 'channel-1',
    );
    final removed = <String>[];
    final service = NotificationsFeedService.forTesting(
      dio: dio, authService: auth, store: store,
    )..onChannelRemoved = (id, _) async => removed.add(id);
    when(() => dio.get('/notifications/notices')).thenAnswer((_) async =>
      Response(requestOptions: RequestOptions(path: '/notifications/notices'),
        statusCode: 200, data: [notice.toJson()]));
    when(() => dio.get('/notifications/channel-revocations')).thenAnswer((_) async =>
      Response(requestOptions: RequestOptions(path: '/notifications/channel-revocations'),
        statusCode: 200, data: []));
    _stubFeed(dio, () async => throw StateError('video endpoint offline'));
    await service.refresh();
    expect(removed, ['channel-1']);
    expect(service.items.single.notice?.id, 'notice-1');
    expect(service.unreadCount, 1);

    await service.receiveNotice(notice, markRead: true);
    expect(service.items.single.isRead, isTrue);
    await service.refresh();
    expect(service.items.single.isRead, isTrue);

    service.dispose();
    when(() => dio.get('/notifications/notices')).thenThrow(StateError('offline'));
    final offline = NotificationsFeedService.forTesting(
      dio: dio, authService: auth, store: store,
    );
    await offline.refresh();
    expect(offline.items.single.isRead, isTrue);
    auth.setUser(_otherReader);
    await offline.refresh();
    expect(offline.items, isEmpty);
    offline.dispose();
  });

  testWidgets('foreground resumes reuse a fresh inbox and allow manual refresh',
      (tester) async {
    await tester.pumpWidget(const MaterialApp(home: SizedBox()));
    final dio = _MockDio();
    final auth = _ObservableAuthService()..setUser(_reader);
    var requests = 0;
    _stubFeed(dio, () async {
      requests++;
      return _feedResponse([]);
    });
    final service = NotificationsFeedService.forTesting(
      dio: dio, authService: auth, store: _MemoryInboxStore(),
    );
    service.startWatching();
    await tester.pumpAndSettle();
    expect(requests, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(requests, 1);

    await service.refresh();
    expect(requests, 2);
    auth.setUser(_otherReader);
    await tester.pumpAndSettle();
    expect(requests, 3);
    service.dispose();
  });

  testWidgets('bell opens a generic removal card and marks it read', (
    tester,
  ) async {
    final dio = _MockDio();
    final auth = _ObservableAuthService()..setUser(_reader);
    final store = _MemoryInboxStore();
    final notice = ContentNotice(
      id: 'removed-card',
      kind: 'channel_removed',
      title: 'Channel no longer available',
      body: 'Read about the change here.',
      publishedAt: DateTime.now(),
      channelId: 'UC_removed',
    );
    final service = NotificationsFeedService.forTesting(
      dio: dio,
      authService: auth,
      store: store,
    );
    _stubFeed(dio, () async => _feedResponse([]));
    when(() => dio.get('/notifications/notices')).thenAnswer(
      (_) async => Response(
        requestOptions: RequestOptions(path: '/notifications/notices'),
        statusCode: 200,
        data: [notice.toJson()],
      ),
    );
    ContentNotice? opened;
    await tester.pumpWidget(
      MaterialApp(
        home: NotificationsScreen(
          feedService: service,
          onOpenNotice: (notice) => opened = notice,
          onOpenRoute: (_, {bool playNow = false}) =>
              fail('Notice must not open a video route'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text(notice.title), findsOneWidget);
    expect(find.textContaining(notice.body), findsOneWidget);
    expect(find.byIcon(Icons.remove_circle_outline), findsOneWidget);
    expect(find.byIcon(Icons.circle), findsOneWidget);
    expect(find.text('Watch Later'), findsNothing);
    await tester.tap(find.text(notice.title));
    await tester.pumpAndSettle();

    expect(opened?.id, notice.id);
    expect(find.byIcon(Icons.circle), findsNothing);
    expect(service.items.single.isRead, isTrue);
    await tester.pumpWidget(const SizedBox());
    service.dispose();
  });

  testWidgets('new channel card uses its logo and keeps an icon fallback', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1440, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final dio = _MockDio();
    final auth = _ObservableAuthService()..setUser(_reader);
    final service = NotificationsFeedService.forTesting(
      dio: dio,
      authService: auth,
      store: _MemoryInboxStore(),
    );
    const logo = 'https://yt3.googleusercontent.com/channel-logo';
    final notice = ContentNotice(
      id: 'new-channel-card',
      kind: 'channel_added',
      title: '✨ New channel added',
      body: 'Channel is now available.',
      publishedAt: DateTime.now(),
      channelId: 'UC_new',
      channelThumbnail: logo,
    );
    _stubFeed(dio, () async => _feedResponse([]));
    when(() => dio.get('/notifications/notices')).thenAnswer(
      (_) async => Response(
        requestOptions: RequestOptions(path: '/notifications/notices'),
        statusCode: 200,
        data: [notice.toJson()],
      ),
    );
    await tester.pumpWidget(
      MaterialApp(home: NotificationsScreen(feedService: service)),
    );
    await tester.pumpAndSettle();

    expect(tester.getSize(find.byType(RefreshIndicator)).width, 1080);
    expect(tester.widget<AppBar>(find.byType(AppBar)).automaticallyImplyLeading, isFalse);
    expect(find.text(notice.title), findsOneWidget);
    final logoFinder = find.descendant(
      of: find.byType(ClipOval),
      matching: find.byType(Image),
    );
    expect(logoFinder, findsOneWidget);
    final image = tester.widget<Image>(logoFinder);
    expect(((image.image as ResizeImage).imageProvider as NetworkImage).url, logo);
    final fallback = image.errorBuilder!(
      tester.element(logoFinder),
      StateError('logo unavailable'),
      null,
    );
    expect((fallback as Icon).icon, Icons.add_circle_outline);
    await tester.pumpWidget(const SizedBox());
    service.dispose();
  });

  test('content notice parser never routes unknown or unsafe channel kinds', () {
    final data = {
      'schemaVersion': '1',
      'noticeId': 'id',
      'kind': 'channel_added',
      'title': 'New',
      'body': 'Notice',
      'channelId': '../watch',
      'publishedAt': '2026-12-17T00:00:00Z',
      'route': '/watch/untrusted',
    };
    expect(ContentNotice.parse(data)?.opensChannel, isFalse);
    expect(ContentNotice.parse({...data, 'channelId': 'UC-valid'})?.opensChannel, isTrue);
    expect(ContentNotice.parse({...data, 'kind': 'future_kind'})?.title, 'New');
    expect(ContentNotice.parse({...data, 'schemaVersion': '2'}), isNull);
  });

  test('channel revocations prune only stale channel rows and ignore replay', () async {
    SharedPreferences.setMockInitialValues({
      'ct_cached_home_feed': '[{"channelId":"removed"},{"channelId":"keep"}]',
      'ct_cached_community_shorts_sub_test': '[{"channel_id":"removed"},{"channelId":"keep"}]',
      'unrelated_account_history': 'leave alone',
    });
    final revocations = ChannelRevocations();
    final now = DateTime.now();
    await revocations.apply('removed', now);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('ct_cached_home_feed'), '[{"channelId":"keep"}]');
    expect(prefs.getString('ct_cached_community_shorts_sub_test'), '[{"channelId":"keep"}]');
    expect(prefs.getString('unrelated_account_history'), 'leave alone');
    await prefs.setString('ct_cached_home_feed', '[{"channelId":"removed","id":"fresh"}]');
    final restarted = ChannelRevocations();
    await restarted.apply('removed', now);
    expect(restarted.revision, 0);
    expect(prefs.getString('ct_cached_home_feed'), contains('fresh'));
    expect(restarted.invalidates('removed', now.subtract(const Duration(seconds: 1))), isTrue);
    expect(restarted.invalidates('removed', now.add(const Duration(seconds: 1))), isFalse);
  });

  testWidgets('NotificationsScreen renders items, marks read, and opens route with playNow',
      (tester) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.currentUser).thenReturn(_reader);
    final store = _MemoryInboxStore();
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
    final service = NotificationsFeedService.forTesting(
      dio: mockDio,
      authService: mockAuth,
      store: store,
    );

    String? openedRoute;
    bool? openedPlayNow;
    var allowWatchLater = false;
    final savedVideoIds = <String>[];

    await tester.pumpWidget(
      MaterialApp(
        home: NotificationsScreen(
          feedService: service,
          onSaveWatchLater: (video) async {
            if (!allowWatchLater) return false;
            savedVideoIds.add(video.id);
            return true;
          },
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

    await tester.tap(find.byType(PopupMenuButton<String>).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save to Watch Later'));
    await tester.pumpAndSettle();
    expect(find.text('Could not save to Watch Later. Try again.'), findsOneWidget);
    expect(service.unreadCount, 2);
    ScaffoldMessenger.of(tester.element(find.byType(NotificationsScreen)))
        .removeCurrentSnackBar();
    await tester.pumpAndSettle();

    allowWatchLater = true;
    await tester.tap(find.byType(PopupMenuButton<String>).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save to Watch Later'));
    await tester.pumpAndSettle();
    expect(find.text('Saved to Watch Later'), findsOneWidget);
    expect(savedVideoIds, ['v1']);
    expect(service.unreadCount, 1);
    // Finish the earlier success snackbar before testing the write error.
    ScaffoldMessenger.of(tester.element(find.byType(NotificationsScreen)))
        .removeCurrentSnackBar();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Grace Church: Grace Sermon'));
    await tester.pumpAndSettle();

    expect(openedRoute, '/watch/v1');
    expect(openedPlayNow, isTrue);
    expect(service.unreadCount, 1);

    store.failWrite = true;
    await tester.tap(find.text('Mark all read'));
    await tester.pumpAndSettle();
    expect(service.unreadCount, 1);
    expect(find.text('Could not save read status on this device. Try again.'),
        findsOneWidget);

    store.failWrite = false;
    await tester.tap(find.text('Mark all read'));
    await tester.pumpAndSettle();
    expect(service.unreadCount, 0);
    verifyNever(() => mockDio.post(
          '/api/notifications/read',
          data: any(named: 'data'),
        ));
  });

  testWidgets('NotificationsScreen renders empty state and handles unauthenticated refresh',
      (tester) async {
    final mockDio = _MockDio();
    final mockAuth = _MockAuthService();
    when(() => mockAuth.currentUser).thenReturn(null);

    final service = NotificationsFeedService.forTesting(
      dio: mockDio,
      authService: mockAuth,
      store: _MemoryInboxStore(),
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

  testWidgets('signed-out startup catches sign-in and missed push without polling in background',
      (tester) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final dio = _MockDio();
    final auth = _ObservableAuthService();
    final service = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: _MemoryInboxStore(),
        clock: () => tester.binding.clock.now());
    addTearDown(service.dispose);
    var requests = 0;
    var items = ['first'];
    _stubFeed(dio, () async {
      requests++;
      return _feedResponse(items);
    });

    service.startWatching();
    service.startWatching();
    await tester.pump();
    expect(requests, 0);

    auth.setUser(_reader);
    await tester.pump();
    expect(requests, 1);
    expect(service.unseenCount, 1);

    items = ['next', 'first'];
    await tester.pump(const Duration(minutes: 2));
    expect(requests, 1);
    await tester.pump(const Duration(minutes: 13));
    expect(requests, 2);
    expect(service.unseenCount, 2);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    items = ['missed-in-background', 'next', 'first'];
    await tester.pump(const Duration(minutes: 3));
    expect(requests, 2);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(requests, 2);
    await tester.pump(const Duration(minutes: 2));
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(requests, 3);
    expect(service.unseenCount, 3);

    auth.setUser(null);
    expect(service.unseenCount, 0);
    await tester.pump(const Duration(minutes: 2));
    expect(requests, 3);
    service.stopWatching();
  });

  testWidgets('badge follows root auth even when a feature replaces shared auth',
      (tester) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final oldShared = AuthService.shared;
    addTearDown(() => AuthService.shared = oldShared);
    final dio = _MockDio();
    final root = _ObservableAuthService();
    final feature = _ObservableAuthService();
    AuthService.shared = feature;
    final service = NotificationsFeedService.forTesting(
        dio: dio, store: _MemoryInboxStore());
    addTearDown(service.dispose);
    var requests = 0;
    var ids = ['first'];
    _stubFeed(dio, () async {
      requests++;
      return _feedResponse(ids);
    });

    service.startWatching(authService: root);
    feature.setUser(_otherReader);
    await tester.pump();
    expect(requests, 0);
    root.setUser(_reader);
    await tester.pump();
    expect(service.unseenCount, 1);

    AuthService.shared = _ObservableAuthService();
    ids = ['latest', 'first'];
    await service.refresh();
    expect(service.unseenCount, 2);
    expect(requests, 2);

    root.setUser(null);
    expect(service.unseenCount, 0);
    service.stopWatching();
  });

  for (final width in [320.0, 390.0]) {
    testWidgets('feed header reflects new notifications at width $width',
        (tester) async {
      tester.view.physicalSize = Size(width, 700);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final dio = _MockDio();
      final auth = _MockAuthService();
      when(() => auth.currentUser).thenReturn(_reader);
      final service = NotificationsFeedService.forTesting(
          dio: dio, authService: auth, store: _MemoryInboxStore());
      addTearDown(service.dispose);
      const headerIcon = Icons.notifications_outlined;
      final headerBadge = find.byWidgetPredicate((widget) =>
          widget is Badge &&
          widget.child is Icon &&
          (widget.child as Icon).icon == headerIcon);
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: VideoFeedScreen(notificationsFeedService: service),
      ));
      await tester.pump(const Duration(milliseconds: 300));
      expect(tester.widget<Badge>(headerBadge).isLabelVisible, isFalse);

      _stubFeed(dio, () async => _feedResponse(['new']));
      await service.refresh();
      await tester.pump();
      expect(tester.widget<Badge>(headerBadge).isLabelVisible, isTrue);

      await service.refresh(markSeenIf: () => true);
      await tester.pump();
      expect(tester.widget<Badge>(headerBadge).isLabelVisible, isFalse);
      expect(service.unreadCount, 1);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  test('cached inbox and read state survive restart and work offline', () async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    final store = _MemoryInboxStore();
    when(() => auth.currentUser).thenReturn(_reader);
    _stubFeed(dio, () async => _feedResponse(['old', 'old'], legacyRead: true));
    final first = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);

    await first.refresh(markSeenIf: () => true);
    expect(first.items.single.videoId, 'old');
    expect(first.unreadCount, 1); // Legacy read flags are deliberately ignored.
    expect(first.unseenCount, 0);
    verify(() => dio.get('/api/notifications',
        queryParameters: {'limit': 40, 'includeReadState': 'false'})).called(1);

    _stubFeed(dio, () async => throw StateError('Offline'));
    final restarted = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    await restarted.refresh();
    expect(restarted.items.single.videoId, 'old');
    expect(restarted.unseenCount, 0);
    expect(restarted.error, isNotNull);
    expect(await restarted.markRead(markAll: true), isTrue);

    final reopened = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    // A newly discovered video has an older publication date.
    _stubFeed(dio, () async => _feedResponse(['backfill', 'old'],
        publishedAt: DateTime.now().subtract(const Duration(days: 2))));
    await reopened.refresh();
    expect(reopened.unseenCount, 1);
    expect(reopened.items.first.isRead, isFalse);
    expect(reopened.items.last.isRead, isTrue);
    verifyNever(() => dio.post(
          '/api/notifications/read', data: any(named: 'data')));
  });

  test('mark all works while a refresh is pending and excludes later alerts',
      () async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    final store = _MemoryInboxStore();
    when(() => auth.currentUser).thenReturn(_reader);
    _stubFeed(dio, () async => _feedResponse(['old']));
    final service = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    await service.refresh();

    final pending = Completer<Response<dynamic>>();
    final started = Completer<void>();
    _stubFeed(dio, () {
      started.complete();
      return pending.future;
    });
    final refreshing = service.refresh();
    await started.future;
    expect(await service.markRead(markAll: true), isTrue);
    expect(service.unreadCount, 0);

    pending.complete(_feedResponse(['new', 'old']));
    await refreshing;
    expect(service.unseenCount, 1);
    expect(service.items.first.videoId, 'new');
    expect(service.items.first.isRead, isFalse);
    expect(service.items.last.isRead, isTrue);
  });

  test('late responses do not replace a new account or a newer refresh',
      () async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    var account = _reader;
    when(() => auth.currentUser).thenAnswer((_) => account);
    final service = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: _MemoryInboxStore());

    final stale = Completer<Response<dynamic>>();
    final started = Completer<void>();
    _stubFeed(dio, () {
      started.complete();
      return stale.future;
    });
    final oldRefresh = service.refresh();
    await started.future;

    account = _otherReader;
    expect(service.items, isEmpty);
    _stubFeed(dio, () async => _feedResponse(['private-other']));
    await service.refresh(markSeenIf: () => true);
    stale.complete(_feedResponse(['private-first']));
    await oldRefresh;
    expect(service.items.single.videoId, 'private-other');
    expect(service.unseenCount, 0);

    account = _reader;
    _stubFeed(dio, () async => _feedResponse(['private-first']));
    await service.refresh();
    expect(service.unseenCount, 1);

    final staleSameAccount = Completer<Response<dynamic>>();
    final sameAccountStarted = Completer<void>();
    _stubFeed(dio, () {
      sameAccountStarted.complete();
      return staleSameAccount.future;
    });
    final staleRefresh = service.refresh();
    await sameAccountStarted.future;
    _stubFeed(dio, () async => _feedResponse(['latest']));
    await service.refresh();
    staleSameAccount.complete(_feedResponse(['older']));
    await staleRefresh;
    expect(service.items.single.videoId, 'latest');
  });

  test('storage read failures do not overwrite saved state; a corrupt cache rebuilds',
      () async {
    final dio = _MockDio();
    final auth = _MockAuthService();
    final store = _MemoryInboxStore();
    when(() => auth.currentUser).thenReturn(_reader);
    _stubFeed(dio, () async => _feedResponse(['v']));
    final first = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    await first.refresh();
    expect(await first.markRead(videoId: 'v'), isTrue);
    final saved = store.rows.values.single;

    store.failRead = true;
    final next = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    await next.refresh();
    expect(next.items.single.videoId, 'v');
    expect(await next.markRead(videoId: 'v'), isFalse);
    expect(store.rows.values.single, saved);

    store.failRead = false;
    await next.refresh();
    expect(next.items.single.isRead, isTrue);
    store.rows.updateAll((_, __) => '{not json');
    final repaired = NotificationsFeedService.forTesting(
        dio: dio, authService: auth, store: store);
    await repaired.refresh();
    expect(repaired.items.single.videoId, 'v');
    expect(repaired.items.single.isRead, isFalse);
    expect(store.rows.values.single, isNot('{not json'));
  });

}
