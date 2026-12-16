import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import '../config/app_config.dart';
import 'lockscreen_word_feed_service.dart';

@pragma('vm:entry-point')
Future<void> notificationTapBackground(NotificationResponse response) async {
  WidgetsFlutterBinding.ensureInitialized();
  if (response.actionId == LockScreenWordFeedService.actionNextWord) {
    await LockScreenWordFeedService.instance.rotateNextWord();
  } else if (response.actionId == LockScreenWordFeedService.actionBookmark) {
    await LockScreenWordFeedService.instance.toggleBookmarkCurrentWord();
  }
}

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final FlutterLocalNotificationsPlugin _notificationsPlugin = FlutterLocalNotificationsPlugin();
  FlutterLocalNotificationsPlugin get plugin => _notificationsPlugin;

  static void Function(String payload)? onNotificationPayload;

  Future<void> initialize({
    FlutterLocalNotificationsPlugin? pluginOverride,
  }) async {
    const AndroidInitializationSettings initializationSettingsAndroid =
        AndroidInitializationSettings('@mipmap/ic_launcher');

    const InitializationSettings initializationSettings = InitializationSettings(
      android: initializationSettingsAndroid,
    );

    final plugin = pluginOverride ?? _notificationsPlugin;
    await plugin.initialize(
      initializationSettings,
      onDidReceiveNotificationResponse: (NotificationResponse response) async {
        if (response.actionId == LockScreenWordFeedService.actionNextWord) {
          await LockScreenWordFeedService.instance.rotateNextWord();
          return;
        }
        if (response.actionId == LockScreenWordFeedService.actionBookmark) {
          await LockScreenWordFeedService.instance.toggleBookmarkCurrentWord();
          return;
        }
        final payload = response.payload;
        if (payload != null && payload.isNotEmpty) {
          onNotificationPayload?.call(payload);
        }
      },
      onDidReceiveBackgroundNotificationResponse: notificationTapBackground,
    );

    // Request notification permission for Android 13+ (API 33+) to allow lockscreen media controls
    final androidImplementation = plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (androidImplementation != null) {
      await androidImplementation.requestNotificationsPermission();
      await androidImplementation.createNotificationChannel(
        AndroidNotificationChannel(
          '${AppConfig.instanceId}_new_videos_channel',
          '${AppConfig.appName} New Videos',
          description: 'Notifications when subscribed channels upload new videos',
          importance: Importance.high,
        ),
      );
    }
  }

  Future<void> showNotification({
    required int id,
    required String title,
    required String body,
    String? payload,
  }) async {
    final AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      '${AppConfig.instanceId}_main_channel',
      '${AppConfig.appName} Updates',
      channelDescription: 'Notifications for new ${AppConfig.appName} videos and updates',
      importance: Importance.max,
      priority: Priority.high,
      showWhen: true,
    );

    final NotificationDetails platformDetails = NotificationDetails(android: androidDetails);
    await _notificationsPlugin.show(id, title, body, platformDetails, payload: payload);
  }

  Future<void> showNewVideoNotification({
    required int id,
    required String title,
    required String body,
    String? payload,
    FlutterLocalNotificationsPlugin? pluginOverride,
  }) async {
    final AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      '${AppConfig.instanceId}_new_videos_channel',
      '${AppConfig.appName} New Videos',
      channelDescription: 'Notifications when subscribed channels upload new videos',
      importance: Importance.high,
      priority: Priority.high,
      showWhen: true,
    );

    final NotificationDetails platformDetails = NotificationDetails(android: androidDetails);
    await (pluginOverride ?? _notificationsPlugin)
        .show(id, title, body, platformDetails, payload: payload);
  }
}
