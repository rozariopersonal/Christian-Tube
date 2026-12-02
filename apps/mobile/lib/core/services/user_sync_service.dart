import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../api/api_client.dart';
import '../../features/auth/auth_service.dart';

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
  static const String likedVideoType = 'liked_video';
  static const String videoLikeType = 'video_like';
  static const String likedShortType = 'liked_short';
  static const String watchLaterType = 'watch_later';
  static const String audioHistoryType = 'audio_history';
  static const String audioPlayheadType = 'audio_playhead';
  static const String audioLikeType = 'audio_like';
  static const String audioListenLaterType = 'audio_listen_later';
  static const String audioSavedSeriesType = 'audio_saved_series';
  static final UserSyncService instance = UserSyncService._internal();
  factory UserSyncService() => instance;

  final Dio _dio;
  final bool Function()? _canSyncOverride;

  UserSyncService._internal({Dio? dio})
      : _dio = dio ?? ApiClient().dio,
        _canSyncOverride = null {
    _loadClockOffset();
  }

  @visibleForTesting
  UserSyncService.forTesting({
    Dio? dio,
    bool Function()? canSyncCheck,
  })  : _dio = dio ?? ApiClient().dio,
        _canSyncOverride = canSyncCheck;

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

  int _clockOffsetMs = 0;
  String? _activeUserId;
  bool _authPaused = false;
  DateTime? _lastPullAt;
  Future<void>? _inFlightSync;
  Timer? _retryTimer;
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

  Set<String> likedIds(String itemType) {
    final ids = <String>{
      for (final item in likedItems(itemType))
        if (item['id'] is String) item['id'] as String,
    };
    final isVideoLike =
        itemType == likedVideoType || itemType == videoLikeType;
    final tombstoneKey = itemType == audioLikeType
        ? 'audioLikeTombstones'
        : (isVideoLike ? 'likedVideoTombstones' : 'likedShortTombstones');
    final tombstones = _remoteState?[tombstoneKey];
    if (tombstones is Map) {
      for (final id in tombstones.keys) {
        ids.remove(id.toString());
      }
    }
    for (final op in _pendingOps.values) {
      if (op.kind != 'watch_item') continue;
      final matchesType = op.itemType == itemType ||
          (isVideoLike &&
              (op.itemType == likedVideoType || op.itemType == videoLikeType));
      if (!matchesType) continue;
      if (op.isDeleted) {
        ids.remove(op.itemId);
      } else {
        ids.add(op.itemId);
      }
    }
    return ids;
  }

  List<Map<String, dynamic>> likedItems(String itemType) {
    final itemsById = <String, Map<String, dynamic>>{};
    final isVideoLike =
        itemType == likedVideoType || itemType == videoLikeType;
    final itemsKey = itemType == audioLikeType
        ? 'audioLikes'
        : (isVideoLike ? 'likedVideos' : 'likedShorts');
    final tombstoneKey = itemType == audioLikeType
        ? 'audioLikeTombstones'
        : (isVideoLike ? 'likedVideoTombstones' : 'likedShortTombstones');
    final rows = _remoteState?[itemsKey];
    if (rows is List) {
      for (final row in rows.whereType<Map>()) {
        final nested = itemType == audioLikeType
            ? (row['track'] ?? row['item'] ?? row)
            : row['video'];
        if (nested is Map && nested['id'] != null) {
          final id = nested['id'].toString();
          itemsById[id] = Map<String, dynamic>.from(nested)..['id'] = id;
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
      if (op.kind != 'watch_item') continue;
      final matchesType = op.itemType == itemType ||
          (isVideoLike &&
              (op.itemType == likedVideoType || op.itemType == videoLikeType));
      if (!matchesType) continue;
      if (op.isDeleted) {
        itemsById.remove(op.itemId);
      } else {
        itemsById.putIfAbsent(op.itemId, () => _snapshotVideoForOp(op));
      }
    }
    return itemsById.values.toList(growable: false);
  }

  bool isLiked(String itemType, String itemId) =>
      itemId.isNotEmpty && likedIds(itemType).contains(itemId);

  Future<void> setLiked({
    required String itemType,
    required String itemId,
    required bool liked,
    Map<String, dynamic>? payloadSnapshot,
  }) async {
    final state = _remoteState;
    if (state != null) {
      final isAudio = itemType == audioLikeType;
      final isVideo = itemType == likedVideoType || itemType == videoLikeType;
      final itemsKey = isAudio
          ? 'audioLikes'
          : (isVideo ? 'likedVideos' : 'likedShorts');
      final tombstonesKey = isAudio
          ? 'audioLikeTombstones'
          : (isVideo ? 'likedVideoTombstones' : 'likedShortTombstones');
      final nestedKey = isAudio ? 'track' : 'video';
      final rows = ((state[itemsKey] as List?) ?? const [])
          .whereType<Map>()
          .where((row) {
            final nested = row[nestedKey];
            final id = nested is Map ? nested['id']?.toString() : row['id']?.toString();
            return id != itemId;
          })
          .map((row) => Map<String, dynamic>.from(row))
          .toList();
      final tombstones = Map<String, dynamic>.from(
        (state[tombstonesKey] as Map?) ?? const {},
      );
      final timestamp = nowServerAligned();
      if (liked) {
        tombstones.remove(itemId);
        rows.insert(0, {
          nestedKey: payloadSnapshot != null
              ? {...payloadSnapshot, 'id': itemId}
              : {'id': itemId},
          'likedAt': timestamp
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
      payloadJson: payloadSnapshot != null ? jsonEncode(payloadSnapshot) : null,
      isDeleted: !liked,
    );
    unawaited(pullAndFlush(force: true));
  }

  // ---------------------------------------------------------------------------
  // Unified Audio v2 Sync Helpers (Likes, Listen Later, Saved Series, History,
  // Playheads, and Monotonic Clear-Before Watermark)
  // ---------------------------------------------------------------------------

  /// Monotonic epoch-ms watermark before which audio history entries are
  /// considered cleared across devices.
  int get audioHistoryClearBefore {
    final remotePrefs = _remoteState?['preferences'];
    final remoteVal = remotePrefs is Map
        ? (remotePrefs['audioHistoryClearBefore'] as num?)?.toInt() ?? 0
        : 0;
    final pendingOp = _pendingOps['pref:audioHistoryClearBefore'];
    final pendingVal = (pendingOp?.prefValue as num?)?.toInt() ?? 0;
    return remoteVal > pendingVal ? remoteVal : pendingVal;
  }

  Set<String> _syncedAudioCollectionIds({
    required String itemType,
    required String itemsKey,
    required String tombstonesKey,
    required String nestedKey,
  }) {
    final ids = <String>{};
    final rows = _remoteState?[itemsKey];
    if (rows is List) {
      for (final row in rows.whereType<Map>()) {
        final nested = row[nestedKey];
        final id = nested is Map
            ? nested['id']?.toString()
            : (row['itemId'] ?? row['id'])?.toString();
        if (id != null && id.isNotEmpty) ids.add(id);
      }
    }
    final tombstones = _remoteState?[tombstonesKey];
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

  Set<String> get audioLikedIds => likedIds(audioLikeType);
  bool isAudioLiked(String trackId) => isLiked(audioLikeType, trackId);

  Future<void> setAudioLiked({
    required String trackId,
    required bool liked,
    Map<String, dynamic>? trackSnapshot,
  }) =>
      setLiked(
        itemType: audioLikeType,
        itemId: trackId,
        liked: liked,
        payloadSnapshot: trackSnapshot,
      );

  Set<String> get audioListenLaterIds => _syncedAudioCollectionIds(
        itemType: audioListenLaterType,
        itemsKey: 'audioListenLater',
        tombstonesKey: 'audioListenLaterTombstones',
        nestedKey: 'track',
      );

  bool isAudioListenLater(String trackId) =>
      trackId.isNotEmpty && audioListenLaterIds.contains(trackId);

  Future<void> setAudioListenLater({
    required String trackId,
    required bool saved,
    Map<String, dynamic>? trackSnapshot,
  }) async {
    if (trackId.isEmpty) return;
    await enqueueWatchItem(
      itemType: audioListenLaterType,
      itemId: trackId,
      payloadJson: trackSnapshot != null ? jsonEncode(trackSnapshot) : null,
      isDeleted: !saved,
    );
    notifyListeners();
  }

  Set<String> get audioSavedSeriesIds => _syncedAudioCollectionIds(
        itemType: audioSavedSeriesType,
        itemsKey: 'audioSavedSeries',
        tombstonesKey: 'audioSavedSeriesTombstones',
        nestedKey: 'series',
      );

  bool isAudioSeriesSaved(String seriesId) =>
      seriesId.isNotEmpty && audioSavedSeriesIds.contains(seriesId);

  Future<void> setAudioSeriesSaved({
    required String seriesId,
    required bool saved,
    Map<String, dynamic>? seriesSnapshot,
  }) async {
    if (seriesId.isEmpty) return;
    await enqueueWatchItem(
      itemType: audioSavedSeriesType,
      itemId: seriesId,
      payloadJson: seriesSnapshot != null ? jsonEncode(seriesSnapshot) : null,
      isDeleted: !saved,
    );
    notifyListeners();
  }

  /// Returns merged audio listening history respecting tombstones and the
  /// monotonic [audioHistoryClearBefore] watermark.
  List<Map<String, dynamic>> audioHistoryItems() {
    final watermark = audioHistoryClearBefore;
    final tombstones = (_remoteState?['audioHistoryTombstones'] as Map?) ?? const {};
    final byId = <String, Map<String, dynamic>>{};

    final rows = _remoteState?['audioHistory'];
    if (rows is List) {
      for (final row in rows.whereType<Map>()) {
        final track = row['track'];
        final id = track is Map
            ? track['id']?.toString()
            : (row['trackId'] ?? row['itemId'] ?? row['id'])?.toString();
        if (id == null || id.isEmpty) continue;
        final playedAt = (row['playedAt'] as num?)?.toInt() ??
            (row['updatedAt'] as num?)?.toInt() ??
            0;
        if (watermark > 0 && playedAt <= watermark) continue;
        final tombTs = (tombstones[id] as num?)?.toInt();
        if (tombTs != null && tombTs >= playedAt) continue;
        byId[id] = Map<String, dynamic>.from(row);
      }
    }

    for (final op in _pendingOps.values) {
      if (op.kind != 'watch_item' || op.itemType != audioHistoryType) continue;
      if (op.isDeleted || (watermark > 0 && op.clientUpdatedAt <= watermark)) {
        byId.remove(op.itemId);
      } else {
        byId[op.itemId] = {
          'trackId': op.itemId,
          'track': _snapshotVideoForOp(op),
          'positionSeconds': op.positionSeconds ?? 0,
          'durationSeconds': op.durationSeconds ?? 0,
          'playedAt': op.clientUpdatedAt,
        };
      }
    }

    final sorted = byId.values.toList()
      ..sort((a, b) {
        final aTs = (a['playedAt'] as num?)?.toInt() ?? 0;
        final bTs = (b['playedAt'] as num?)?.toInt() ?? 0;
        return bTs.compareTo(aTs);
      });
    return sorted;
  }

  /// Merged audio playheads (`trackId -> { positionSeconds, durationSeconds, updatedAt }`).
  Map<String, Map<String, dynamic>> audioPlayheads() {
    final merged = <String, Map<String, dynamic>>{};
    final remote = _remoteState?['audioPlayheads'];
    if (remote is Map) {
      for (final entry in remote.entries) {
        if (entry.value is Map) {
          merged[entry.key.toString()] =
              Map<String, dynamic>.from(entry.value as Map);
        }
      }
    }
    for (final op in _pendingOps.values) {
      if (op.kind != 'watch_item' || op.itemType != audioPlayheadType) continue;
      if (op.isDeleted) {
        merged.remove(op.itemId);
      } else {
        merged[op.itemId] = {
          'positionSeconds': op.positionSeconds ?? 0,
          if ((op.durationSeconds ?? 0) > 0)
            'durationSeconds': op.durationSeconds,
          'updatedAt': op.clientUpdatedAt,
        };
      }
    }
    return merged;
  }

  Future<void> recordAudioHistory({
    required String trackId,
    int positionSeconds = 0,
    int durationSeconds = 0,
    Map<String, dynamic>? trackSnapshot,
  }) async {
    if (trackId.isEmpty) return;
    await enqueueWatchItem(
      itemType: audioHistoryType,
      itemId: trackId,
      positionSeconds: positionSeconds,
      durationSeconds: durationSeconds,
      payloadJson: trackSnapshot != null ? jsonEncode(trackSnapshot) : null,
      isDeleted: false,
    );
  }

  Future<void> removeAudioHistory(String trackId) async {
    if (trackId.isEmpty) return;
    await enqueueWatchItem(
      itemType: audioHistoryType,
      itemId: trackId,
      isDeleted: true,
    );
    notifyListeners();
  }

  /// Advances the monotonic `audioHistoryClearBefore` watermark and removes
  /// cleared entries from the in-memory remote snapshot.
  Future<int> clearAudioHistory({int? clearBeforeMs}) async {
    final candidate = clearBeforeMs ?? nowServerAligned();
    final current = audioHistoryClearBefore;
    final nextWatermark = candidate > current ? candidate : current;
    if (nextWatermark <= current && current > 0) {
      return current;
    }

    final state = _remoteState;
    if (state != null) {
      final nextPrefs = Map<String, dynamic>.from(
        (state['preferences'] as Map?) ?? const {},
      )..['audioHistoryClearBefore'] = nextWatermark;
      final filteredHistory = ((state['audioHistory'] as List?) ?? const [])
          .whereType<Map>()
          .where((row) {
            final playedAt = (row['playedAt'] as num?)?.toInt() ??
                (row['updatedAt'] as num?)?.toInt() ??
                0;
            return playedAt > nextWatermark;
          })
          .map((row) => Map<String, dynamic>.from(row))
          .toList();
      _remoteState = {
        ...state,
        'preferences': nextPrefs,
        'audioHistory': filteredHistory,
      };
      notifyListeners();
    }

    await enqueuePreference('audioHistoryClearBefore', nextWatermark);
    return nextWatermark;
  }

  Future<void> recordAudioPlayhead({
    required String trackId,
    required int positionSeconds,
    int durationSeconds = 0,
  }) async {
    if (trackId.isEmpty) return;
    await enqueueWatchItem(
      itemType: audioPlayheadType,
      itemId: trackId,
      positionSeconds: positionSeconds,
      durationSeconds: durationSeconds,
      isDeleted: false,
    );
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
        'liked_video_ids_v1',
        'liked_video_snapshots_v1',
      ];
      for (final k in exactKeys) {
        await prefs.remove(k);
      }
      final allKeys = prefs.getKeys().toList();
      for (final k in allKeys) {
        if (k.startsWith(_keyPendingPrefix) ||
            k.startsWith('video_playhead_') ||
            k.startsWith('watch_later_v1_') ||
            k.startsWith('playlists_v1_') ||
            k.startsWith('audio_local_store_')) {
          await prefs.remove(k);
        }
      }
    } catch (_) {}
  }

  Future<void> onUserChanged(String? userId) async {
    if (userId == null || userId.isEmpty) {
      _activeUserId = null;
      _authPaused = false;
      _remoteState = null;
      _pendingOps = {};
      _retryTimer?.cancel();
      _retryTimer = null;
      notifyListeners();
      return;
    }

    final changed = _activeUserId != userId;
    _activeUserId = userId;
    _authPaused = false;

    if (changed) {
      final prefs = await SharedPreferences.getInstance();
      _pendingOps = _readPendingMap(prefs, userId);
      _remoteState = null;
      notifyListeners();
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
    unawaited(flushOutbox());
  }

  Future<void> enqueueWatchItem({
    required String itemType,
    required String itemId,
    int positionSeconds = 0,
    int durationSeconds = 0,
    String? payloadJson,
    bool isDeleted = false,
  }) async {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || itemId.isEmpty) return;
    final key = '$itemType:$itemId';
    final op = SyncOp(
      opId: '$key:${DateTime.now().millisecondsSinceEpoch}',
      userId: userId,
      kind: 'watch_item',
      itemType: itemType,
      itemId: itemId,
      positionSeconds: positionSeconds,
      durationSeconds: durationSeconds,
      payloadJson: payloadJson,
      isDeleted: isDeleted,
      clientUpdatedAt: nowServerAligned(),
    );
    await _saveOp(userId, key, op);
    unawaited(flushOutbox());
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
          if (_activeUserId == userId && version == _acknowledgementVersion) {
            _remoteState = data;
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
        _inFlightSync = null;
      }
    }();
    _inFlightSync = future;
    return future;
  }

  Future<void> flushOutbox() {
    final userId = _activeUserId;
    if (userId == null || userId.isEmpty || _authPaused || !_canSync) {
      return Future.value();
    }
    _outboxFlush = _outboxFlush.then((_) async {
      if (_activeUserId != userId || _authPaused || !_canSync) return;
      try {
        await _flushOutbox(userId);
      } catch (error) {
        debugPrint('UserSyncService outbox warning: $error');
        _scheduleRetry();
      }
    });
    return _outboxFlush;
  }

  Future<void> _flushOutbox(String userId) async {
    final prefs = await SharedPreferences.getInstance();
    final currentMap = _readPendingMap(prefs, userId);
    if (currentMap.isEmpty) return;

    final watchOps = <MapEntry<String, SyncOp>>[];
    final prefOps = <MapEntry<String, SyncOp>>[];
    final subOps = <MapEntry<String, SyncOp>>[];
    final playlistOps = <MapEntry<String, SyncOp>>[];

    for (final entry in currentMap.entries) {
      if (entry.value.userId != userId) continue;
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

    if (watchOps.isNotEmpty) {
      try {
        final res = await _dio.post('/api/user/watch-items/batch', data: {
          'items': watchOps
              .map((e) => {
                    'opId': e.value.opId,
                    'itemType': e.value.itemType,
                    'itemId': e.value.itemId,
                    'positionSeconds': e.value.positionSeconds ?? 0,
                    'durationSeconds': e.value.durationSeconds ?? 0,
                    'payloadJson': e.value.payloadJson,
                    'isDeleted': e.value.isDeleted,
                    'clientUpdatedAt': e.value.clientUpdatedAt,
                  })
              .toList(),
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
        for (final entry in watchOps) {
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
          for (final entry in watchOps) {
            keysToRemove.add(entry.key);
          }
        } else {
          shouldRetry = true;
        }
      }
    }

    if (_activeUserId != userId) return;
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

      try {
        final response = await _dio.patch('/api/user/preferences', data: body);
        acknowledgedPreferenceWrite = true;
        if (response.data is Map) {
          acknowledgedPreferences =
              Map<String, dynamic>.from(response.data as Map);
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
              if (payload['mediaType'] != null)
                'mediaType': payload['mediaType'],
              if (payload['mediaId'] != null) 'mediaId': payload['mediaId'],
              if (payload['videoId'] != null) 'videoId': payload['videoId'],
              if (payload['trackId'] != null) 'trackId': payload['trackId'],
              if (payload['snapshot'] != null) 'snapshot': payload['snapshot'],
              'clientUpdatedAt': op.clientUpdatedAt,
            });
            break;
          case 'remove_item':
            final removeId = payload['mediaId'] ?? payload['videoId'] ?? payload['trackId'];
            await _dio.delete(
              '/api/user/playlists/${op.itemId}/items/$removeId',
              queryParameters: {
                if (payload['mediaType'] != null)
                  'mediaType': payload['mediaType'],
                'clientUpdatedAt': op.clientUpdatedAt,
              },
            );
            break;
          case 'reorder':
            await _dio.put(
              '/api/user/playlists/${op.itemId}/items/reorder',
              data: {
                if (payload['items'] != null) 'items': payload['items'],
                if (payload['videoIds'] != null)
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
      _scheduleRetry();
    }
    if (needsRemoteRefresh && _activeUserId == userId && !_authPaused) {
      _scheduleRemoteRefresh(userId);
    }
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

  void _scheduleRetry() {
    if (_retryTimer != null || _authPaused) return;
    final delay = _retryDelayMs;
    _retryDelayMs = (_retryDelayMs * 2).clamp(2000, 60000);
    _retryTimer = Timer(Duration(milliseconds: delay), () {
      _retryTimer = null;
      unawaited(flushOutbox());
    });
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
      // Likes are patched eagerly by setLiked(); re-patching here would
      // replace the rich payload with an id-only placeholder.
      if (op.itemType == likedVideoType ||
          op.itemType == videoLikeType ||
          op.itemType == likedShortType ||
          op.itemType == audioLikeType) {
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
        case audioHistoryType:
        case audioListenLaterType:
        case audioSavedSeriesType:
          final isHistory = op.itemType == audioHistoryType;
          final isSeries = op.itemType == audioSavedSeriesType;
          final itemsKey = isHistory
              ? 'audioHistory'
              : (isSeries ? 'audioSavedSeries' : 'audioListenLater');
          final tombstonesKey = isHistory
              ? 'audioHistoryTombstones'
              : (isSeries
                  ? 'audioSavedSeriesTombstones'
                  : 'audioListenLaterTombstones');
          final nestedKey = isSeries ? 'series' : 'track';
          final rows = (next[itemsKey] as List?)
                  ?.whereType<Map>()
                  .map((row) => Map<String, dynamic>.from(row))
                  .toList() ??
              <Map<String, dynamic>>[];
          rows.removeWhere((row) {
            final nested = row[nestedKey];
            final id = nested is Map
                ? nested['id']?.toString()
                : (row['trackId'] ?? row['itemId'] ?? row['id'])?.toString();
            return id == op.itemId;
          });
          final tombstones = Map<String, dynamic>.from(
            (next[tombstonesKey] as Map?) ?? const {},
          );
          if (op.isDeleted) {
            tombstones[op.itemId] = op.clientUpdatedAt;
          } else {
            tombstones.remove(op.itemId);
            rows.insert(0, {
              if (isHistory) 'trackId': op.itemId,
              nestedKey: _snapshotVideoForOp(op),
              if (isHistory) 'positionSeconds': op.positionSeconds ?? 0,
              if (isHistory) 'durationSeconds': op.durationSeconds ?? 0,
              if (isHistory)
                'playedAt': op.clientUpdatedAt
              else
                'updatedAt': op.clientUpdatedAt,
            });
          }
          next[itemsKey] = rows;
          next[tombstonesKey] = tombstones;
          break;
        case audioPlayheadType:
          final playheads = Map<String, dynamic>.from(
            (next['audioPlayheads'] as Map?) ?? const {},
          );
          if (op.isDeleted) {
            playheads.remove(op.itemId);
          } else {
            playheads[op.itemId] = <String, dynamic>{
              'positionSeconds': op.positionSeconds ?? 0,
              if ((op.durationSeconds ?? 0) > 0)
                'durationSeconds': op.durationSeconds,
              'updatedAt': op.clientUpdatedAt,
            };
          }
          next['audioPlayheads'] = playheads;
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
