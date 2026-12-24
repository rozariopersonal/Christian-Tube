import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/notification_service.dart';
import 'package:mobile/core/services/user_push_service.dart';
import 'package:mobile/features/auth/auth_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/models/user.dart';
import 'package:mobile/features/auth/services/auth_token_store.dart';
import 'package:mobile/features/notifications/services/content_notice.dart';
import 'package:mobile/features/notifications/services/pending_content_notices.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';

class _MockNotificationService extends Mock implements NotificationService {}

class _MockLocalNotifPlugin extends Mock
    implements FlutterLocalNotificationsPlugin {}

class _MockAndroidLocalNotifPlugin extends Mock
    implements AndroidFlutterLocalNotificationsPlugin {}

class _MockFirebaseMessaging extends Mock implements FirebaseMessaging {}

class _MockDio extends Mock implements Dio {}

class _MockAuthService extends Mock implements AuthService {}

void main() {
  setUpAll(() {
    registerFallbackValue(const NotificationDetails());
    registerFallbackValue(const InitializationSettings());
    registerFallbackValue(const AndroidNotificationChannel('id', 'name'));
  });

  setUp(() {
    UserPushService.instance.resetForTest();
  });

  test('native video notifications do not create a duplicate background card', () async {
    final notifier = _MockNotificationService();
    const message = RemoteMessage(
      notification: RemoteNotification(title: 'Channel', body: 'Video'),
      data: {
        'type': 'new_video',
        'trayRenderer': 'android',
        'videoId': 'video1',
        'route': '/watch/video1',
      },
    );
    await UserPushService.instance.handleIncomingPushMessage(
      message, isBackground: true, notificationService: notifier,
    );
    expect(UserPushService.extractRouteFromMessage(message), '/watch/video1');
    verifyZeroInteractions(notifier);
  });

  test('background data-only video push is rendered locally with its thumbnail', () async {
    final prior = SharedPreferencesAsyncPlatform.instance;
    SharedPreferencesAsyncPlatform.instance = InMemorySharedPreferencesAsync.empty();
    addTearDown(() => SharedPreferencesAsyncPlatform.instance = prior);
    SharedPreferences.setMockInitialValues({
      AuthTokenStore.keyUser: jsonEncode({
        'id': 'push-reader',
        'email': 'push@example.test',
        'displayName': 'Reader',
      }),
    });

    const thumbnail = 'https://img.youtube.com/vi/video1/hqdefault.jpg';
    final dio = _MockDio();
    when(() => dio.get<List<int>>(
      thumbnail,
      options: any(named: 'options'),
      cancelToken: any(named: 'cancelToken'),
    )).thenAnswer((_) async => Response(
      data: [1, 2, 3, 4],
      statusCode: 200,
      requestOptions: RequestOptions(path: thumbnail),
    ));
    final notifier = _MockNotificationService();
    when(() => notifier.showNewVideoNotification(
      id: any(named: 'id'),
      title: any(named: 'title'),
      body: any(named: 'body'),
      payload: any(named: 'payload'),
      subText: any(named: 'subText'),
      thumbnailBytes: any(named: 'thumbnailBytes'),
      avatarBytes: any(named: 'avatarBytes'),
    )).thenAnswer((_) async {});

    await UserPushService.instance.handleIncomingPushMessage(
      const RemoteMessage(data: {
        'type': 'new_video',
        'videoId': 'video1',
        'channelName': 'Grace Church',
        'title': 'Sunday Sermon',
        'duration': '42:10',
        'thumbnail': thumbnail,
        'route': '/watch/video1',
      }),
      isBackground: true,
      notificationService: notifier,
      imageDio: dio,
    );

    verify(() => notifier.showNewVideoNotification(
      id: UserPushService.notificationIdForVideo('video1'),
      title: 'Grace Church',
      body: 'Sunday Sermon',
      payload: any(named: 'payload', that: contains('"notificationOwner":"push-reader"')),
      subText: '42:10',
      thumbnailBytes: Uint8List.fromList([1, 2, 3, 4]),
      avatarBytes: null,
    )).called(1);
  });

  test(
    'background channel notice posts a generic tray card and replays once',
    () async {
      final prior = SharedPreferencesAsyncPlatform.instance;
      SharedPreferencesAsyncPlatform.instance =
          InMemorySharedPreferencesAsync.empty();
      addTearDown(() => SharedPreferencesAsyncPlatform.instance = prior);
      SharedPreferences.setMockInitialValues({
        AuthTokenStore.keyUser: jsonEncode({
          'id': 'push-reader',
          'email': 'push@example.test',
          'displayName': 'Reader',
        }),
      });
      final notifier = _MockNotificationService();
      when(
        () => notifier.showNotification(
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
        ),
      ).thenAnswer((_) async {});
      const message = RemoteMessage(
        data: {
          'type': 'content_notice',
          'schemaVersion': '1',
          'noticeId': 'offer:one',
          'kind': 'channel_removed',
          'title': 'Channel removed',
          'body': 'This channel is no longer available.',
          'channelId': 'UC_removed',
          'publishedAt': '2026-12-17T00:00:00Z',
          'route': '/watch/ignored',
        },
      );

      for (var attempt = 0; attempt < 2; attempt++) {
        await UserPushService.instance.handleIncomingPushMessage(
          message,
          isBackground: true,
          notificationService: notifier,
        );
      }
      final payloads = verify(
        () => notifier.showNotification(
          id: UserPushService.notificationIdForVideo('notice:offer:one'),
          title: 'Channel removed',
          body: 'This channel is no longer available.',
          payload: captureAny(named: 'payload'),
        ),
      ).captured;
      expect(payloads, hasLength(2));
      final data = jsonDecode(payloads.first as String) as Map;
      expect(data['notificationOwner'], 'push-reader');
      expect(data['noticeId'], 'offer:one');
      expect(data, isNot(contains('route')));

      final scope = '${AppConfig.instanceId}:push-reader';
      await PendingContentNotices.drain('wrong-account', (_notice, _isRead) async {
        fail('Another account must not consume the delivery');
      });
      await PendingContentNotices.drain(scope, (notice, read) async {
        expect(notice.id, 'offer:one');
        expect(read, isFalse);
        await PendingContentNotices.write(scope, notice, read: true);
        return true;
      });
      var readReplays = 0;
      await PendingContentNotices.drain(scope, (notice, read) async {
        expect(notice.channelId, 'UC_removed');
        expect(read, isTrue);
        readReplays++;
        return true;
      });
      expect(readReplays, 1);
      await PendingContentNotices.drain(scope, (_notice, _isRead) async {
        fail('Acknowledged deliveries must not replay');
      });

      await UserPushService.instance.handleIncomingPushMessage(
        const RemoteMessage(
          data: {'type': 'content_notice', 'schemaVersion': '2'},
        ),
        isBackground: true,
        notificationService: notifier,
      );
      verifyNoMoreInteractions(notifier);
    },
  );

  testWidgets('new channel tray logo is optional and URL is scoped to YouTube', (tester) async {
    final prior = SharedPreferencesAsyncPlatform.instance;
    SharedPreferencesAsyncPlatform.instance = InMemorySharedPreferencesAsync.empty();
    addTearDown(() => SharedPreferencesAsyncPlatform.instance = prior);
    SharedPreferences.setMockInitialValues({
      AuthTokenStore.keyUser: jsonEncode({'id': 'reader', 'email': 'reader@example.test', 'displayName': 'Reader'}),
    });
    final notifier = _MockNotificationService();
    final dio = _MockDio();
    const url = 'https://yt3.googleusercontent.com/example';
    final data = {
      'type': 'content_notice',
      'schemaVersion': '1',
      'noticeId': 'brand:new',
      'kind': 'channel_added',
      'title': '✨ New channel added',
      'body': 'Channel is now available.',
      'channelId': 'UC_example',
      'publishedAt': '2026-12-17T00:00:00Z',
      'channelThumbnail': url,
    };
    final notice = ContentNotice.parse(data)!;
    expect(ContentNotice.parse(notice.toJson())!.channelThumbnail, url);
    expect(ContentNotice.parse({...data, 'channelThumbnail': 'http://yt3.googleusercontent.com/example'})!.channelThumbnail, isNull);
    expect(ContentNotice.parse({...data, 'channelThumbnail': 'https://yt3.googleusercontent.com.example.test/example'})!.channelThumbnail, isNull);
    expect(ContentNotice.parse({...data, 'kind': 'channel_removed'})!.channelThumbnail, isNull);
    when(() => notifier.showNotification(
      id: any(named: 'id'), title: any(named: 'title'), body: any(named: 'body'),
      payload: any(named: 'payload'), avatarBytes: any(named: 'avatarBytes'),
    )).thenAnswer((_) async {});
    final recorder = ui.PictureRecorder();
    ui.Canvas(recorder).drawColor(const ui.Color(0xff336699), ui.BlendMode.src);
    final picture = recorder.endRecording();
    final png = await tester.runAsync(() async {
      final image = await picture.toImage(8, 8);
      try {
        return (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
      } finally {
        image.dispose();
      }
    });
    picture.dispose();
    when(() => dio.get<List<int>>(
      url, options: any(named: 'options'), cancelToken: any(named: 'cancelToken'),
    )).thenAnswer((_) async => Response(data: png, requestOptions: RequestOptions(path: url)));
    Future<void> deliver() => UserPushService.instance.handleIncomingPushMessage(
      RemoteMessage(data: data), isBackground: true, notificationService: notifier, imageDio: dio,
    );
    await tester.runAsync(deliver);
    verify(() => notifier.showNotification(
      id: any(named: 'id'), title: '✨ New channel added', body: 'Channel is now available.',
      payload: any(named: 'payload', that: contains(url)), avatarBytes: any(named: 'avatarBytes', that: isNotNull),
    )).called(1);
    when(() => dio.get<List<int>>(
      url, options: any(named: 'options'), cancelToken: any(named: 'cancelToken'),
    )).thenThrow(StateError('logo unavailable'));
    await tester.runAsync(deliver);
    verify(() => notifier.showNotification(
      id: any(named: 'id'), title: '✨ New channel added', body: 'Channel is now available.',
      payload: any(named: 'payload'), avatarBytes: null,
    )).called(1);
  });

  test('background Android-rendered channel notice is not posted again', () async {
    final notifier = _MockNotificationService();
    await UserPushService.instance.handleIncomingPushMessage(
      const RemoteMessage(
        notification: RemoteNotification(title: 'New channel added'),
        data: {
          'type': 'content_notice',
          'schemaVersion': '1',
          'noticeId': 'pilot-times-square-church',
          'kind': 'channel_added',
          'trayRenderer': 'android',
          'channelId': 'UCo-7UxMxgj-WCbG1ExLcylg',
          'title': 'New channel added',
          'body': 'Times Square Church is now available.',
          'publishedAt': '2026-12-17T00:00:00Z',
        },
      ),
      isBackground: true,
      notificationService: notifier,
    );
    verifyZeroInteractions(notifier);
  });

  test('video notification IDs remain stable for redelivery', () {
    expect(UserPushService.notificationIdForVideo('vid99'), 112201457);
    expect(UserPushService.notificationIdForVideo('vid100'), isNot(112201457));
  });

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

    test('falls back to /shorts?id=<videoId> when mediaKind is SHORT and route is absent', () {
      const msg = RemoteMessage(
        data: {
          'type': 'new_video',
          'videoId': 'short1',
          'mediaKind': 'SHORT',
        },
      );
      expect(UserPushService.extractRouteFromMessage(msg), '/shorts?id=short1');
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

  group('UserPushService foreground, background & token lifecycle', () {
    test('handleForegroundMessage shows local notification for new_video', () async {
      final mockNotif = _MockNotificationService();
      when(
        () => mockNotif.showNewVideoNotification(
          avatarBytes: any(named: 'avatarBytes'),
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
          subText: any(named: 'subText'),
          thumbnailBytes: any(named: 'thumbnailBytes'),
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
          avatarBytes: any(named: 'avatarBytes'),
          id: any(named: 'id'),
          title: 'Grace Church',
          body: 'Sunday Sermon',
          payload: any(named: 'payload', that: contains('/watch/vid99')),
          subText: null,
          thumbnailBytes: null,
        ),
      ).called(1);
    });

    test('handleForegroundMessage downloads thumbnail bytes and passes duration subText',
        () async {
      final mockNotif = _MockNotificationService();
      final mockImageDio = _MockDio();
      when(
        () => mockNotif.showNewVideoNotification(
          avatarBytes: any(named: 'avatarBytes'),
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
          subText: any(named: 'subText'),
          thumbnailBytes: any(named: 'thumbnailBytes'),
        ),
      ).thenAnswer((_) async {});
      when(
        () => mockImageDio.get<List<int>>(
          'https://img.youtube.com/vi/vid99/hqdefault.jpg',
          options: any(named: 'options'),
          cancelToken: any(named: 'cancelToken'),
        ),
      ).thenAnswer(
        (_) async => Response<List<int>>(
          data: [1, 2, 3, 4],
          statusCode: 200,
          requestOptions: RequestOptions(
            path: 'https://img.youtube.com/vi/vid99/hqdefault.jpg',
          ),
        ),
      );

      const msg = RemoteMessage(
        notification: RemoteNotification(
          title: 'Grace Church',
          body: 'Sunday Sermon',
        ),
        data: {
          'type': 'new_video',
          'videoId': 'vid99',
          'route': '/watch/vid99',
          'duration': '12:34',
          'thumbnail': 'https://img.youtube.com/vi/vid99/hqdefault.jpg',
        },
      );

      await UserPushService.instance.handleForegroundMessage(
        msg,
        notificationService: mockNotif,
        imageDio: mockImageDio,
      );

      verify(
        () => mockNotif.showNewVideoNotification(
          avatarBytes: any(named: 'avatarBytes'),
          id: any(named: 'id'),
          title: 'Grace Church',
          body: 'Sunday Sermon',
          payload: any(named: 'payload', that: contains('"videoId":"vid99"')),
          subText: '12:34',
          thumbnailBytes: Uint8List.fromList([1, 2, 3, 4]),
        ),
      ).called(1);
    });

    test('downloads and rounds the optional channel avatar independently', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      final recorder = ui.PictureRecorder();
      final canvas = ui.Canvas(recorder);
      canvas.drawColor(const ui.Color(0xff336699), ui.BlendMode.src);
      final picture = recorder.endRecording();
      final image = await picture.toImage(8, 8);
      final source = (await image.toByteData(format: ui.ImageByteFormat.png))!;
      image.dispose();
      picture.dispose();
      const avatar = 'https://example.invalid/channel-avatar.png';
      const thumb = 'https://example.invalid/video-thumbnail.png';
      final mockImageDio = _MockDio();
      final notification = _MockNotificationService();
      when(() => mockImageDio.get<List<int>>(
        avatar, options: any(named: 'options'), cancelToken: any(named: 'cancelToken'),
      )).thenAnswer((_) async => Response(
        data: source.buffer.asUint8List(),
        requestOptions: RequestOptions(path: avatar),
      ));
      when(() => mockImageDio.get<List<int>>(
        thumb, options: any(named: 'options'), cancelToken: any(named: 'cancelToken'),
      )).thenThrow(Exception('thumbnail unavailable'));
      when(() => notification.showNewVideoNotification(
        id: any(named: 'id'), title: any(named: 'title'), body: any(named: 'body'),
        payload: any(named: 'payload'), subText: any(named: 'subText'),
        thumbnailBytes: any(named: 'thumbnailBytes'), avatarBytes: any(named: 'avatarBytes'),
      )).thenAnswer((_) async {});

      await UserPushService.instance.handleForegroundMessage(
        const RemoteMessage(data: {
          'type': 'new_video', 'videoId': 'new-video',
          'channelThumbnail': avatar, 'thumbnail': thumb,
        }),
        notificationService: notification, imageDio: mockImageDio,
      );

      final bytes = verify(() => notification.showNewVideoNotification(
        id: any(named: 'id'), title: any(named: 'title'), body: any(named: 'body'),
        payload: any(named: 'payload'), subText: any(named: 'subText'),
        thumbnailBytes: null, avatarBytes: captureAny(named: 'avatarBytes'),
      )).captured.single as Uint8List;
      final avatarImage = await ui.instantiateImageCodec(bytes);
      final frame = await avatarImage.getNextFrame();
      final pixels = (await frame.image.toByteData())!;
      expect(frame.image.width, 96);
      expect(frame.image.height, 96);
      expect(pixels.getUint8(3), 0); // transparent corner of the circular icon
      expect(pixels.getUint8(((48 * 96 + 48) * 4) + 3), 255);
      frame.image.dispose();
      avatarImage.dispose();
    });

    test('NotificationService.parsePayload handles JSON and plain route strings', () {
      expect(
        NotificationService.parsePayload('/watch/v1'),
        {'route': '/watch/v1'},
      );
      expect(
        NotificationService.parsePayload('{"route":"/watch/v2","videoId":"v2"}'),
        {'route': '/watch/v2', 'videoId': 'v2'},
      );
      expect(NotificationService.parsePayload('  '), isEmpty);
    });

    test('notificationTapBackground and handleWatchLaterAction handle actions safely',
        () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      SharedPreferences.setMockInitialValues({});
      await notificationTapBackground(
        const NotificationResponse(
          notificationResponseType: NotificationResponseType.selectedNotificationAction,
          actionId: NotificationService.actionWatchLater,
          payload: '{"videoId":"vid_wl","title":"Test Sermon","channelName":"CFC"}',
        ),
      );
      await notificationTapBackground(
        const NotificationResponse(
          notificationResponseType: NotificationResponseType.selectedNotificationAction,
          actionId: NotificationService.actionIgnore,
          payload: '/watch/vid_wl',
        ),
      );
    });

    test('headless tray action queues for its signed-in owner, never guest or another account', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      SharedPreferences.setMockInitialValues({'current_user': '{"id":"account-a"}'});
      final prefs = await SharedPreferences.getInstance();
      const prefix = 'pending_watch_later_notification_v1_';

      await notificationTapBackground(const NotificationResponse(
        id: 73,
        notificationResponseType: NotificationResponseType.selectedNotificationAction,
        actionId: NotificationService.actionWatchLater,
        payload: '{"videoId":"test-video","notificationOwner":"account-b"}',
      ));
      await prefs.reload();
      expect(prefs.getKeys().where((key) => key.startsWith(prefix)), isEmpty);

      await notificationTapBackground(const NotificationResponse(
        id: 73,
        notificationResponseType: NotificationResponseType.selectedNotificationAction,
        actionId: NotificationService.actionWatchLater,
        payload: '{"videoId":"test-video","notificationOwner":"account-a","title":"Sermon"}',
      ));
      await prefs.reload();
      final key = prefs.getKeys().singleWhere((key) => key.startsWith(prefix));
      expect(key, endsWith(':account-a:test-video'));
      expect(prefs.getString(key), contains('"notificationId":73'));
      expect(prefs.getKeys().where((key) => key.startsWith('watch_later_v1_guest')), isEmpty);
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
          avatarBytes: any(named: 'avatarBytes'),
          id: any(named: 'id'),
          title: any(named: 'title'),
          body: any(named: 'body'),
          payload: any(named: 'payload'),
        ),
      );
    });

    test('syncTokenIfSignedIn registers token and unregisterOnSignOut deletes it', () async {
      final mockDio = _MockDio();
      when(
        () => mockDio.post(any(), data: any(named: 'data')),
      ).thenAnswer(
        (_) async => Response(
          requestOptions: RequestOptions(path: '/notifications/device-token'),
          statusCode: 200,
        ),
      );
      when(
        () => mockDio.delete(any(), data: any(named: 'data')),
      ).thenAnswer(
        (_) async => Response(
          requestOptions: RequestOptions(path: '/notifications/device-token'),
          statusCode: 200,
        ),
      );

      await UserPushService.instance.syncTokenIfSignedIn(
        dio: mockDio,
        tokenOverride: 'fcm-tok-1',
        isAuthenticatedOverride: true,
      );
      verify(
        () => mockDio.post(
          '/notifications/device-token',
          data: {
            'token': 'fcm-tok-1',
            'platform': 'android',
            'instanceId': AppConfig.instanceId,
            'supportsNativeVideoTray': true,
          },
        ),
      ).called(1);

      await UserPushService.instance.unregisterOnSignOut(
        dio: mockDio,
        tokenOverride: 'fcm-tok-1',
      );
      verify(
        () => mockDio.delete(
          '/notifications/device-token',
          data: {'token': 'fcm-tok-1'},
        ),
      ).called(1);
    });

    test('syncTokenIfSignedIn and unregisterOnSignOut handle errors gracefully', () async {
      final mockDio = _MockDio();
      when(() => mockDio.post(any(), data: any(named: 'data')))
          .thenThrow(Exception('offline'));
      when(() => mockDio.delete(any(), data: any(named: 'data')))
          .thenThrow(Exception('offline'));

      await UserPushService.instance.syncTokenIfSignedIn(
        dio: mockDio,
        tokenOverride: 'fcm-tok-err',
        isAuthenticatedOverride: true,
      );
      await UserPushService.instance.unregisterOnSignOut(
        dio: mockDio,
        tokenOverride: 'fcm-tok-err',
      );
    });

    testWidgets('initialize registers token, handles refresh, openedApp and initialMessage',
        (tester) async {
      final mockMessaging = _MockFirebaseMessaging();
      final mockDio = _MockDio();
      final refreshController = StreamController<String>();
      final openedController = StreamController<RemoteMessage>();
      final foregroundController = StreamController<RemoteMessage>();
      final navigated = <String>[];
      final auth = _MockAuthService();
      when(() => auth.currentUser).thenReturn(const User(
        id: 'tap-reader',
        email: 'tap@example.test',
        displayName: 'Tap reader',
      ));
      const contentMessage = RemoteMessage(data: {
        'type': 'content_notice',
        'schemaVersion': '1',
        'noticeId': 'cold-open',
        'kind': 'article_added',
        'title': 'New article',
        'body': 'A Tamil article is available.',
        'articleId': '2026_12_17',
        'language': 'ta',
        'revision': '0123456789abcdef0123456789abcdef01234567',
        'publishedAt': '2026-12-17T00:00:00Z',
        'route': '/watch/ignore',
      });

      when(() => mockMessaging.requestPermission()).thenAnswer(
        (_) async => const NotificationSettings(
          authorizationStatus: AuthorizationStatus.authorized,
          alert: AppleNotificationSetting.enabled,
          announcement: AppleNotificationSetting.disabled,
          badge: AppleNotificationSetting.enabled,
          carPlay: AppleNotificationSetting.disabled,
          lockScreen: AppleNotificationSetting.enabled,
          notificationCenter: AppleNotificationSetting.enabled,
          showPreviews: AppleShowPreviewSetting.always,
          timeSensitive: AppleNotificationSetting.disabled,
          criticalAlert: AppleNotificationSetting.disabled,
          sound: AppleNotificationSetting.enabled,
          providesAppNotificationSettings: AppleNotificationSetting.disabled,
        ),
      );
      when(() => mockMessaging.getToken()).thenAnswer((_) async => 'tok-init');
      when(() => mockMessaging.onTokenRefresh)
          .thenAnswer((_) => refreshController.stream);
      when(() => mockMessaging.getInitialMessage()).thenAnswer(
        (_) async => contentMessage,
      );
      when(() => mockDio.post(any(), data: any(named: 'data'))).thenAnswer(
        (_) async => Response(
          requestOptions: RequestOptions(path: '/notifications/device-token'),
          statusCode: 200,
        ),
      );

      await UserPushService.instance.initialize(
        onNavigate: navigated.add,
        messagingOverride: mockMessaging,
        onMessageStream: foregroundController.stream,
        onMessageOpenedAppStream: openedController.stream,
        isAndroidOverride: true,
        skipFirebaseInit: true,
        attachAuthListener: false,
        authService: auth,
        dio: mockDio,
        isAuthenticatedOverride: true,
      );

      await tester.pumpWidget(const SizedBox());
      await tester.pump();
      expect(UserPushService.instance.registeredToken, 'tok-init');
      final coldTap = jsonDecode(navigated.single) as Map;
      expect(coldTap['notificationOwner'], 'tap-reader');
      expect(coldTap['noticeId'], 'cold-open');
      expect(coldTap, isNot(contains('route')));
      final article = ContentNotice.parse(
        Map<String, dynamic>.from(coldTap),
      )!.article!;
      expect(article.readerUri.toString(), '/article/2026_12_17?lang=ta');
      expect(article.revision, contentMessage.data['revision']);

      openedController.add(
        const RemoteMessage(
          notification: RemoteNotification(title: 'Grace Church', body: 'Sunday Sermon'),
          data: {
            'type': 'new_video',
            'trayRenderer': 'android',
            'videoId': 'vBg',
            'route': '/watch/vBg',
          },
        ),
      );
      openedController.add(contentMessage);
      refreshController.add('tok-refreshed');
      await tester.pump();

      expect(navigated, contains('/watch/vBg'));
      expect(jsonDecode(navigated.last), coldTap);
      expect(UserPushService.instance.registeredToken, 'tok-refreshed');

      await refreshController.close();
      await openedController.close();
      await foregroundController.close();
    });

    test('appFcmBackgroundHandler handles messages safely', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      await appFcmBackgroundHandler(
        const RemoteMessage(data: {'type': 'new_video'}),
      );
    });

    test('initialize catches messaging errors gracefully and syncTokenIfSignedIn guards empty/unauth',
        () async {
      final mockMessaging = _MockFirebaseMessaging();
      when(() => mockMessaging.requestPermission()).thenThrow(Exception('no gms'));

      await UserPushService.instance.initialize(
        onNavigate: (_) {},
        messagingOverride: mockMessaging,
        isAndroidOverride: true,
        skipFirebaseInit: true,
        attachAuthListener: false,
      );

      final mockDio = _MockDio();
      await UserPushService.instance.syncTokenIfSignedIn(
        dio: mockDio,
        tokenOverride: '',
        isAuthenticatedOverride: true,
      );
      await UserPushService.instance.syncTokenIfSignedIn(
        dio: mockDio,
        tokenOverride: 'tok',
        isAuthenticatedOverride: false,
      );
      await UserPushService.instance.unregisterOnSignOut(
        dio: mockDio,
        tokenOverride: '',
      );
      verifyZeroInteractions(mockDio);
    });

    test('NotificationService.showNewVideoNotification delegates to plugin', () async {
      final mockPlugin = _MockLocalNotifPlugin();
      when(
        () => mockPlugin.show(
          any(),
          any(),
          any(),
          any(),
          payload: any(named: 'payload'),
        ),
      ).thenAnswer((_) async {});

      await NotificationService().showNewVideoNotification(
        id: 42,
        title: 'Channel',
        body: 'Title',
        payload: '/watch/42',
        thumbnailBytes: Uint8List.fromList([10, 20, 30]),
        pluginOverride: mockPlugin,
      );

      verify(
        () => mockPlugin.show(42, 'Channel', 'Title', any(), payload: '/watch/42'),
      ).called(1);
    });

    test('notification separates channel avatar from expanded thumbnail', () async {
      final plugin = _MockLocalNotifPlugin();
      final avatar = Uint8List.fromList([1, 2, 3]);
      final thumbnail = Uint8List.fromList([4, 5, 6]);
      when(() => plugin.show(any(), any(), any(), any(), payload: any(named: 'payload')))
          .thenAnswer((_) async {});

      await NotificationService().showNewVideoNotification(
        id: 42, title: 'Channel', body: 'Video',
        payload: '{"videoId":"vid","notificationOwner":"account"}',
        avatarBytes: avatar, thumbnailBytes: thumbnail, pluginOverride: plugin,
      );
      final details = verify(() => plugin.show(
        42, 'Channel', 'Video', captureAny(), payload: any(named: 'payload'),
      )).captured.single as NotificationDetails;
      final android = details.android!;
      expect(android.largeIcon, isA<ByteArrayAndroidBitmap>());
      expect(android.styleInformation, isA<BigPictureStyleInformation>());
      final watchLater = android.actions!.firstWhere(
        (action) => action.id == NotificationService.actionWatchLater,
      );
      expect(watchLater.cancelNotification, isFalse);
      expect(watchLater.showsUserInterface, isFalse);
    });

    test('didChangeAppLifecycleState retries on resumed', () {
      TestWidgetsFlutterBinding.ensureInitialized();
      UserPushService.instance.didChangeAppLifecycleState(AppLifecycleState.paused);
      UserPushService.instance.didChangeAppLifecycleState(AppLifecycleState.resumed);
    });

    test('initialize uses provided authService instead of creating a new AuthService',
        () async {
      final mockMessaging = _MockFirebaseMessaging();
      final mockDio = _MockDio();
      final mockAuth = _MockAuthService();
      when(() => mockAuth.isAuthenticated).thenReturn(true);
      when(() => mockAuth.addListener(any())).thenReturn(null);
      when(() => mockMessaging.requestPermission()).thenAnswer(
        (_) async => const NotificationSettings(
          authorizationStatus: AuthorizationStatus.authorized,
          alert: AppleNotificationSetting.enabled,
          announcement: AppleNotificationSetting.disabled,
          badge: AppleNotificationSetting.enabled,
          carPlay: AppleNotificationSetting.disabled,
          criticalAlert: AppleNotificationSetting.disabled,
          lockScreen: AppleNotificationSetting.enabled,
          notificationCenter: AppleNotificationSetting.enabled,
          showPreviews: AppleShowPreviewSetting.always,
          sound: AppleNotificationSetting.enabled,
          timeSensitive: AppleNotificationSetting.disabled,
          providesAppNotificationSettings: AppleNotificationSetting.disabled,
        ),
      );
      when(() => mockMessaging.getToken()).thenAnswer((_) async => 'fcm-shared');
      when(() => mockMessaging.onTokenRefresh).thenAnswer((_) => const Stream.empty());
      when(() => mockMessaging.getInitialMessage()).thenAnswer((_) async => null);
      when(() => mockDio.post(any(), data: any(named: 'data'))).thenAnswer(
        (_) async => Response(
          requestOptions: RequestOptions(path: '/notifications/device-token'),
          statusCode: 200,
        ),
      );

      await UserPushService.instance.initialize(
        onNavigate: (_) {},
        messagingOverride: mockMessaging,
        onMessageStream: const Stream.empty(),
        onMessageOpenedAppStream: const Stream.empty(),
        isAndroidOverride: true,
        skipFirebaseInit: true,
        attachAuthListener: true,
        authService: mockAuth,
        dio: mockDio,
      );

      verify(() => mockAuth.addListener(any())).called(1);
      verify(
        () => mockDio.post(
          '/notifications/device-token',
          data: any(named: 'data'),
        ),
      ).called(1);
    });

    test('headless notification setup creates the channel without asking permission',
        () async {
      final mockPlugin = _MockLocalNotifPlugin();
      final mockAndroid = _MockAndroidLocalNotifPlugin();
      when(
        () => mockPlugin.initialize(
          any(),
          onDidReceiveNotificationResponse:
              any(named: 'onDidReceiveNotificationResponse'),
          onDidReceiveBackgroundNotificationResponse:
              any(named: 'onDidReceiveBackgroundNotificationResponse'),
        ),
      ).thenAnswer((_) async => true);
      when(
        () => mockPlugin.resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>(),
      ).thenReturn(mockAndroid);
      when(() => mockAndroid.requestNotificationsPermission())
          .thenThrow(StateError('No Android activity in the background'));
      when(() => mockAndroid.createNotificationChannel(any()))
          .thenAnswer((_) async {});

      await NotificationService().initialize(
        pluginOverride: mockPlugin,
        requestPermission: false,
      );

      final initialization = verify(() => mockPlugin.initialize(
        captureAny(),
        onDidReceiveNotificationResponse: any(named: 'onDidReceiveNotificationResponse'),
        onDidReceiveBackgroundNotificationResponse: any(named: 'onDidReceiveBackgroundNotificationResponse'),
      )).captured.single as InitializationSettings;
      expect(initialization.android!.defaultIcon, AppConfig.androidNotificationIcon);
      verifyNever(() => mockAndroid.requestNotificationsPermission());
      final channel = verify(
        () => mockAndroid.createNotificationChannel(captureAny()),
      ).captured.single as AndroidNotificationChannel;
      expect(channel.id, endsWith('_new_videos_channel'));
      expect(channel.importance, Importance.high);
    });

    test('NotificationService.initialize creates new_videos channel on Android',
        () async {
      final mockPlugin = _MockLocalNotifPlugin();
      final mockAndroid = _MockAndroidLocalNotifPlugin();
      when(
        () => mockPlugin.initialize(
          any(),
          onDidReceiveNotificationResponse: any(named: 'onDidReceiveNotificationResponse'),
          onDidReceiveBackgroundNotificationResponse:
              any(named: 'onDidReceiveBackgroundNotificationResponse'),
        ),
      ).thenAnswer((_) async => true);
      when(
        () => mockPlugin.resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>(),
      ).thenReturn(mockAndroid);
      when(() => mockAndroid.requestNotificationsPermission())
          .thenAnswer((_) async => true);
      when(() => mockAndroid.createNotificationChannel(any()))
          .thenAnswer((_) async {});

      await NotificationService().initialize(pluginOverride: mockPlugin);

      verify(() => mockAndroid.requestNotificationsPermission()).called(1);
      final captured = verify(
        () => mockAndroid.createNotificationChannel(captureAny()),
      ).captured.single as AndroidNotificationChannel;
      expect(captured.id, endsWith('_new_videos_channel'));
      expect(captured.importance, Importance.high);
    });
  });
}
