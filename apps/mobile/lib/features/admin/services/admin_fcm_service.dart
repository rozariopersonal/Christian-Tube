import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart'
    show
        TargetPlatform,
        debugPrint,
        defaultTargetPlatform,
        kIsWeb,
        visibleForTesting;
import 'package:flutter/widgets.dart';
import '../../../../core/config/app_config.dart';
import '../../../../core/services/notification_service.dart';
import 'admin_audio_background_coordinator.dart';
import 'admin_audio_processor_api.dart';
import 'admin_pending_requests_service.dart';

@pragma('vm:entry-point')
Future<void> adminFcmBackgroundHandler(RemoteMessage message) async {
  try {
    WidgetsFlutterBinding.ensureInitialized();
    await AppConfig.initialize();
    if (message.data['type'] == 'new_video_audio') {
      await AdminAudioBackgroundCoordinator.instance.enqueueImmediateRun();
    }
  } catch (e) {
    debugPrint('Admin FCM background handler warning: $e');
  }
}

class AdminRequestNotificationPayload {
  final int id;
  final String title;
  final String body;
  final String route;

  const AdminRequestNotificationPayload({
    required this.id,
    required this.title,
    required this.body,
    required this.route,
  });
}

class AdminFcmService {
  static final AdminFcmService instance = AdminFcmService._();
  AdminFcmService._();

  String? _registeredToken;
  bool _initialized = false;
  bool _listenersAttached = false;
  void Function(String route)? _onNavigate;

  String? get registeredToken => _registeredToken;

  @visibleForTesting
  void setOnNavigateForTest(void Function(String route)? fn) {
    _onNavigate = fn;
  }

  bool get _isAndroid =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  @visibleForTesting
  static AdminRequestNotificationPayload? parseRequestNotification({
    required Map<String, dynamic> data,
    String? notificationTitle,
    String? notificationBody,
  }) {
    final type = data['type']?.toString();
    if (type != 'channel_request' && type != 'video_request') {
      return null;
    }

    final isChannel = type == 'channel_request';
    final requestId = data['requestId']?.toString().trim();
    final title = (notificationTitle != null && notificationTitle.trim().isNotEmpty)
        ? notificationTitle.trim()
        : (isChannel ? 'New Channel Request' : 'New Video Request');

    final itemTitle = data['title']?.toString().trim() ?? '';
    final submittedBy = data['submittedBy']?.toString().trim() ?? 'Anonymous';
    final fallbackBody = itemTitle.isNotEmpty
        ? '"$itemTitle" requested by $submittedBy'
        : 'A new ${isChannel ? 'channel' : 'video'} request is pending review';
    final body = (notificationBody != null && notificationBody.trim().isNotEmpty)
        ? notificationBody.trim()
        : fallbackBody;

    final rawRoute = data['route']?.toString().trim() ?? '';
    final route = rawRoute.startsWith('/')
        ? rawRoute
        : '/channels?tab=requests&kind=${isChannel ? 'channel' : 'video'}';

    final rawHash = (requestId != null && requestId.isNotEmpty)
        ? requestId.hashCode
        : DateTime.now().millisecondsSinceEpoch;
    // Keep ID positive and away from fixed service IDs (e.g. 1001).
    final id = 20000 + (rawHash & 0x3fffffff);

    return AdminRequestNotificationPayload(
      id: id,
      title: title,
      body: body,
      route: route,
    );
  }

  Future<void> initializeForAdmin({
    void Function(String route)? onNavigate,
  }) async {
    if (onNavigate != null) {
      _onNavigate = onNavigate;
    }
    if (!_isAndroid || _initialized) return;
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      // Background FCM handling is unified in UserPushService (appFcmBackgroundHandler).

      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission();
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        _registeredToken = token;
        await AdminAudioProcessorApi().registerDeviceToken(token);
      }

      if (!_listenersAttached) {
        _listenersAttached = true;

        messaging.onTokenRefresh.listen((newToken) async {
          _registeredToken = newToken;
          try {
            await AdminAudioProcessorApi().registerDeviceToken(newToken);
          } catch (_) {}
        });

        FirebaseMessaging.onMessage.listen((message) {
          handleForegroundMessage(message);
        });

        FirebaseMessaging.onMessageOpenedApp.listen(handleNotificationTap);
      }

      final initialMessage = await messaging.getInitialMessage();
      if (initialMessage != null) {
        handleNotificationTap(initialMessage);
      }

      _initialized = true;
    } catch (e) {
      // Non-fatal: e.g. CentumAcademy or builds without google-services.json
      debugPrint('AdminFcmService init skipped: $e');
    }
  }

  @visibleForTesting
  Future<void> handleForegroundMessage(
    RemoteMessage message, {
    Future<void> Function({
      required int id,
      required String title,
      required String body,
      String? payload,
    })? showLocalNotification,
    Future<void> Function()? enqueueAudio,
    Future<void> Function()? refreshPending,
  }) async {
    final type = message.data['type'];
    if (type == 'new_video_audio') {
      await (enqueueAudio ??
          AdminAudioBackgroundCoordinator.instance.enqueueImmediateRun)();
      return;
    }
    final parsed = parseRequestNotification(
      data: message.data,
      notificationTitle: message.notification?.title,
      notificationBody: message.notification?.body,
    );
    if (parsed != null) {
      final show = showLocalNotification ?? NotificationService().showNotification;
      await show(
        id: parsed.id,
        title: parsed.title,
        body: parsed.body,
        payload: parsed.route,
      );
      await (refreshPending ?? AdminPendingRequestsService.instance.refresh)();
    }
  }

  @visibleForTesting
  void handleNotificationTap(RemoteMessage message) {
    final parsed = parseRequestNotification(
      data: message.data,
      notificationTitle: message.notification?.title,
      notificationBody: message.notification?.body,
    );
    if (parsed != null) {
      _onNavigate?.call(parsed.route);
    }
  }

  void resetOnSignOut() {
    _initialized = false;
    _registeredToken = null;
  }
}
