import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugPrint, defaultTargetPlatform, kIsWeb, visibleForTesting;
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../features/auth/services/auth_token_store.dart';
import '../../features/auth/auth_service.dart';
import '../../features/feed/video_service.dart';
import '../../features/notifications/services/notifications_feed_service.dart';
import '../api/api_client.dart';
import '../config/app_config.dart';
import 'notification_service.dart';
import '../../features/notifications/services/content_notice.dart';
import '../../features/notifications/services/pending_content_notices.dart';

@pragma('vm:entry-point')
Future<void> appFcmBackgroundHandler(RemoteMessage message) async {
  try {
    WidgetsFlutterBinding.ensureInitialized();
    await AppConfig.initialize();
    // The FCM background isolate has no Android activity for a permission prompt.
    await NotificationService().initialize(requestPermission: false);
    await UserPushService.instance.handleIncomingPushMessage(
      message,
      isBackground: true,
    );
  } catch (e) {
    debugPrint('FCM background handler warning: $e');
  }
}

class UserPushService with WidgetsBindingObserver {
  static final UserPushService instance = UserPushService._();
  UserPushService._();

  String? _registeredToken;
  String? _syncedForToken;
  bool _initialized = false;
  bool _authListenerAttached = false;
  bool _lifecycleObserverAttached = false;
  void Function(String route)? _onNavigate;
  AuthService? _authService;

  bool get _isAndroid =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  String? get registeredToken => _registeredToken;

  @visibleForTesting
  void resetForTest() {
    if (_lifecycleObserverAttached) {
      WidgetsBinding.instance.removeObserver(this);
      _lifecycleObserverAttached = false;
    }
    _registeredToken = null;
    _syncedForToken = null;
    _initialized = false;
    _authListenerAttached = false;
    _onNavigate = null;
    _authService = null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    unawaited(NotificationService().replayPendingWatchLater());
    if (!_initialized && _onNavigate != null) {
      initialize(onNavigate: _onNavigate!);
      return;
    }
    if (_registeredToken != null && _syncedForToken != _registeredToken) {
      syncTokenIfSignedIn();
    }
  }

  /// Use the same Android notification ID if Firebase redelivers a video
  /// after the process restarts. Posting again replaces the existing card.
  @visibleForTesting
  static int notificationIdForVideo(String videoId) {
    var hash = 0;
    for (final unit in videoId.codeUnits) {
      hash = (hash * 31 + unit) & 0x7fffffff;
    }
    return hash;
  }

  static String? extractRouteFromMessage(RemoteMessage message) {
    final data = message.data;
    if (data['type'] != 'new_video') return null;
    final rawRoute = data['route']?.toString().trim();
    if (rawRoute != null && rawRoute.isNotEmpty) return rawRoute;
    final videoId = data['videoId']?.toString().trim();
    if (videoId != null && videoId.isNotEmpty) {
      return data['mediaKind'] == 'SHORT' ? '/shorts?id=$videoId' : '/watch/$videoId';
    }
    return null;
  }

  Future<void> initialize({
    required void Function(String route) onNavigate,
    FirebaseMessaging? messagingOverride,
    Stream<RemoteMessage>? onMessageStream,
    Stream<RemoteMessage>? onMessageOpenedAppStream,
    bool? isAndroidOverride,
    bool skipFirebaseInit = false,
    bool attachAuthListener = true,
    AuthService? authService,
    Dio? dio,
    bool? isAuthenticatedOverride,
  }) async {
    _onNavigate = onNavigate;
    if (authService != null) {
      _authService = authService;
    }
    if (!(isAndroidOverride ?? _isAndroid) || _initialized) return;

    if (!_lifecycleObserverAttached) {
      try {
        WidgetsBinding.instance.addObserver(this);
        _lifecycleObserverAttached = true;
      } catch (_) {}
    }

    try {
      if (!skipFirebaseInit) {
        if (Firebase.apps.isEmpty) {
          await Firebase.initializeApp();
        }
        FirebaseMessaging.onBackgroundMessage(appFcmBackgroundHandler);
        await NotificationService().ensureAndroidNotificationSetup().catchError((_) {});
      }

      final messaging = messagingOverride ?? FirebaseMessaging.instance;
      await messaging.requestPermission();

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        _registeredToken = token;
        await syncTokenIfSignedIn(
          dio: dio,
          isAuthenticatedOverride: isAuthenticatedOverride,
        );
      }

      messaging.onTokenRefresh.listen((newToken) async {
        _registeredToken = newToken;
        _syncedForToken = null;
        await syncTokenIfSignedIn(
          dio: dio,
          isAuthenticatedOverride: isAuthenticatedOverride,
        );
      });

      final auth = _authService ?? AuthService.shared;
      if (attachAuthListener && !_authListenerAttached && auth != null) {
        _authListenerAttached = true;
        auth.addListener(() {
          if (auth.isAuthenticated) {
            syncTokenIfSignedIn();
          }
        });
      }

      (onMessageStream ?? FirebaseMessaging.onMessage).listen((message) {
        handleForegroundMessage(message);
      });

      (onMessageOpenedAppStream ?? FirebaseMessaging.onMessageOpenedApp)
          .listen((message) {
        final route = _contentPayload(message) ?? extractRouteFromMessage(message);
        if (route != null && route.isNotEmpty) {
          _onNavigate?.call(route);
        }
      });

      final initialMessage = await messaging.getInitialMessage();
      if (initialMessage != null) {
        final route = _contentPayload(initialMessage) ?? extractRouteFromMessage(initialMessage);
        if (route != null && route.isNotEmpty) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            _onNavigate?.call(route);
          });
        }
      }

      _initialized = true;
    } catch (e) {
      // Non-fatal: e.g. flavors or local builds without google-services.json
      debugPrint('UserPushService init skipped: $e');
    }
  }

  Future<void> handleForegroundMessage(
    RemoteMessage message, {
    NotificationService? notificationService,
    Dio? imageDio,
  }) =>
      handleIncomingPushMessage(
        message,
        isBackground: false,
        notificationService: notificationService,
        imageDio: imageDio,
      );

  String? _contentPayload(RemoteMessage message) {
    if (message.data['type'] != 'content_notice') return null;
    final notice = ContentNotice.parse(message.data);
    final owner = (_authService ?? AuthService.shared)?.currentUser?.id;
    if (notice == null || owner == null || owner.isEmpty) return null;
    return jsonEncode({...notice.toJson(), 'notificationOwner': owner});
  }

  Future<void> _handleContentNotice(
    RemoteMessage message, {
    required bool isBackground,
    NotificationService? notificationService,
    Dio? imageDio,
  }) async {
    final notice = ContentNotice.parse(message.data);
    if (notice == null) return;
    String? owner;
    if (isBackground) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.reload();
      owner = (await AuthTokenStore.instance.readUser())?.id;
    } else {
      owner = (_authService ?? AuthService.shared)?.currentUser?.id;
    }
    if (owner == null || owner.isEmpty) return;
    try {
      if (isBackground) {
        await PendingContentNotices.write(
          '${AppConfig.instanceId}:${Uri.encodeComponent(owner)}', notice,
        );
      } else {
        await NotificationsFeedService.instance.receiveNotice(notice);
      }
    } catch (e) {
      debugPrint('Content notice local storage warning: $e');
    }
    Uint8List? avatar;
    final thumbnail = notice.channelThumbnail;
    if (thumbnail != null) {
      final client = imageDio ?? Dio();
      try {
        avatar = await _loadNotificationImage(
          client, thumbnail, circle: true, compact: true,
        ).timeout(const Duration(milliseconds: 600), onTimeout: () => null);
      } finally {
        if (imageDio == null) client.close(force: true);
      }
    }
    await (notificationService ?? NotificationService()).showNotification(
      id: notificationIdForVideo(notice.inboxId),
      title: notice.title,
      body: notice.body,
      avatarBytes: avatar,
      payload: jsonEncode({...notice.toJson(), 'notificationOwner': owner}),
    );
  }

  Future<void> handleIncomingPushMessage(
    RemoteMessage message, {
    bool isBackground = false,
    NotificationService? notificationService,
    Dio? imageDio,
  }) async {
    if (message.data['type'] == 'content_notice') {
      // Android already posts pilot messages in the background. The durable bell
      // catches up independently; foreground and data-only messages stay local.
      if (isBackground &&
          message.notification != null &&
          message.data['kind'] == 'channel_added' &&
          message.data['trayRenderer'] == 'android') {
        return;
      }
      await _handleContentNotice(
        message, isBackground: isBackground, notificationService: notificationService,
        imageDio: imageDio,
      );
      return;
    }
    // Android displays notification payloads in the background. Avoid posting a
    // second local card. Foreground messages still use the rich local layout.
    if (isBackground &&
        message.notification != null &&
        message.data['trayRenderer'] == 'android') {
      return;
    }
    final route = extractRouteFromMessage(message);
    if (route == null) return;

    if (!isBackground && notificationService == null) {
      unawaited(VideoService().refreshVideos());
      unawaited(NotificationsFeedService.instance.refresh());
    }

    final title =
        message.notification?.title ??
        message.data['channelName']?.toString() ??
        'New Video';
    final body =
        message.notification?.body ??
        message.data['title']?.toString() ??
        '';
    final videoId = message.data['videoId']?.toString() ?? route;
    final duration = message.data['duration']?.toString().trim();
    final notifId = notificationIdForVideo(videoId);

    final imageUrl =
        message.notification?.android?.imageUrl ??
        message.data['thumbnail']?.toString();
    final avatarUrl = message.data['channelThumbnail']?.toString();
    final client = imageDio ?? Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 3),
      receiveTimeout: const Duration(seconds: 3),
    ));
    late final List<Uint8List?> images;
    try {
      images = await Future.wait([
        _loadNotificationImage(client, imageUrl),
        _loadNotificationImage(client, avatarUrl, circle: true),
      ]);
    } finally {
      if (imageDio == null) client.close(force: true);
    }

    String? ownerId;
    try {
      if (isBackground) {
        final prefs = await SharedPreferences.getInstance();
        await prefs.reload();
        ownerId = (await AuthTokenStore.instance.readUser())?.id;
      } else {
        ownerId = (_authService ?? AuthService.shared)?.currentUser?.id;
      }
    } catch (e) {
      debugPrint('Could not resolve notification account: $e');
    }

    final richPayload = jsonEncode({
      'route': route,
      'videoId': videoId,
      if (ownerId != null && ownerId.isNotEmpty) 'notificationOwner': ownerId,
      'title': body,
      'channelName': title,
      if (message.data['channelId'] != null) 'channelId': message.data['channelId'],
      if (message.data['channelThumbnail'] != null)
        'channelThumbnail': message.data['channelThumbnail'],
      if (imageUrl != null && imageUrl.trim().isNotEmpty) 'thumbnail': imageUrl.trim(),
      if (duration != null && duration.isNotEmpty) 'duration': duration,
      if (message.data['mediaKind'] != null) 'mediaKind': message.data['mediaKind'],
      if (message.data['publishedAt'] != null) 'publishedAt': message.data['publishedAt'],
    });

    await (notificationService ?? NotificationService()).showNewVideoNotification(
      id: notifId,
      title: title,
      body: body,
      payload: richPayload,
      subText: (duration != null && duration.isNotEmpty) ? duration : null,
      thumbnailBytes: images[0],
      avatarBytes: images[1],
    );
  }

  Future<Uint8List?> _loadNotificationImage(
    Dio client, String? url, {bool circle = false, bool compact = false}
  ) async {
    final uri = Uri.tryParse(url?.trim() ?? '');
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return null;
    final cancel = CancelToken();
    try {
      final response = await client.get<List<int>>(
        uri.toString(),
        cancelToken: cancel,
        options: Options(responseType: ResponseType.bytes, followRedirects: !compact),
      ).timeout(compact ? const Duration(milliseconds: 550) : const Duration(seconds: 3));
      final bytes = response.data;
      if (bytes == null || bytes.isEmpty || (compact && bytes.length > 256 * 1024)) return null;
      final data = Uint8List.fromList(bytes);
      return circle ? await _circleAvatar(data) : data;
    } catch (_) {
      cancel.cancel();
      return null;
    }
  }

  Future<Uint8List?> _circleAvatar(Uint8List bytes) async {
    const size = 96.0;
    const target = ui.Rect.fromLTWH(0, 0, size, size);
    final codec = await ui.instantiateImageCodec(bytes, targetWidth: size.toInt());
    try {
      final frame = await codec.getNextFrame();
      final image = frame.image;
      try {
        final w = image.width.toDouble();
        final h = image.height.toDouble();
        final side = math.min(w, h);
        final source = ui.Rect.fromLTWH((w - side) / 2, (h - side) / 2, side, side);
        final recorder = ui.PictureRecorder();
        final canvas = ui.Canvas(recorder)..clipPath(ui.Path()..addOval(target));
        canvas.drawImageRect(image, source, target, ui.Paint()..filterQuality = ui.FilterQuality.medium);
        final picture = recorder.endRecording();
        try {
          final cropped = await picture.toImage(size.toInt(), size.toInt());
          try {
            final encoded = await cropped.toByteData(format: ui.ImageByteFormat.png);
            if (encoded == null) return null;
            return encoded.buffer.asUint8List(encoded.offsetInBytes, encoded.lengthInBytes);
          } finally {
            cropped.dispose();
          }
        } finally {
          picture.dispose();
        }
      } finally {
        image.dispose();
      }
    } finally {
      codec.dispose();
    }
  }

  Future<void> syncTokenIfSignedIn({
    Dio? dio,
    String? tokenOverride,
    bool? isAuthenticatedOverride,
  }) async {
    final token = tokenOverride ?? _registeredToken;
    if (token == null || token.isEmpty) return;
    final isAuth =
        isAuthenticatedOverride ??
        ((_authService ?? AuthService.shared)?.isAuthenticated ?? false);
    if (!isAuth) return;
    if (_syncedForToken == token) return;

    try {
      final client = dio ?? ApiClient().dio;
      await client.post(
        '/notifications/device-token',
        data: {
          'token': token,
          'platform': 'android',
          'instanceId': AppConfig.instanceId,
          'supportsNativeVideoTray': true,
        },
      );
      _syncedForToken = token;
    } catch (e) {
      debugPrint('UserPushService token register warning: $e');
    }
  }

  Future<void> unregisterOnSignOut({
    Dio? dio,
    String? tokenOverride,
  }) async {
    final token = tokenOverride ?? _registeredToken;
    _syncedForToken = null;
    if (token == null || token.isEmpty) return;

    try {
      final client = dio ?? ApiClient().dio;
      await client.delete(
        '/notifications/device-token',
        data: {'token': token},
      );
    } catch (e) {
      debugPrint('UserPushService token unregister warning: $e');
    }
  }
}
