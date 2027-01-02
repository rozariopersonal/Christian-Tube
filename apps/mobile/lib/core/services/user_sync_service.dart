import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../api/api_client.dart';
import '../analytics/analytics_service.dart';
import '../../features/auth/auth_service.dart';
import 'refresh_window.dart';

class SyncOp {
  final String opId;
  final String userId;
  final String
      kind; // 'watch_item' | 'subscription' | 'preference' | 'playlist_op'
  final String? itemType;
  final String itemId;
  final int? positionSeconds;
  final int? durationSeconds;
  final String? payloadJson;
  final bool isDeleted;
  final bool? isActive;
  final String? prefField;
  final dynamic prefValue;
  final int clientUpdatedAt;

  const SyncOp({
    required this.opId,
    required this.userId,
    required this.kind,
    this.itemType,
    required this.itemId,
    this.positionSeconds,
    this.durationSeconds,
    this.payloadJson,
    this.isDeleted = false,
    this.isActive,
    this.prefField,
    this.prefValue,
    required this.clientUpdatedAt,
  });

  Map<String, dynamic> toJson() => {
        'opId': opId,
        'userId': userId,
        'kind': kind,
        if (itemType != null) 'itemType': itemType,
        'itemId': itemId,
        if (positionSeconds != null) 'positionSeconds': positionSeconds,
        if (durationSeconds != null) 'durationSeconds': durationSeconds,
        if (payloadJson != null) 'payloadJson': payloadJson,
        'isDeleted': isDeleted,
        if (isActive != null) 'isActive': isActive,
        if (prefField != null) 'prefField': prefField,
        if (prefValue != null) 'prefValue': prefValue,
        'clientUpdatedAt': clientUpdatedAt,
      };

  factory SyncOp.fromJson(Map<String, dynamic> json) => SyncOp(
        opId: json['opId'] as String? ?? '',
        userId: json['userId'] as String? ?? '',
        kind: json['kind'] as String? ?? 'watch_item',
        itemType: json['itemType'] as String?,
        itemId: json['itemId'] as String? ?? '',
        positionSeconds: (json['positionSeconds'] as num?)?.toInt(),
        durationSeconds: (json['durationSeconds'] as num?)?.toInt(),
        payloadJson: json['payloadJson'] as String?,
        isDeleted: json['isDeleted'] == true,
        isActive: json['isActive'] as bool?,
        prefField: json['prefField'] as String?,
        prefValue: json['prefValue'],
        clientUpdatedAt: (json['clientUpdatedAt'] as num?)?.toInt() ?? 0,
      );
}

class UserSyncService extends ChangeNotifier {
  static const String favouriteVideoType = 'favourite_video';
  static const String favouriteShortType = 'favourite_short';
  static const String watchLaterType = 'watch_later';
  static const String videoSearchType = 'video_search';
  static final UserSyncService instance = UserSyncService._internal();
  factory UserSyncService() => instance;

  final Dio _dio;
  final bool Function()? _canSyncOverride;
  final AnalyticsService? _analytics;

  UserSyncService._internal({Dio? dio})
      : _dio = dio ?? ApiClient().dio,
        _canSyncOverride = null,
        _analytics = AnalyticsService.instance {
    AnalyticsService.instance.setPreferenceSync(() async {
      if (_pendingOps.values.any((op) => op.kind == 'preference')) {
        await flushOutbox(includeDeferred: true);
      }
    });
    _loadClockOffset();
  }

  @visibleForTesting
  UserSyncService.forTesting({
    Dio? dio,
    bool Function()? canSyncCheck,
    AnalyticsService? analytics,
  })  : _dio = dio ?? ApiClient().dio,
        _canSyncOverride = canSyncCheck,
        _analytics = analytics;

  bool get _canSync =>
      _canSyncOverride?.call() ?? (AuthService.shared?.canSync ?? true);

  @visibleForTesting
  void setActiveUserForTesting(String userId) {
    _activeUserId = userId;
    _authPaused = false;
  }

  @visibleForTesting
  void setRemoteStateForTesting(Map<String, dynamic>? state) {
    _remoteState = state;
    notifyListeners();
  }

  static const String _keyClockOffset = 'mobile_clock_offset_v1';
  static const String _keyPendingPrefix = 'mobile_sync_pending_v2_';
  static const Duration deferredSyncInterval = Duration(hours: 1);

  int _clockOffsetMs = 0;
  String? _activeUserId;
  bool _authPaused = false;
  DateTime? _lastPullAt;
  final _resumeWindow = RefreshWindow(maxAge: const Duration(minutes: 5));
  int _syncGeneration = 0;

  bool get hasFreshRemoteState => _remoteState != null && _resumeWindow.isFresh;

  Future<void> pullOnResume() async {
    if (!_resumeWindow.canRefresh) {
      await flushOutbox();
      return;
    }
    await pullAndFlush();
  }
  Future<void>? _inFlightSync;
  Timer? _retryTimer;
  Timer? _deferredTimer;
  bool _retryDeferred = false;
  int _retryDelayMs = 2000;

  Map<String, dynamic>? _remoteState;
  int _acknowledgementVersion = 0;
  int _operationSequence = 0;
  Future<void> _outboxFlush = Future.value();
  Map<String, SyncOp> _pendingOps = {};

  Map<String, dynamic>? get remoteState => _remoteState;
  Map<String, SyncOp> get pendingOps => Map.unmodifiable(_pendingOps);
  String? get activeUserId => _activeUserId;
  int get acknowledgementVersion => _acknowledgementVersion;

  Set<String> favouriteIds(String itemType) {
    final ids = <String>{
      for (final item in favouriteItems(itemType))
        if (item['id'] is String) item['id'] as String,
    };
    final tombstoneKey = itemType == favouriteVideoType
        ? 'favouriteVideoTombstones'
        : 'favouriteShortTombstones';
    final tombstones = _remoteState?[tombstoneKey];
    if (tombstones is Map) {
      for (final id in tombstones.keys) {
        ids.remove(id.toString());
      }
    }
    for (final op in _pendingOps.values) {
      if (op.kind != 'watch_item' || op.itemType != itemType) continue;
      if (op.isDeleted) {
        ids.remove(op.itemId);
      } else {
        ids.add(op.itemId);
      }
    }
    return ids;
  }

  List<Map<String, dynamic>> favouriteItems(String itemType) {
    final itemsById = <String, Map<String, dynamic>>{};
    final itemsKey =
        itemType == favouriteVideoType ? 'favouriteVideos' : 'favouriteShorts';
    final tombstoneKey = itemType == favouriteVideoType
        ? 'favouriteVideoTombstones'
        : 'favouriteShortTombstones';
    final rows = _remoteState?[itemsKey];
    if (rows is List) {
      for (final row in rows.whereType<Map>()) {
        final video = row['video'];
        if (video is Map && video['id'] != null) {
          final id = video['id'].toString();
          itemsById[id] = Map<String, dynamic>.from(video)..['id'] = id;
        }
      }
    }
    final tombstones = _remoteState?[tombstoneKey];
    if (tombstones is Map) {
      for (final id in tombstones.keys) {
        itemsById.remove(id.toString());
      }
    }
    for (final op in _pendingOps.values) {
      if (op.kind != 'watch_item' || op.itemType != itemType) continue;
      if (op.isDeleted) {
        itemsById.remove(op.itemId);
      } else {
        itemsById.putIfAbsent(op.itemId, () => {'id': op.itemId});
      }
    }
    return itemsById.values.toList(growable: false);
  }

  bool isFavourite(String itemType, String itemId) =>
      itemId.isNotEmpty && favouriteIds(itemType).contains(itemId);

  Future<void> setFavourite({
    required String itemType,
    required String itemId,
    required bool favourite,
  }) async {
    final state = _remoteState;
    if (state != null) {
      final isVideo = itemType == favouriteVideoType;
      final itemsKey = isVideo ? 'favouriteVideos' : 'favouriteShorts';
      final tombstonesKey =
          isVideo ? 'favouriteVideoTombstones' : 'favouriteShortTombstones';
      final rows = ((state[itemsKey] as List?) ?? const [])
          .whereType<Map>()
          .where((row) => (row['video'] as Map?)?['id']?.toString() != itemId)
          .map((row) => Map<String, dynamic>.from(row))
          .toList();
      final tombstones = Map<String, dynamic>.from(
        (state[tombstonesKey] as Map?) ?? const {},
      );
      final timestamp = nowServerAligned();
      if (favourite) {
        tombstones.remove(itemId);
        rows.insert(0, {
          'video': {'id': itemId},
          'favouriteAt': timestamp
        });
      } else {
        tombstones[itemId] = timestamp;
      }
      _remoteState = {...state, itemsKey: rows, tombstonesKey: tombstones};
      notifyListeners();
    }
    await enqueueWatchItem(
      itemType: itemType,
      itemId: itemId,
      isDeleted: !favourite,
    );
    unawaited(pullAndFlush(force: true));
  }

  int nowServerAligned() =>
      DateTime.now().millisecondsSinceEpoch + _clockOffsetMs;

  Future<void> _loadClockOffset() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      _clockOffsetMs = prefs.getInt(_keyClockOffset) ?? 0;
    } catch (_) {}
  }

  Future<void> clearAllDeviceData() async {
    await onUserChanged(null);
    try {
      final prefs = await SharedPreferences.getInstance();
      const exactKeys = [
        _keyClockOffset,
        'subscribed_channel_ids',
        'user_watch_history_v1',
        'video_playheads_map_v1',
        'favourite_video_ids_v1',
        'favourite_video_snapshots_v1',
      ];
      for (final k in exactKeys) {
        await prefs.remove(k);
      }
      final allKeys = prefs.getKeys().toList();
      for (final k in allKeys) {
        if (k.startsWith(_keyPendingPrefix) ||
            k.startsWith('video_playhead_') ||
            k.startsWith('watch_later_v1_') ||
            k.startsWith('playlists_v1_')) {
          await prefs.remove(k);
        }
      }
    } catch (_) {}
  }

  Future<void> onUserChanged(String? userId) async {
    if (userId == null || userId.isEmpty) {
      _activeUserId = null;
      _syncGeneration++;
      _inFlightSync = null;
      _lastPullAt = null;
      _resumeWindow.reset();
      _authPaused = false;
      _remoteState = null;
      _pendingOps = {};
      _retryTimer?.cancel();
      _retryTimer = null;
      _deferredTimer?.cancel();
      _deferredTimer = null;
      _retryDeferred = false;
      notifyListeners();
      return;
    }

    final changed = _activeUserId != userId;
    _activeUserId = userId;
    _authPaused = false;

    if (changed) {
      _syncGeneration++;
      _inFlightSync = null;
      _lastPullAt = null;
      _resumeWindow.reset();
      _deferredTimer?.cancel();
      _deferredTimer = null;
      final prefs = await SharedPreferences.getInstance();
      _pendingOps = _readPendingMap(prefs, userId);
      _remoteState = null;
      notifyListeners();
      unawaited(flushOutbox(includeDeferred: true));
      unawaited(pullAndFlush(force: true));
    }
  }

  Future<void> enqueueSubscription(String channelId, bool isActive) =>
      enqueueSubscriptions({channelId: isActive});

  Future<void> enqueueSubscriptions(Map<String, bool> changes) async {
    final userId = _activeUserId;
    if (userId == null || changes.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    if (_activeUserId != userId) return;
    final pending = _readPendingMap(prefs, userId);
    for (final entry in changes.entries) {
      if (entry.key.isEmpty) continue;
      final key = 'sub:${entry.key}';
      pending[key] = SyncOp(
        opId:
            '$key:${DateTime.now().microsecondsSinceEpoch}:${_operationSequence++}',
        userId: userId,
        kind: 'subscription',
        itemId: entry.key,
        isActive: entry.value,
        clientUpdatedAt: nowServerAligned(),
      );
    }
    await _writePendingMap(prefs, userId, pending);
    unawaited(flushOutbox());
  }

  Future<void> enqueuePreference(String field, dynamic value) =>
      enqueuePreferences({field: value});

  Future<void> enqueuePreferences(Map<String, dynamic> fields) async {
    final userId = _activeUserId;
    if (userId == null || fields.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    if (_activeUserId != userId) return;
    final pending = _readPendingMap(prefs, userId);
    final timestamp = nowServerAligned();
    for (final entry in fields.entries) {
      final field = entry.key;
      if (field.isEmpty) continue;
      final key = 'pref:$field';
      pending[key] = SyncOp(
        opId:
            '$key:${DateTime.now().microsecondsSinceEpoch}:${_operationSequence++}',
        userId: userId,
        kind: 'preference',
        itemId: field,
        prefField: field,
        prefValue: entry.value,
        clientUpdatedAt: timestamp,
      );
    }
    await _writePendingMap(prefs, userId, pending);
    _scheduleDeferredFlush();
  }

  Future<void> enqueueWatchItem({
    required String itemType,
    required String itemId,
    int positionSeconds = 0,
    int durationSeconds = 0,
    String? payloadJson,
    bool isDeleted = false,
    int? clientUpdatedAt,
  }) async {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || itemId.isEmpty) return;
    final key = '$itemType:$itemId';
    final op = SyncOp(
      opId: '$key:${DateTime.now().microsecondsSinceEpoch}:${_operationSequence++}',
      userId: userId,
      kind: 'watch_item',
      itemType: itemType,
      itemId: itemId,
      positionSeconds: positionSeconds,
      durationSeconds: durationSeconds,
      payloadJson: payloadJson,
      isDeleted: isDeleted,
      clientUpdatedAt: clientUpdatedAt ?? nowServerAligned(),
    );
    await _saveOp(userId, key, op);
    if (_isDeferred(op)) {
      _scheduleDeferredFlush();
    } else {
      unawaited(flushOutbox());
    }
  }

  /// Returns true if there is at least one pending `playlist_op` targeting [playlistId].
  bool hasPendingPlaylistOps(String playlistId) {
    if (playlistId.isEmpty) return false;
    return _pendingOps.values.any(
      (op) => op.kind == 'playlist_op' && op.itemId == playlistId,
    );
  }

  /// Enqueues an ordered playlist mutation (`create`, `update`, `delete`,
  /// `add_item`, `remove_item`, `reorder`) to be flushed strictly FIFO.
  Future<void> enqueuePlaylistOp({
    required String opType,
    required String playlistId,
    Map<String, dynamic>? payload,
  }) async {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || playlistId.isEmpty) return;
    final seq = (_operationSequence++).toString().padLeft(6, '0');
    final key = 'playlist_op:${DateTime.now().microsecondsSinceEpoch}:$seq';
    final op = SyncOp(
      opId: key,
      userId: userId,
      kind: 'playlist_op',
      itemType: opType,
      itemId: playlistId,
      payloadJson: payload != null ? jsonEncode(payload) : null,
      clientUpdatedAt: nowServerAligned(),
    );
    await _saveOp(userId, key, op);
    unawaited(flushOutbox());
  }

  Future<void> pullAndFlush({bool force = false}) async {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || !_canSync) return;

    final now = DateTime.now();
    if (!force &&
        _lastPullAt != null &&
        now.difference(_lastPullAt!).inSeconds < 15) {
      return;
    }
    if (_inFlightSync != null) return _inFlightSync!;

    _lastPullAt = now;
    _resumeWindow.startAttempt();
    final generation = _syncGeneration;
    if (force && _canSync) {
      _authPaused = false;
    }
    final future = () async {
      try {
        await flushOutbox();
        if (_authPaused) return;
        final version = _acknowledgementVersion;
        final res = await _dio.get('/api/user/state');
        if (res.statusCode == 200 && res.data is Map) {
          final data = Map<String, dynamic>.from(res.data as Map);
          final serverTime = (data['serverTime'] as num?)?.toInt();
          if (serverTime != null && serverTime > 0) {
            _clockOffsetMs = serverTime - DateTime.now().millisecondsSinceEpoch;
            final prefs = await SharedPreferences.getInstance();
            await prefs.setInt(_keyClockOffset, _clockOffsetMs);
          }
          if (generation == _syncGeneration && _activeUserId == userId &&
              version == _acknowledgementVersion) {
            _remoteState = data;
            _resumeWindow.markSuccess();
            notifyListeners();
          }
          _retryDelayMs = 2000;
        }
      } on DioException catch (e) {
        if (e.response?.statusCode == 401) {
          _authPaused = true;
        }
      } catch (e) {
        debugPrint('UserSyncService pullAndFlush warning: $e');
      } finally {
        if (generation == _syncGeneration) _inFlightSync = null;
      }
    }();
    _inFlightSync = future;
    return future;
  }

  bool _isDeferred(SyncOp op) =>
      op.kind == 'preference' ||
      (op.kind == 'watch_item' && !op.isDeleted &&
          const {'video_playhead', 'video_history', 'audio_playback'}
              .contains(op.itemType));

  void _scheduleDeferredFlush() {
    if (_deferredTimer != null || _activeUserId == null) return;
    _deferredTimer = Timer(deferredSyncInterval, () {
      _deferredTimer = null;
      unawaited(flushOutbox(includeDeferred: true));
    });
  }

  Future<void> flushOutbox({bool includeDeferred = false}) {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || _authPaused || !_canSync) {
      return Future.value();
    }
    if (includeDeferred) {
      _deferredTimer?.cancel();
      _deferredTimer = null;
    }
    _outboxFlush = _outboxFlush.then((_) async {
      if (_activeUserId != userId || _authPaused || !_canSync) return;
      try {
        await _flushOutbox(userId, includeDeferred: includeDeferred);
      } catch (error) {
        debugPrint('UserSyncService outbox warning: $error');
        _scheduleRetry(includeDeferred: includeDeferred);
      }
    });
    return _outboxFlush;
  }

  Future<void> _flushOutbox(String userId, {required bool includeDeferred}) async {
    final prefs = await SharedPreferences.getInstance();
    final currentMap = _readPendingMap(prefs, userId);
    if (currentMap.isEmpty) return;

    final watchOps = <MapEntry<String, SyncOp>>[];
    final prefOps = <MapEntry<String, SyncOp>>[];
    final subOps = <MapEntry<String, SyncOp>>[];
    final playlistOps = <MapEntry<String, SyncOp>>[];

    for (final entry in currentMap.entries) {
      if (entry.value.userId != userId) continue;
      if (!includeDeferred && _isDeferred(entry.value)) continue;
      if (entry.value.kind == 'watch_item') watchOps.add(entry);
      if (entry.value.kind == 'preference') prefOps.add(entry);
      if (entry.value.kind == 'subscription') subOps.add(entry);
      if (entry.value.kind == 'playlist_op') playlistOps.add(entry);
    }

    final keysToRemove = <String>{};
    final acknowledgedSubscriptions = <SyncOp>[];
    final acknowledgedWatchOps = <SyncOp>[];
    final acknowledgedPlaylistOps = <SyncOp>[];
    Map<String, dynamic>? acknowledgedPreferences;
    var acknowledgedPreferenceWrite = false;
    var preferencesAreCurrent = true;
    var shouldRetry = false;
    var needsRemoteRefresh = false;

    for (final batch in _watchBatches(watchOps)) {
      if (_activeUserId != userId || !_canSync) return;
      try {
        final res = await _dio.post('/api/user/watch-items/batch', data: {
          'items': batch.map((e) => _watchItemPayload(e.value)).toList(),
        });
        final results = (res.data is Map ? res.data['results'] : null) as List?;
        final statusByOpId = <String, String>{};
        if (results != null) {
          for (final r in results.whereType<Map>()) {
            final id = r['opId'] as String?;
            final st = r['status'] as String?;
            if (id != null && st != null) statusByOpId[id] = st;
          }
        }
        for (final entry in batch) {
          final st = statusByOpId[entry.value.opId];
          if (st == 'ok') {
            acknowledgedWatchOps.add(entry.value);
            keysToRemove.add(entry.key);
          } else if (st == 'rejected') {
            // The server won the LWW race. Evict the op but refresh from the
            // server so the stale snapshot cannot resurrect the local edit.
            needsRemoteRefresh = true;
            keysToRemove.add(entry.key);
          } else {
            shouldRetry = true;
          }
        }
      } on DioException catch (e) {
        if (e.response?.statusCode == 401) {
          _authPaused = true;
          return;
        }
        if (_isPermanentClientError(e.response?.statusCode)) {
          needsRemoteRefresh = true;
          for (final entry in batch) {
            keysToRemove.add(entry.key);
          }
        } else {
          shouldRetry = true;
        }
      }
    }

    if (_activeUserId != userId || !_canSync) return;
    if (prefOps.isNotEmpty) {
      final body = <String, dynamic>{};
      final fieldTimestamps = <String, int>{};
      for (final entry in prefOps) {
        final f = entry.value.prefField;
        if (f != null && f.isNotEmpty) {
          body[f] = entry.value.prefValue;
          fieldTimestamps[f] = entry.value.clientUpdatedAt;
        }
      }
      body['fieldTimestamps'] = fieldTimestamps;

      final batch = await _analytics?.reserveForPreferenceSync();
      if (batch != null) body['analytics'] = batch.payload;
      var analyticsAccepted = false;
      try {
        if (_activeUserId != userId || !_canSync) return;
        final response = await _dio.patch('/api/user/preferences', data: body);
        analyticsAccepted = batch != null && response.data is Map &&
            response.data['analyticsAccepted'] == batch.events.length;
        acknowledgedPreferenceWrite = true;
        if (response.data is Map) {
          acknowledgedPreferences =
              Map<String, dynamic>.from(response.data as Map)
                ..remove('analyticsAccepted');
        } else {
          needsRemoteRefresh = true;
        }
        for (final entry in prefOps) {
          keysToRemove.add(entry.key);
        }
      } on DioException catch (e) {
        if (e.response?.statusCode == 401) {
          _authPaused = true;
          return;
        }
        if (_isPermanentClientError(e.response?.statusCode)) {
          needsRemoteRefresh = true;
          for (final entry in prefOps) {
            keysToRemove.add(entry.key);
          }
        } else {
          shouldRetry = true;
        }
      } finally {
        if (batch != null) {
          await _analytics!.finishPreferenceSync(batch, accepted: analyticsAccepted);
        }
      }
    }

    for (final entry in subOps) {
      if (_activeUserId != userId) return;
      try {
        final op = entry.value;
        if (op.isActive == true) {
          await _dio.post('/api/channels/${op.itemId}/subscribe', data: {
            'clientUpdatedAt': op.clientUpdatedAt,
          });
        } else {
          await _dio.delete(
            '/api/channels/${op.itemId}/subscribe',
            queryParameters: {'clientUpdatedAt': op.clientUpdatedAt},
          );
        }
        acknowledgedSubscriptions.add(op);
        keysToRemove.add(entry.key);
      } on DioException catch (e) {
        if (e.response?.statusCode == 401) {
          _authPaused = true;
          return;
        }
        if (_isPermanentClientError(e.response?.statusCode)) {
          needsRemoteRefresh = true;
          keysToRemove.add(entry.key);
        } else {
          shouldRetry = true;
        }
      }
    }

    // Flush playlist mutations strictly sequentially (FIFO).
    for (final entry in playlistOps) {
      if (_activeUserId != userId) return;
      try {
        final op = entry.value;
        final payload = op.payloadJson != null && op.payloadJson!.isNotEmpty
            ? Map<String, dynamic>.from(jsonDecode(op.payloadJson!) as Map)
            : <String, dynamic>{};
        switch (op.itemType) {
          case 'create':
            await _dio.post('/api/user/playlists', data: {
              'id': op.itemId,
              'title': payload['title'],
              if (payload['description'] != null)
                'description': payload['description'],
              'clientUpdatedAt': op.clientUpdatedAt,
            });
            break;
          case 'update':
            await _dio.patch('/api/user/playlists/${op.itemId}', data: {
              if (payload['title'] != null) 'title': payload['title'],
              if (payload.containsKey('description'))
                'description': payload['description'],
              'clientUpdatedAt': op.clientUpdatedAt,
            });
            break;
          case 'delete':
            await _dio.delete(
              '/api/user/playlists/${op.itemId}',
              queryParameters: {'clientUpdatedAt': op.clientUpdatedAt},
            );
            break;
          case 'add_item':
            await _dio.post('/api/user/playlists/${op.itemId}/items', data: {
              'videoId': payload['videoId'],
              'clientUpdatedAt': op.clientUpdatedAt,
            });
            break;
          case 'remove_item':
            await _dio.delete(
              '/api/user/playlists/${op.itemId}/items/${payload['videoId']}',
              queryParameters: {'clientUpdatedAt': op.clientUpdatedAt},
            );
            break;
          case 'reorder':
            await _dio.put(
              '/api/user/playlists/${op.itemId}/items/reorder',
              data: {
                'videoIds': payload['videoIds'],
                'clientUpdatedAt': op.clientUpdatedAt,
              },
            );
            break;
          default:
            break;
        }
        acknowledgedPlaylistOps.add(op);
        keysToRemove.add(entry.key);
      } on DioException catch (e) {
        final status = e.response?.statusCode;
        if (status == 401) {
          _authPaused = true;
          break;
        }
        if (_isPermanentClientError(status)) {
          // Server rejected the mutation (e.g. stale LWW). Drop the op and
          // refresh rather than leaving the optimistic local value in place.
          needsRemoteRefresh = true;
          keysToRemove.add(entry.key);
        } else {
          // Transient error (5xx, 429, timeout/network): stop FIFO loop so
          // subsequent dependent ops wait behind this one.
          shouldRetry = true;
          break;
        }
      }
    }

    if (_activeUserId == userId && keysToRemove.isNotEmpty) {
      final latestMap = _readPendingMap(prefs, userId);
      if (acknowledgedPreferences != null) {
        preferencesAreCurrent = prefOps.every((entry) {
          final latest = latestMap[entry.key];
          return latest != null && latest.opId == entry.value.opId;
        });
      }
      if (acknowledgedPlaylistOps.any(_needsPlaylistSnapshotRefresh)) {
        needsRemoteRefresh = true;
      }
      final hasAcknowledgedWrites = acknowledgedSubscriptions.isNotEmpty ||
          acknowledgedWatchOps.isNotEmpty ||
          acknowledgedPlaylistOps.isNotEmpty ||
          acknowledgedPreferenceWrite;
      if (hasAcknowledgedWrites) {
        final remote = _remoteState;
        if (remote != null) {
          _remoteState = _patchRemoteStateForAcknowledgedOps(
            remote: remote,
            watchOps: acknowledgedWatchOps,
            playlistOps: acknowledgedPlaylistOps,
            subscriptions: acknowledgedSubscriptions,
            preferences: preferencesAreCurrent ? acknowledgedPreferences : null,
          );
        }
        // Bump the version for every acknowledged write so an in-flight GET
        // started before the ack cannot install a pre-write snapshot.
        _acknowledgementVersion++;
        notifyListeners();
      }
      for (final key in keysToRemove) {
        final sent = currentMap[key];
        final latest = latestMap[key];
        if (latest == null || (sent != null && latest.opId == sent.opId)) {
          latestMap.remove(key);
        }
      }
      await _writePendingMap(prefs, userId, latestMap);
    }

    if (shouldRetry) {
      _scheduleRetry(includeDeferred: includeDeferred);
    }
    if (needsRemoteRefresh && _activeUserId == userId && !_authPaused) {
      _scheduleRemoteRefresh(userId);
    }
  }

  Map<String, dynamic> _watchItemPayload(SyncOp op) => {
        'opId': op.opId,
        'itemType': op.itemType,
        'itemId': op.itemId,
        'positionSeconds': op.positionSeconds ?? 0,
        'durationSeconds': op.durationSeconds ?? 0,
        'payloadJson': op.payloadJson,
        'isDeleted': op.isDeleted,
        'clientUpdatedAt': op.clientUpdatedAt,
      };

  Iterable<List<MapEntry<String, SyncOp>>> _watchBatches(
    List<MapEntry<String, SyncOp>> entries,
  ) sync* {
    var batch = <MapEntry<String, SyncOp>>[];
    var bytes = 16;
    for (final entry in entries) {
      final size = utf8.encode(jsonEncode(_watchItemPayload(entry.value))).length + 1;
      if (batch.isNotEmpty && (batch.length == 100 || bytes + size > 48 * 1024)) {
        yield batch;
        batch = [];
        bytes = 16;
      }
      batch.add(entry);
      bytes += size;
    }
    if (batch.isNotEmpty) yield batch;
  }

  bool _needsPlaylistSnapshotRefresh(SyncOp op) {
    if (op.itemType == 'delete') return false;
    if (op.payloadJson == null || op.payloadJson!.isEmpty) return true;
    try {
      final payload = jsonDecode(op.payloadJson!);
      return payload is! Map || payload['playlist'] is! Map;
    } catch (_) {
      return true;
    }
  }

  void _scheduleRemoteRefresh(String userId) {
    // Invalidate a state request that may have started before a rejected op.
    _acknowledgementVersion++;
    unawaited(() async {
      final inFlight = _inFlightSync;
      if (inFlight != null) await inFlight;
      if (_activeUserId == userId && !_authPaused) {
        await pullAndFlush(force: true);
      }
    }());
  }

  Future<void> _saveOp(String userId, String key, SyncOp op) async {
    final prefs = await SharedPreferences.getInstance();
    if (_activeUserId != userId) return;
    final map = _readPendingMap(prefs, userId);
    map[key] = op;
    await _writePendingMap(prefs, userId, map);
  }

  void _scheduleRetry({bool includeDeferred = false}) {
    _retryDeferred = _retryDeferred || includeDeferred;
    if (_retryTimer != null || _authPaused) return;
    final delay = _retryDelayMs;
    _retryDelayMs = (_retryDelayMs * 2).clamp(2000, 60000);
    _retryTimer = Timer(Duration(milliseconds: delay), () {
      _retryTimer = null;
      final includeDeferred = _retryDeferred;
      _retryDeferred = false;
      unawaited(flushOutbox(includeDeferred: includeDeferred));
    });
  }

  @override
  void dispose() {
    _retryTimer?.cancel();
    _deferredTimer?.cancel();
    super.dispose();
  }

  bool _isPermanentClientError(int? status) =>
      status == 400 || status == 404 || status == 422;

  Map<String, SyncOp> _readPendingMap(
    SharedPreferences prefs,
    String userId,
  ) {
    try {
      final raw = prefs.getString('$_keyPendingPrefix$userId');
      if (raw == null || raw.isEmpty) return {};
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      return decoded.map(
        (k, v) =>
            MapEntry(k, SyncOp.fromJson(Map<String, dynamic>.from(v as Map))),
      );
    } catch (_) {
      return {};
    }
  }

  Future<void> _writePendingMap(
    SharedPreferences prefs,
    String userId,
    Map<String, SyncOp> map,
  ) async {
    final write = prefs.setString(
      '$_keyPendingPrefix$userId',
      jsonEncode(map.map((k, v) => MapEntry(k, v.toJson()))),
    );
    if (_activeUserId == userId) {
      _pendingOps = Map<String, SyncOp>.from(map);
      // Deliberately no notifyListeners() here. A pending-map change alone
      // must not make feature services re-merge from a stale remote snapshot:
      // the op is either still pending (already projected) or just acked
      // (the ack handler patches the snapshot before notifying instead).
    }
    if (!await write) {
      throw StateError('Could not save pending user changes');
    }
  }

  Map<String, dynamic>? _patchRemoteStateForAcknowledgedOps({
    required Map<String, dynamic> remote,
    required List<SyncOp> watchOps,
    required List<SyncOp> playlistOps,
    required List<SyncOp> subscriptions,
    Map<String, dynamic>? preferences,
  }) {
    final next = Map<String, dynamic>.from(remote);

    if (subscriptions.isNotEmpty) {
      final ids =
          (next['subscriptions'] as List?)?.whereType<String>().toSet() ??
              <String>{};
      for (final op in subscriptions) {
        if (op.isActive == true) {
          ids.add(op.itemId);
        } else {
          ids.remove(op.itemId);
        }
      }
      next['subscriptions'] = ids.toList();
    }
    if (preferences != null) {
      next['preferences'] = preferences;
    }

    for (final op in watchOps) {
      // Favourites are patched eagerly by setFavourite(); re-patching here would
      // replace the rich video payload with an id-only placeholder.
      if (op.itemType == favouriteVideoType ||
          op.itemType == favouriteShortType) {
        continue;
      }
      switch (op.itemType) {
        case watchLaterType:
        case 'video_history':
          final isWatchLater = op.itemType == watchLaterType;
          final itemsKey = isWatchLater ? 'watchLater' : 'videoHistory';
          final tombstonesKey =
              isWatchLater ? 'watchLaterTombstones' : 'videoHistoryTombstones';
          final rows = (next[itemsKey] as List?)
                  ?.whereType<Map>()
                  .map((row) => Map<String, dynamic>.from(row))
                  .toList() ??
              <Map<String, dynamic>>[];
          rows.removeWhere((row) {
            final video = row['video'];
            final id = video is Map ? video['id']?.toString() : null;
            return id == op.itemId;
          });
          final tombstones = Map<String, dynamic>.from(
            (next[tombstonesKey] as Map?) ?? const {},
          );
          if (op.isDeleted) {
            tombstones[op.itemId] = op.clientUpdatedAt;
          } else {
            tombstones.remove(op.itemId);
            if (isWatchLater) {
              rows.insert(0, {
                'video': _snapshotVideoForOp(op),
                'updatedAt': op.clientUpdatedAt,
              });
            } else {
              rows.insert(0, {
                'video': _snapshotVideoForOp(op),
                'progressSeconds': op.positionSeconds ?? 0,
                'durationSeconds': op.durationSeconds ?? 0,
                'watchedAt': op.clientUpdatedAt,
              });
            }
          }
          next[itemsKey] = rows;
          next[tombstonesKey] = tombstones;
          break;
        case 'video_completion':
          final completed =
              (next['videoCompletedIds'] as List?)?.whereType<String>().toSet() ??
                  <String>{};
          final completionTombstones = Map<String, dynamic>.from(
            (next['videoCompletionTombstones'] as Map?) ?? const {},
          );
          if (op.isDeleted == true) {
            completed.remove(op.itemId);
            completionTombstones[op.itemId] = op.clientUpdatedAt;
          } else {
            completed.add(op.itemId);
            completionTombstones.remove(op.itemId);
          }
          next['videoCompletedIds'] = completed.toList();
          next['videoCompletionTombstones'] = completionTombstones;
          break;
        case 'video_playhead':
          final playheads = Map<String, dynamic>.from(
            (next['videoPlayheads'] as Map?) ?? const {},
          );
          playheads[op.itemId] = <String, dynamic>{
            'positionSeconds': op.positionSeconds ?? 0,
            if ((op.durationSeconds ?? 0) > 0)
              'durationSeconds': op.durationSeconds,
            'updatedAt': op.clientUpdatedAt,
          };
          next['videoPlayheads'] = playheads;
          break;
        case 'audio_playback':
          next['audioPlayback'] = <String, dynamic>{
            'trackId': op.itemId == 'audio' ? null : op.itemId,
            'positionSeconds': op.positionSeconds ?? 0,
            if ((op.durationSeconds ?? 0) > 0)
              'durationSeconds': op.durationSeconds,
            if (op.payloadJson != null) 'payloadJson': op.payloadJson,
            'updatedAt': op.clientUpdatedAt,
          };
          break;
      }
    }

    if (playlistOps.isNotEmpty) {
      final rows = (next['playlists'] as List?)
              ?.whereType<Map>()
              .map((row) => Map<String, dynamic>.from(row))
              .toList() ??
          <Map<String, dynamic>>[];
      final tombstones = Map<String, dynamic>.from(
        (next['playlistTombstones'] as Map?) ?? const {},
      );
      for (final op in playlistOps) {
        final payload = op.payloadJson != null && op.payloadJson!.isNotEmpty
            ? Map<String, dynamic>.from(jsonDecode(op.payloadJson!) as Map)
            : <String, dynamic>{};
        if (op.itemType == 'delete') {
          rows.removeWhere((row) => row['id']?.toString() == op.itemId);
          tombstones[op.itemId] = op.clientUpdatedAt;
          continue;
        }
        final snapshot = payload['playlist'];
        if (snapshot is! Map) continue;
        final playlist = Map<String, dynamic>.from(snapshot);
        playlist.putIfAbsent('id', () => op.itemId);
        rows.removeWhere((row) => row['id']?.toString() == op.itemId);
        rows.insert(0, playlist);
        tombstones.remove(op.itemId);
      }
      next['playlists'] = rows;
      next['playlistTombstones'] = tombstones;
    }

    return next;
  }

  Map<String, dynamic> _snapshotVideoForOp(SyncOp op) {
    if (op.payloadJson != null && op.payloadJson!.isNotEmpty) {
      try {
        final parsed = jsonDecode(op.payloadJson!);
        if (parsed is Map) {
          final video = Map<String, dynamic>.from(parsed);
          video.putIfAbsent('id', () => op.itemId);
          return video;
        }
      } catch (_) {}
    }
    return {'id': op.itemId};
  }
}
