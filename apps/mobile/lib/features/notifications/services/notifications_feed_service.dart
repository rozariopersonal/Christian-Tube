import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleState, WidgetsBinding, WidgetsBindingObserver;
import '../../../core/api/api_client.dart';
import '../../../core/config/app_config.dart';
import '../../../core/services/refresh_window.dart';
import '../../auth/auth_service.dart';
import 'notification_inbox_store.dart';
import 'content_notice.dart';
import 'pending_content_notices.dart';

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
  final ContentNotice? notice;

  factory UserNotificationItem.fromNotice(ContentNotice notice) =>
      UserNotificationItem(
        videoId: notice.inboxId,
        title: notice.title,
        publishedAt: notice.publishedAt,
        type: 'NOTICE',
        mediaKind: 'NOTICE',
        channelId: notice.channelId,
        channelName: notice.channelName ?? '',
        route: '',
        notice: notice,
        isRead: false,
      );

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
    this.notice,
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
      notice: notice,
    );
  }

  Map<String, dynamic> toJson() => {
        'videoId': videoId,
        'title': title,
        'thumbnail': thumbnail,
        'duration': duration,
        'publishedAt': publishedAt.toUtc().toIso8601String(),
        'type': type,
        'mediaKind': mediaKind,
        'channelId': channelId,
        'channelName': channelName,
        'channelThumbnail': channelThumbnail,
        'route': route,
        if (notice != null) 'notice': notice!.toJson(),
      };

  factory UserNotificationItem.fromJson(
    Map<String, dynamic> json, {
    DateTime? fallbackPublishedAt,
  }) {
    final rawNotice = json['notice'];
    if (rawNotice is Map<String, dynamic>) {
      final notice = ContentNotice.parse(rawNotice);
      if (notice != null) return UserNotificationItem.fromNotice(notice);
    }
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
          fallbackPublishedAt ??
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

class NotificationsFeedService extends ChangeNotifier
    with WidgetsBindingObserver {
  static final NotificationsFeedService instance =
      NotificationsFeedService._internal();
  factory NotificationsFeedService() => instance;

  NotificationsFeedService._internal()
      : _resumeWindow = RefreshWindow(maxAge: const Duration(minutes: 5)),
        _dioOverride = null,
        _authOverride = null,
        _store = NotificationInboxStore.local();

  @visibleForTesting
  NotificationsFeedService.forTesting({
    Dio? dio,
    AuthService? authService,
    DateTime Function()? clock,
    required NotificationInboxStore store,
  })  : _resumeWindow = RefreshWindow(maxAge: const Duration(minutes: 5), clock: clock),
        _dioOverride = dio,
        _authOverride = authService,
        _store = store;

  final Dio? _dioOverride;
  final AuthService? _authOverride;
  final NotificationInboxStore _store;

  static const _historyLimit = 2048;
  static const _feedLimit = 60;

  List<UserNotificationItem> _feed = [];
  Set<String> _seen = {};
  Set<String> _read = {};
  String? _scope;
  AuthService? _observedAuth;
  AuthService? _appAuth;
  int _session = 0;
  int _fetch = 0;
  bool _hydrated = false;
  bool _receivedFeed = false;
  bool _isLoading = false;
  String? _error;
  Future<void> Function(String channelId, DateTime removedAt)? onChannelRemoved;
  Future<void> _operations = Future.value();
  bool Function()? _inboxVisible;
  bool _watching = false;
  Timer? _foregroundRefresh;
  final RefreshWindow _resumeWindow;
  Future<void>? _automaticRefresh;

  List<UserNotificationItem> get items => _activeScope == _scope
      ? List.unmodifiable(_feed.map(
          (item) => item.copyWith(isRead: _read.contains(item.videoId))))
      : const [];
  int get unreadCount => items.where((item) => !item.isRead).length;
  int get unseenCount =>
      items.where((item) => !item.isRead && !_seen.contains(item.videoId)).length;
  bool get isLoading => _isLoading;
  String? get error => _error;

  Dio get _dio => _dioOverride ?? ApiClient().dio;
  AuthService? get _auth => _authOverride ?? _appAuth ?? AuthService.shared;

  String? get _activeScope {
    final id = _auth?.currentUser?.id;
    if (id == null || id.isEmpty) return null;
    return '${AppConfig.instanceId}:${Uri.encodeComponent(id)}';
  }

  /// Observe sign-in even when the app starts signed out, and catch up when
  /// push is disabled or a background notification was missed.
  void startWatching({AuthService? authService}) {
    if (_watching) return;
    // A feature can construct another AuthService and replace the legacy
    // shared pointer. The inbox follows the root session for its lifetime.
    _appAuth = authService;
    _watching = true;
    final binding = WidgetsBinding.instance;
    binding.addObserver(this);
    _observeAccount();
    didChangeAppLifecycleState(binding.lifecycleState ?? AppLifecycleState.resumed);
  }

  void stopWatching() {
    if (!_watching) return;
    _watching = false;
    WidgetsBinding.instance.removeObserver(this);
    _foregroundRefresh?.cancel();
    _foregroundRefresh = null;
    _observedAuth?.removeListener(_onAccountChange);
    _observedAuth = null;
    _appAuth = null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_watching) return;
    _foregroundRefresh?.cancel();
    _foregroundRefresh = null;
    if (state != AppLifecycleState.resumed) return;
    _refreshWhileForeground();
    _foregroundRefresh = Timer.periodic(
      const Duration(minutes: 15),
      (_) => _refreshWhileForeground(),
    );
  }

  void _refreshWhileForeground() {
    // A scheduled check must not supersede a pull-to-refresh or an open inbox.
    if (_activeScope == null || _isLoading || _automaticRefresh != null ||
        !_resumeWindow.canRefresh) {
      return;
    }
    final request = refresh();
    _automaticRefresh = request;
    unawaited(request.whenComplete(() {
      if (identical(_automaticRefresh, request)) _automaticRefresh = null;
    }));
  }

  void _observeAccount() {
    final auth = _auth;
    if (!identical(auth, _observedAuth)) {
      _observedAuth?.removeListener(_onAccountChange);
      _observedAuth = auth;
      auth?.addListener(_onAccountChange);
    }
    _resetForScope();
  }

  bool _resetForScope() {
    final scope = _activeScope;
    if (scope == _scope) return false;
    _scope = scope;
    _session++;
    _resumeWindow.reset();
    _automaticRefresh = null;
    _hydrated = false;
    _receivedFeed = false;
    _feed = [];
    _seen = {};
    _read = {};
    _isLoading = false;
    _error = null;
    return true;
  }

  void _onAccountChange() {
    if (!_resetForScope()) return;
    notifyListeners();
    if (_scope != null) unawaited(refresh());
  }

  bool _isCurrent(String scope, int session) =>
      scope == _scope && scope == _activeScope && session == _session;

  Future<T> _enqueue<T>(Future<T> Function() operation) {
    final next = _operations.then((_) => operation());
    _operations = next.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return next;
  }

  Set<String> _ids(Object? value) => value is List
      ? _remember({}, value.whereType<String>().where((id) => id.isNotEmpty))
      : {};

  Set<String> _remember(Set<String> existing, Iterable<String> incoming) {
    final result = {...existing};
    for (final id in incoming) {
      result.remove(id);
      result.add(id);
    }
    while (result.length > _historyLimit) {
      result.remove(result.first);
    }
    return result;
  }

  List<UserNotificationItem> _decodeItems(Object? data) {
    if (data is! List) return [];
    final receivedAt = DateTime.now();
    final cutoff = receivedAt.subtract(const Duration(days: 30));
    final ids = <String>{};
    return data
        .whereType<Map<String, dynamic>>()
        .map((json) => UserNotificationItem.fromJson(
              json,
              fallbackPublishedAt: receivedAt,
            ))
        .where((item) => item.videoId.isNotEmpty &&
            !item.publishedAt.isBefore(cutoff) &&
            ids.add(item.videoId))
        .take(_feedLimit)
        .toList();
  }

  Future<bool> _hydrate(String scope, int session) async {
    if (_hydrated) return true;
    try {
      final raw = await _store.read(scope);
      if (!_isCurrent(scope, session)) return false;
      if (raw != null) {
        try {
          final snapshot = jsonDecode(raw);
          if (snapshot is Map) {
            if (!_receivedFeed) _feed = _decodeItems(snapshot['items']);
            _seen = _remember(_ids(snapshot['seen']), _seen);
            _read = _remember(_ids(snapshot['read']), _read);
          }
        } on FormatException catch (_) {
          // One damaged snapshot is rebuildable. Do not delete other accounts.
          debugPrint('Notification inbox snapshot could not be decoded');
        }
      }
      _hydrated = true;
      return true;
    } catch (e) {
      debugPrint('Notification inbox storage read failed: $e');
      return false;
    }
  }

  Future<bool> _persist(String scope, Set<String> read) async {
    try {
      await _store.write(
        scope,
        jsonEncode({
          'items': _feed.map((item) => item.toJson()).toList(),
          'seen': _seen.toList(),
          'read': read.toList(),
        }),
      );
      return true;
    } catch (e) {
      debugPrint('Notification inbox storage write failed: $e');
      return false;
    }
  }

  void observeInboxVisibility(bool Function() isVisible) {
    _inboxVisible = isVisible;
  }

  void stopObservingInboxVisibility(bool Function() isVisible) {
    if (identical(_inboxVisible, isVisible)) _inboxVisible = null;
  }

  bool _shouldMarkSeen(bool Function()? explicit) =>
      explicit?.call() == true || _inboxVisible?.call() == true;

  void _markFeedSeen() {
    _seen = _remember(_seen, _feed.reversed.map((item) => item.videoId));
  }

  Future<void> refresh({
    int limit = 40,
    bool Function()? markSeenIf,
  }) async {
    _observeAccount();
    final scope = _scope;
    final session = _session;
    final request = ++_fetch;
    if (scope == null) return;
    _resumeWindow.startAttempt();

    bool isCurrentFetch() => _isCurrent(scope, session) && request == _fetch;

    Future<void>? pendingContent;
    try {
      await _enqueue(() async {
        if (!isCurrentFetch()) return;
        _isLoading = true;
        _error = null;
        notifyListeners();
        final canSave = await _hydrate(scope, session);
        if (!_isCurrent(scope, session)) return;
        if (_shouldMarkSeen(markSeenIf)) {
          _markFeedSeen();
          if (canSave) await _persist(scope, _read);
        }
        if (_isCurrent(scope, session)) notifyListeners();
      });
      if (!isCurrentFetch()) return;

      if (_watching) {
        try {
          await PendingContentNotices.drain(scope, (notice, read) async {
            if (!isCurrentFetch()) return false;
            return receiveNotice(notice, markRead: read);
          });
        } catch (e) {
          debugPrint('Pending content notices warning: $e');
        }
      }
      pendingContent = _refreshContent(scope, session, isCurrentFetch, markSeenIf);
      // Network stays out of the storage queue: local reads still work offline
      // or while an HTTP refresh is waiting. Old responses cannot win.
      final response = await _dio.get(
        '/api/notifications',
        queryParameters: {
          'limit': limit.clamp(1, _feedLimit),
          'includeReadState': 'false',
        },
      );
      if (!isCurrentFetch()) return;

      final data = response.data;
      if (response.statusCode != 200 || data is! Map || data['items'] is! List) {
        throw const FormatException('Invalid notifications response');
      }
      final incoming = _decodeItems(data['items']);
      _resumeWindow.markSuccess();
      await _enqueue(() async {
        if (!isCurrentFetch()) return;
        final canSave = await _hydrate(scope, session);
        if (!isCurrentFetch()) return;
        _feed = _merge(incoming, _feed.where((item) => item.notice != null));
        _receivedFeed = true;
        if (_shouldMarkSeen(markSeenIf)) _markFeedSeen();
        if (canSave) await _persist(scope, _read);
      });
    } catch (e) {
      if (isCurrentFetch()) {
        _error = 'Could not refresh notifications.';
        debugPrint('NotificationsFeedService refresh warning: $e');
      }
    } finally {
      await pendingContent;
      if (isCurrentFetch()) {
        _isLoading = false;
        notifyListeners();
      }
    }
  }


  List<UserNotificationItem> _merge(
    Iterable<UserNotificationItem> first,
    Iterable<UserNotificationItem> second,
  ) {
    final byId = {for (final item in second) item.videoId: item};
    for (final item in first) {
      byId[item.videoId] = item;
    }
    // Preserve API order when timestamps are missing or equal. Dart's sort
    // is not stable, so use the input position as an explicit tie-breaker.
    final byPosition = byId.values.indexed.toList()
      ..sort((a, b) {
        final recency = b.$2.publishedAt.compareTo(a.$2.publishedAt);
        return recency != 0 ? recency : a.$1.compareTo(b.$1);
      });
    return byPosition.take(_feedLimit).map((entry) => entry.$2).toList();
  }

  Future<void> _refreshContent(
    String scope,
    int session,
    bool Function() isCurrentFetch,
    bool Function()? markSeenIf,
  ) async {
    await Future.wait([
      _refreshNotices(scope, session, isCurrentFetch, markSeenIf),
      _refreshRevocations(isCurrentFetch),
    ]);
  }

  Future<void> _refreshNotices(
    String scope,
    int session,
    bool Function() isCurrentFetch,
    bool Function()? markSeenIf,
  ) async {
    try {
      final response = await _dio.get('/notifications/notices');
      final data = response.data;
      if (!isCurrentFetch() || response.statusCode != 200 || data is! List) return;
      final notices = data.whereType<Map<String, dynamic>>()
          .map(ContentNotice.parse).whereType<ContentNotice>().toList();
      for (final notice in notices.where((notice) => notice.removesChannel)) {
        if (!isCurrentFetch()) return;
        await onChannelRemoved?.call(notice.channelId!, notice.publishedAt);
      }
      await _enqueue(() async {
        if (!isCurrentFetch()) return;
        final canSave = await _hydrate(scope, session);
        if (!isCurrentFetch()) return;
        _feed = _merge(notices.map(UserNotificationItem.fromNotice), _feed);
        if (_shouldMarkSeen(markSeenIf)) _markFeedSeen();
        if (canSave) await _persist(scope, _read);
        if (isCurrentFetch()) notifyListeners();
      });
    } catch (e) {
      debugPrint('Content notices refresh warning: $e');
    }
  }

  Future<void> _refreshRevocations(bool Function() isCurrentFetch) async {
    if (onChannelRemoved == null) return;
    try {
      final response = await _dio.get('/notifications/channel-revocations');
      final data = response.data;
      if (!isCurrentFetch() || response.statusCode != 200 || data is! List) return;
      for (final item in data.whereType<Map<String, dynamic>>()) {
        if (!isCurrentFetch()) return;
        final id = ContentNotice.validChannelId(item['channelId']);
        final date = DateTime.tryParse(item['removedAt']?.toString() ?? '');
        if (id != null && date != null) await onChannelRemoved?.call(id, date);
      }
    } catch (e) {
      debugPrint('Channel revocations refresh warning: $e');
    }
  }

  Future<bool> receiveNotice(ContentNotice notice, {bool markRead = false}) {
    _observeAccount();
    final scope = _scope;
    final session = _session;
    if (scope == null) return Future.value(false);
    return _enqueue(() async {
      if (!_isCurrent(scope, session)) return false;
      final canSave = await _hydrate(scope, session);
      if (!_isCurrent(scope, session)) return false;
      if (notice.removesChannel) {
        await onChannelRemoved?.call(notice.channelId!, notice.publishedAt);
      }
      if (!_isCurrent(scope, session)) return false;
      _feed = _merge([UserNotificationItem.fromNotice(notice)], _feed);
      if (_shouldMarkSeen(null)) _markFeedSeen();
      if (markRead) _read = _remember(_read, [notice.inboxId]);
      final saved = canSave && await _persist(scope, _read);
      if (_isCurrent(scope, session)) notifyListeners();
      return saved;
    });
  }

  Future<bool> markRead({String? videoId, bool markAll = false}) {
    _observeAccount();
    final scope = _scope;
    final session = _session;
    final id = videoId?.trim();
    final selectedIds = markAll
        ? items.map((item) => item.videoId).toList()
        : [if (id != null && id.isNotEmpty) id];
    if (scope == null || selectedIds.isEmpty) return Future.value(false);

    return _enqueue(() async {
      if (!_isCurrent(scope, session)) return false;
      final hydrated = await _hydrate(scope, session);
      if (!hydrated || !_isCurrent(scope, session)) return false;

      final updated = _remember(_read, selectedIds);
      if (!await _persist(scope, updated)) return false;
      if (!_isCurrent(scope, session)) return false;
      _read = updated;
      notifyListeners();
      return true;
    });
  }

  @override
  void dispose() {
    stopWatching();
    _observedAuth?.removeListener(_onAccountChange);
    _inboxVisible = null;
    _session++;
    super.dispose();
  }
}
