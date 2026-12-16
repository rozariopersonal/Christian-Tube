import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugPrint, defaultTargetPlatform, kIsWeb, visibleForTesting;
import 'package:flutter/widgets.dart';
import '../../features/auth/auth_service.dart';
import '../../features/feed/video_service.dart';
import '../../features/notifications/services/notifications_feed_service.dart';
import '../api/api_client.dart';
import '../config/app_config.dart';
import 'notification_service.dart';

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
        final route = extractRouteFromMessage(message);
        if (route != null && route.isNotEmpty) {
          _onNavigate?.call(route);
        }
      });

      final initialMessage = await messaging.getInitialMessage();
      if (initialMessage != null) {
        final route = extractRouteFromMessage(initialMessage);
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

  Future<void> handleIncomingPushMessage(
    RemoteMessage message, {
    bool isBackground = false,
    NotificationService? notificationService,
    Dio? imageDio,
  }) async {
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
    Uint8List? thumbnailBytes;
    if (imageUrl != null && imageUrl.trim().isNotEmpty) {
      try {
        final client =
            imageDio ??
            Dio(
              BaseOptions(
                connectTimeout: const Duration(seconds: 3),
                receiveTimeout: const Duration(seconds: 3),
              ),
            );
        final res = await client.get<List<int>>(
          imageUrl.trim(),
          options: Options(responseType: ResponseType.bytes),
        );
        if (res.data != null && res.data!.isNotEmpty) {
          thumbnailBytes = Uint8List.fromList(res.data!);
        }
      } catch (_) {}
    }

    final richPayload = jsonEncode({
      'route': route,
      'videoId': videoId,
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
      thumbnailBytes: thumbnailBytes,
    );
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
