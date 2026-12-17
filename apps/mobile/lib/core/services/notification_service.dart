import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../features/auth/auth_service.dart';
import '../../features/auth/services/auth_token_store.dart';
import '../../features/notifications/services/notifications_feed_service.dart';
import '../../features/playlists/services/watch_later_service.dart';
import '../config/app_config.dart';
import '../models/video.dart';
import 'lockscreen_word_feed_service.dart';
import 'notification_watch_later_store.dart';

@pragma('vm:entry-point')
Future<void> notificationTapBackground(NotificationResponse response) async {
  WidgetsFlutterBinding.ensureInitialized();
  if (response.actionId == LockScreenWordFeedService.actionNextWord) {
    await LockScreenWordFeedService.instance.rotateNextWord();
  } else if (response.actionId == LockScreenWordFeedService.actionBookmark) {
    await LockScreenWordFeedService.instance.toggleBookmarkCurrentWord();
  } else if (response.actionId == NotificationService.actionWatchLater) {
    await NotificationService.handleWatchLaterAction(response.payload, notificationId: response.id);
  }
}

class NotificationService {
  static const String actionPlayNow = 'play_now_video';
  static const String actionWatchLater = 'watch_later_video';
  static const String actionIgnore = 'ignore_video';

  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final _watchLaterStore = NotificationWatchLaterStore();
  Future<void>? _watchLaterReplay;

  final FlutterLocalNotificationsPlugin _notificationsPlugin = FlutterLocalNotificationsPlugin();
  FlutterLocalNotificationsPlugin get plugin => _notificationsPlugin;

  static void Function(String payload)? onNotificationPayload;

  static Map<String, dynamic> parsePayload(String? raw) {
    final trimmed = raw?.trim() ?? '';
    if (trimmed.isEmpty) return const {};
    if (trimmed.startsWith('{')) {
      try {
        final decoded = jsonDecode(trimmed);
        if (decoded is Map) {
          return Map<String, dynamic>.from(decoded);
        }
      } catch (_) {}
    }
    return {'route': trimmed};
  }

  static Future<void> handleWatchLaterAction(String? rawPayload, {int? notificationId}) async {
    final data = parsePayload(rawPayload);
    final owner = data['notificationOwner']?.toString().trim() ?? '';
    final videoId = data['videoId']?.toString().trim() ?? '';
    if (owner.isEmpty || videoId.isEmpty) return;
    try {
      await AppConfig.initialize();
      final prefs = await SharedPreferences.getInstance();
      await prefs.reload();
      if ((await AuthTokenStore.instance.readUser())?.id != owner) return;
      final service = NotificationService();
      await service._watchLaterStore.enqueue(
        instanceId: AppConfig.instanceId,
        accountId: owner,
        video: Video.fromJson({...data, 'id': videoId}),
        notificationId: notificationId,
      );
      // A headless notification engine has no authenticated app instance.
      // On app startup/resume the same queue is replayed for its owner.
      await service.replayPendingWatchLater();
    } catch (e) {
      debugPrint('Notification Watch Later action warning: $e');
    }
  }

  Future<void> replayPendingWatchLater() {
    final accountId = AuthService.shared?.currentUser?.id;
    if (accountId == null || accountId.isEmpty) return Future.value();
    return _watchLaterReplay ??= _replayWatchLater(accountId).whenComplete(() {
      _watchLaterReplay = null;
    });
  }

  Future<void> _replayWatchLater(String accountId) async {
    try {
      await _watchLaterStore.replay(
        instanceId: AppConfig.instanceId,
        accountId: accountId,
        isCurrentAccount: () => AuthService.shared?.currentUser?.id == accountId,
        save: (video) => WatchLaterService.instance.saveFromNotification(video, userId: accountId),
        markRead: (id) => NotificationsFeedService.instance.markRead(videoId: id),
        dismiss: _notificationsPlugin.cancel,
      );
    } catch (e) {
      debugPrint('Notification Watch Later replay warning: $e');
    }
  }

  Future<void> initialize({
    FlutterLocalNotificationsPlugin? pluginOverride,
    bool requestPermission = true,
  }) async {
    final initializationSettingsAndroid =
        AndroidInitializationSettings(AppConfig.androidNotificationIcon);

    final initializationSettings = InitializationSettings(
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
        if (response.actionId == actionIgnore) {
          return;
        }
        if (response.actionId == actionWatchLater) {
          await handleWatchLaterAction(response.payload, notificationId: response.id);
          return;
        }
        final payload = response.payload;
        if (payload != null && payload.isNotEmpty) {
          onNotificationPayload?.call(payload);
        }
      },
      onDidReceiveBackgroundNotificationResponse: notificationTapBackground,
    );

    await ensureAndroidNotificationSetup(
      pluginOverride: plugin,
      requestPermission: requestPermission,
    );
  }

  /// Creates the new-videos channel and optionally requests permission.
  /// Permission requires an attached Android activity; background delivery
  /// must use the permission already granted by the user.
  Future<void> ensureAndroidNotificationSetup({
    FlutterLocalNotificationsPlugin? pluginOverride,
    bool requestPermission = true,
  }) async {
    final plugin = pluginOverride ?? _notificationsPlugin;
    final androidImplementation = plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (androidImplementation != null) {
      if (requestPermission) {
        await androidImplementation.requestNotificationsPermission();
      }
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
    Uint8List? avatarBytes,
  }) async {
    final AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      '${AppConfig.instanceId}_main_channel',
      '${AppConfig.appName} Updates',
      channelDescription: 'Notifications for new ${AppConfig.appName} videos and updates',
      importance: Importance.max,
      priority: Priority.high,
      largeIcon: avatarBytes == null ? null : ByteArrayAndroidBitmap(avatarBytes),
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
    String? subText,
    Uint8List? thumbnailBytes,
    Uint8List? avatarBytes,
    FlutterLocalNotificationsPlugin? pluginOverride,
  }) async {
    final styleInformation =
        (thumbnailBytes != null && thumbnailBytes.isNotEmpty)
            ? BigPictureStyleInformation(
                ByteArrayAndroidBitmap(thumbnailBytes),
                contentTitle: title,
                summaryText: body,
                hideExpandedLargeIcon: avatarBytes == null || avatarBytes.isEmpty,
              )
            : null;

    final AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      '${AppConfig.instanceId}_new_videos_channel',
      '${AppConfig.appName} New Videos',
      channelDescription: 'Notifications when subscribed channels upload new videos',
      importance: Importance.high,
      priority: Priority.high,
      showWhen: true,
      subText: (subText != null && subText.trim().isNotEmpty) ? subText.trim() : null,
      styleInformation: styleInformation,
      largeIcon: avatarBytes == null || avatarBytes.isEmpty
          ? null
          : ByteArrayAndroidBitmap(avatarBytes),
      actions: <AndroidNotificationAction>[
        const AndroidNotificationAction(
          actionPlayNow,
          'Play now',
          showsUserInterface: true,
          cancelNotification: true,
        ),
        if (parsePayload(payload)['notificationOwner']?.toString().isNotEmpty ?? false)
          const AndroidNotificationAction(
            actionWatchLater,
            'Watch Later',
            showsUserInterface: false,
            cancelNotification: false,
          ),
        const AndroidNotificationAction(
          actionIgnore,
          'Ignore',
          showsUserInterface: false,
          cancelNotification: true,
        ),
      ],
    );

    final NotificationDetails platformDetails = NotificationDetails(android: androidDetails);
    await (pluginOverride ?? _notificationsPlugin)
        .show(id, title, body, platformDetails, payload: payload);
  }
}
