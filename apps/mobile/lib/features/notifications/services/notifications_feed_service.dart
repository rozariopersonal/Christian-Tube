import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../../../core/api/api_client.dart';
import '../../auth/auth_service.dart';

class UserNotificationItem {
  final String videoId;
  final String title;
  final String? thumbnail;
  final String? duration;
  final DateTime publishedAt;
  final String type;
  final String mediaKind;
  final String? channelId;
  final String channelName;
  final String? channelThumbnail;
  final String route;
  final bool isRead;

  const UserNotificationItem({
    required this.videoId,
    required this.title,
    this.thumbnail,
    this.duration,
    required this.publishedAt,
    required this.type,
    required this.mediaKind,
    this.channelId,
    required this.channelName,
    this.channelThumbnail,
    required this.route,
    required this.isRead,
  });

  UserNotificationItem copyWith({bool? isRead}) {
    return UserNotificationItem(
      videoId: videoId,
      title: title,
      thumbnail: thumbnail,
      duration: duration,
      publishedAt: publishedAt,
      type: type,
      mediaKind: mediaKind,
      channelId: channelId,
      channelName: channelName,
      channelThumbnail: channelThumbnail,
      route: route,
      isRead: isRead ?? this.isRead,
    );
  }

  factory UserNotificationItem.fromJson(Map<String, dynamic> json) {
    final videoId = json['videoId']?.toString() ?? '';
    final type = json['type']?.toString() ?? 'VIDEO';
    final mediaKind = json['mediaKind']?.toString() ?? 'VIDEO';
    final isShort = type == 'SHORT' || mediaKind == 'SHORT';
    final rawRoute = json['route']?.toString().trim();
    return UserNotificationItem(
      videoId: videoId,
      title: json['title']?.toString() ?? 'New Video',
      thumbnail: json['thumbnail']?.toString(),
      duration: json['duration']?.toString(),
      publishedAt:
          DateTime.tryParse(json['publishedAt']?.toString() ?? '') ??
          DateTime.now(),
      type: type,
      mediaKind: mediaKind,
      channelId: json['channelId']?.toString(),
      channelName: json['channelName']?.toString() ?? 'Channel',
      channelThumbnail: json['channelThumbnail']?.toString(),
      route: (rawRoute != null && rawRoute.isNotEmpty)
          ? rawRoute
          : (isShort ? '/shorts?id=$videoId' : '/watch/$videoId'),
      isRead: json['isRead'] == true,
    );
  }
}

class NotificationsFeedService extends ChangeNotifier {
  static final NotificationsFeedService instance =
      NotificationsFeedService._internal();
  factory NotificationsFeedService() => instance;

  NotificationsFeedService._internal({
    Dio? dio,
    AuthService? authService,
  })  : _dioOverride = dio,
        _authOverride = authService;

  @visibleForTesting
  NotificationsFeedService.forTesting({
    Dio? dio,
    AuthService? authService,
  })  : _dioOverride = dio,
        _authOverride = authService;

  final Dio? _dioOverride;
  final AuthService? _authOverride;

  List<UserNotificationItem> _items = [];
  int _unreadCount = 0;
  bool _isLoading = false;
  String? _error;

  List<UserNotificationItem> get items => List.unmodifiable(_items);
  int get unreadCount => _unreadCount;
  bool get isLoading => _isLoading;
  String? get error => _error;

  Dio get _dio => _dioOverride ?? ApiClient().dio;
  bool get _isAuthenticated =>
      (_authOverride ?? AuthService.shared)?.isAuthenticated ?? false;

  Future<void> refresh({int limit = 40}) async {
    if (!_isAuthenticated) {
      if (_items.isNotEmpty || _unreadCount != 0) {
        _items = [];
        _unreadCount = 0;
        notifyListeners();
      }
      return;
    }

    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      final res = await _dio.get(
        '/api/notifications',
        queryParameters: {'limit': limit},
      );
      if (res.statusCode == 200 && res.data is Map) {
        final data = Map<String, dynamic>.from(res.data as Map);
        final rawItems = (data['items'] as List?) ?? const [];
        _items = rawItems
            .whereType<Map>()
            .map(
              (m) => UserNotificationItem.fromJson(
                Map<String, dynamic>.from(m),
              ),
            )
            .where((item) => item.videoId.isNotEmpty)
            .toList();
        _unreadCount = (data['unreadCount'] as num?)?.toInt() ??
            _items.where((i) => !i.isRead).length;
      }
    } catch (e) {
      _error = e.toString();
      debugPrint('NotificationsFeedService refresh warning: $e');
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> markRead({String? videoId, bool markAll = false}) async {
    if (!_isAuthenticated) return;

    if (videoId != null && videoId.isNotEmpty) {
      var changed = false;
      _items = _items.map((item) {
        if (item.videoId == videoId && !item.isRead) {
          changed = true;
          return item.copyWith(isRead: true);
        }
        return item;
      }).toList();
      if (changed) {
        _unreadCount = _items.where((i) => !i.isRead).length;
        notifyListeners();
      }
    } else if (markAll) {
      if (_items.any((i) => !i.isRead) || _unreadCount > 0) {
        _items = _items.map((i) => i.copyWith(isRead: true)).toList();
        _unreadCount = 0;
        notifyListeners();
      }
    }

    try {
      await _dio.post(
        '/api/notifications/read',
        data: {
          if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
          if (markAll) 'markAll': true,
        },
      );
    } catch (e) {
      debugPrint('NotificationsFeedService markRead warning: $e');
    }
  }
}
