import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show TargetPlatform, debugPrint, defaultTargetPlatform, kIsWeb;
import 'package:flutter/widgets.dart';
import '../../features/admin/services/admin_audio_background_coordinator.dart';
import '../../features/auth/auth_service.dart';
import '../api/api_client.dart';
import '../config/app_config.dart';
import 'notification_service.dart';

@pragma('vm:entry-point')
Future<void> appFcmBackgroundHandler(RemoteMessage message) async {
  try {
    WidgetsFlutterBinding.ensureInitialized();
    await AppConfig.initialize();
    if (message.data['type'] == 'new_video_audio') {
      await AdminAudioBackgroundCoordinator.instance.enqueueImmediateRun();
    }
  } catch (e) {
    debugPrint('FCM background handler warning: $e');
  }
}

class UserPushService {
  static final UserPushService instance = UserPushService._();
  UserPushService._();

  String? _registeredToken;
  String? _syncedForToken;
  bool _initialized = false;
  bool _authListenerAttached = false;
  void Function(String route)? _onNavigate;

  bool get _isAndroid =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  String? get registeredToken => _registeredToken;

  static String? extractRouteFromMessage(RemoteMessage message) {
    final data = message.data;
    if (data['type'] != 'new_video') return null;
    final rawRoute = data['route']?.toString().trim();
    if (rawRoute != null && rawRoute.isNotEmpty) return rawRoute;
    final videoId = data['videoId']?.toString().trim();
    if (videoId != null && videoId.isNotEmpty) {
      return data['mediaKind'] == 'SHORT' ? '/shorts' : '/watch/$videoId';
    }
    return null;
  }

  Future<void> initialize({required void Function(String route) onNavigate}) async {
    _onNavigate = onNavigate;
    if (!_isAndroid || _initialized) return;

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      FirebaseMessaging.onBackgroundMessage(appFcmBackgroundHandler);

      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission();

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        _registeredToken = token;
        await syncTokenIfSignedIn();
      }

      messaging.onTokenRefresh.listen((newToken) async {
        _registeredToken = newToken;
        _syncedForToken = null;
        await syncTokenIfSignedIn();
      });

      if (!_authListenerAttached) {
        _authListenerAttached = true;
        AuthService().addListener(() {
          if (AuthService().isAuthenticated) {
            syncTokenIfSignedIn();
          }
        });
      }

      FirebaseMessaging.onMessage.listen((message) {
        handleForegroundMessage(message);
      });

      FirebaseMessaging.onMessageOpenedApp.listen((message) {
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
  }) async {
    final route = extractRouteFromMessage(message);
    if (route == null) return;

    final title =
        message.notification?.title ??
        message.data['channelName']?.toString() ??
        'New Video';
    final body =
        message.notification?.body ??
        message.data['title']?.toString() ??
        '';
    final videoId = message.data['videoId']?.toString() ?? route;
    final notifId = videoId.hashCode & 0x7fffffff;

    await (notificationService ?? NotificationService()).showNewVideoNotification(
      id: notifId,
      title: title,
      body: body,
      payload: route,
    );
  }

  Future<void> syncTokenIfSignedIn({Dio? dio}) async {
    final token = _registeredToken;
    if (token == null || token.isEmpty) return;
    if (!AuthService().isAuthenticated) return;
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

  Future<void> unregisterOnSignOut({Dio? dio}) async {
    final token = _registeredToken;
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
