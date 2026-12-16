import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../../core/api/api_client.dart';
import '../../../core/config/app_config.dart';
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

  static const _seenHistoryLimit = 240;

  List<UserNotificationItem> _items = [];
  final Set<String> _seenIds = {};
  String? _loadedScope;
  Future<void> _operations = Future.value();
  bool _isLoading = false;
  String? _error;

  List<UserNotificationItem> get items =>
      _loadedScope == _activeScope ? List.unmodifiable(_items) : const [];
  int get unreadCount => items.where((item) => !item.isRead).length;
  int get unseenCount => items
      .where((item) => !item.isRead && !_seenIds.contains(item.videoId))
      .length;
  bool get isLoading => _isLoading;
  String? get error => _error;

  Dio get _dio => _dioOverride ?? ApiClient().dio;

  String? get _activeScope {
    final userId = (_authOverride ?? AuthService.shared)?.currentUser?.id;
    if (userId == null || userId.isEmpty) return null;
    return '${AppConfig.instanceId}:${Uri.encodeComponent(userId)}';
  }

  String _seenKey(String scope) => 'notifications_seen_v1:$scope';

  // Serialize fetches and writes so a response taken before a read mutation
  // cannot arrive later and turn the row (and its badge) unread again.
  Future<T> _enqueue<T>(Future<T> Function() operation) {
    final next = _operations.then((_) => operation());
    _operations = next.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return next;
  }

  Future<void> _loadScope(String? scope) async {
    if (scope == _loadedScope) return;
    _loadedScope = scope;
    _items = [];
    _seenIds.clear();
    _error = null;
    if (scope == null) return;

    try {
      final prefs = await SharedPreferences.getInstance();
      _seenIds.addAll(prefs.getStringList(_seenKey(scope)) ?? const []);
    } catch (e) {
      debugPrint('NotificationsFeedService seen cache warning: $e');
    }
  }

  Future<void> _markLoadedItemsSeen(String scope) async {
    var changed = false;
    for (final item in _items.reversed) {
      if (_seenIds.remove(item.videoId)) {
        _seenIds.add(item.videoId);
      } else {
        _seenIds.add(item.videoId);
        changed = true;
      }
    }
    if (!changed) return;
    while (_seenIds.length > _seenHistoryLimit) {
      _seenIds.remove(_seenIds.first);
    }
    notifyListeners();

    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(_seenKey(scope), _seenIds.toList());
    } catch (e) {
      debugPrint('NotificationsFeedService seen cache warning: $e');
    }
  }

  Future<void> refresh({
    int limit = 40,
    bool Function()? markSeenIf,
  }) {
    final scope = _activeScope;
    return _enqueue(() async {
      if (scope != _activeScope) return;
      await _loadScope(scope);
      if (scope != _activeScope) return;
      if (scope == null) {
        notifyListeners();
        return;
      }

      _isLoading = true;
      _error = null;
      notifyListeners();

      try {
        if (markSeenIf?.call() == true) {
          await _markLoadedItemsSeen(scope);
        }
        if (scope != _activeScope) return;
        final res = await _dio.get(
          '/api/notifications',
          queryParameters: {'limit': limit},
        );
        if (scope != _activeScope) return;
        if (res.statusCode == 200 && res.data is Map) {
          final data = Map<String, dynamic>.from(res.data as Map);
          final rawItems = (data['items'] as List?) ?? const [];
          _items = rawItems
              .whereType<Map>()
              .map((item) => UserNotificationItem.fromJson(
                    Map<String, dynamic>.from(item),
                  ))
              .where((item) => item.videoId.isNotEmpty)
              .toList();
          if (markSeenIf?.call() == true) {
            await _markLoadedItemsSeen(scope);
          }
        }
      } catch (e) {
        if (scope == _activeScope) _error = e.toString();
        debugPrint('NotificationsFeedService refresh warning: $e');
      } finally {
        _isLoading = false;
        notifyListeners();
      }
    });
  }

  Future<bool> markRead({String? videoId, bool markAll = false}) {
    final scope = _activeScope;
    final id = videoId?.trim();
    if (scope == null || (!markAll && (id == null || id.isEmpty))) {
      return Future.value(false);
    }

    return _enqueue(() async {
      if (scope != _activeScope) return false;
      try {
        final res = await _dio.post(
          '/api/notifications/read',
          data: markAll ? {'markAll': true} : {'videoId': id},
        );
        if (scope != _activeScope) return false;
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300 ||
            res.data is! Map || res.data['status'] != 'ok') {
          return false;
        }
        if (scope == _loadedScope) {
          _items = _items
              .map((item) => markAll || item.videoId == id
                  ? item.copyWith(isRead: true)
                  : item)
              .toList();
          notifyListeners();
        }
        return true;
      } catch (e) {
        debugPrint('NotificationsFeedService markRead warning: $e');
        return false;
      }
    });
  }
}
