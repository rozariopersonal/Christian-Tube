import 'dart:typed_data';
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

    // Request notification permission for Android 13+ (API 33+) and ensure channels exist
    await ensureAndroidNotificationSetup(pluginOverride: plugin);
  }

  /// Ensures Android notification permission and the new-videos channel exist.
  /// Safe to call after MainActivity is attached (e.g. on app upgrade or resume).
  Future<void> ensureAndroidNotificationSetup({
    FlutterLocalNotificationsPlugin? pluginOverride,
  }) async {
    final plugin = pluginOverride ?? _notificationsPlugin;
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
    Uint8List? thumbnailBytes,
    FlutterLocalNotificationsPlugin? pluginOverride,
  }) async {
    final styleInformation =
        (thumbnailBytes != null && thumbnailBytes.isNotEmpty)
            ? BigPictureStyleInformation(
                ByteArrayAndroidBitmap(thumbnailBytes),
                contentTitle: title,
                summaryText: body,
                hideExpandedLargeIcon: true,
              )
            : null;

    final AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      '${AppConfig.instanceId}_new_videos_channel',
      '${AppConfig.appName} New Videos',
      channelDescription: 'Notifications when subscribed channels upload new videos',
      importance: Importance.high,
      priority: Priority.high,
      showWhen: true,
      styleInformation: styleInformation,
    );

    final NotificationDetails platformDetails = NotificationDetails(android: androidDetails);
    await (pluginOverride ?? _notificationsPlugin)
        .show(id, title, body, platformDetails, payload: payload);
  }
}
