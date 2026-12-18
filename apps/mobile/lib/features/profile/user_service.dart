import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/api/api_client.dart';
import '../../core/models/playlist.dart';
import '../../core/models/video.dart';
import '../../core/services/user_sync_service.dart';
import '../playlists/services/playlist_service.dart';
import '../playlists/services/watch_later_service.dart';

class UserService extends ChangeNotifier {
  static final UserService _instance = UserService._internal();
  factory UserService() => _instance;
  UserService._internal() {
    loadLocalHistory();
    UserSyncService.instance.addListener(_onSyncStateChanged);
  }

  final ApiClient _apiClient = ApiClient();
  static const String _historyStorageKey = 'user_watch_history_v1';
  static const String _playheadsStorageKey = 'video_playheads_map_v1';
  static const String _completedVideosKey = 'video_completed_ids_v1';
  static const String _completionTombstonesKey = 'video_completion_resets_v1';

  List<Playlist> _playlists = [];
  List<Video> _history = [];
  Map<String, Map<String, dynamic>> _playheads = {};
  final Set<String> _completedVideoIds = {};
  final Map<String, int> _videoCompletionResets = {};
  List<Map<String, dynamic>> _registeredUsers = [];
  bool _isLoadingUsers = false;
  int _localDataGeneration = 0;
  Future<void>? _playbackSyncInFlight;

  List<Playlist> get playlists => _playlists;
  List<Video> get history => _history;
  List<Map<String, dynamic>> get registeredUsers => _registeredUsers;
  bool get isLoadingUsers => _isLoadingUsers;

  Future<void> loadLocalHistory() async {
    final generation = _localDataGeneration;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (generation != _localDataGeneration) return;
      _completedVideoIds.addAll(prefs.getStringList(_completedVideosKey) ?? []);
      final rawResets = prefs.getString(_completionTombstonesKey);
      if (rawResets != null) {
        final decoded = jsonDecode(rawResets);
        if (decoded is Map<String, dynamic>) {
          _videoCompletionResets.addAll({
            for (final entry in decoded.entries)
              if (entry.value is int) entry.key: entry.value as int,
          });
        }
      }
      final raw = prefs.getString(_historyStorageKey);
      if (raw != null && raw.isNotEmpty) {
        final List<dynamic> list = jsonDecode(raw);
        _history =
            list.map((v) => Video.fromJson(v as Map<String, dynamic>)).toList();
        notifyListeners();
      }
      final rawPlayheads = prefs.getString(_playheadsStorageKey);
      if (rawPlayheads != null && rawPlayheads.isNotEmpty) {
        final decoded = jsonDecode(rawPlayheads) as Map<String, dynamic>;
        _playheads = decoded.map(
          (k, v) => MapEntry(k, Map<String, dynamic>.from(v as Map)),
        );
      }
    } catch (e) {
      debugPrint('Error loading local watch history: $e');
    }
    // Non-blocking background sync from backend
    final sync = _syncHistoryAndPlayheadsFromBackend(generation);
    _playbackSyncInFlight = sync;
    unawaited(sync.whenComplete(() {
      if (identical(_playbackSyncInFlight, sync)) {
        _playbackSyncInFlight = null;
      }
    }));
  }

  Future<void> clearPlaybackDataForSignOut() async {
    _localDataGeneration++;
    try {
      await _playbackSyncInFlight;
    } catch (_) {}
    _history = [];
    _playheads = {};
    _completedVideoIds.clear();
    _videoCompletionResets.clear();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_historyStorageKey);
      await prefs.remove(_playheadsStorageKey);
      await prefs.remove(_completedVideosKey);
      await prefs.remove(_completionTombstonesKey);
      for (final key in prefs.getKeys().where(
        (key) => key.startsWith(_videoPositionPrefix),
      )) {
        await prefs.remove(key);
      }
    } catch (_) {}
    notifyListeners();
  }

  Future<void> _syncHistoryAndPlayheadsFromBackend(int generation) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('auth_token');
      if (token == null || token.isEmpty) return;

      final histRes = await _apiClient.dio.get(
        '/api/user/playback',
        queryParameters: {'mediaType': 'video_history'},
      );
      if (generation != _localDataGeneration) return;
      if (histRes.statusCode == 200 && histRes.data is Map) {
        final payloadJson = (histRes.data as Map)['payloadJson'] as String?;
        if (payloadJson != null && payloadJson.isNotEmpty) {
          final List<dynamic> remoteList = jsonDecode(payloadJson);
          final existingIds = _history.map((v) => v.id).toSet();
          final merged = [..._history];
          for (final item in remoteList) {
            if (item is Map<String, dynamic>) {
              final videoMap = item['video'] is Map<String, dynamic>
                  ? item['video'] as Map<String, dynamic>
                  : item;
              final video = Video.fromJson(videoMap);
              if (video.id.isNotEmpty && !existingIds.contains(video.id)) {
                existingIds.add(video.id);
                merged.add(video);
              }
            }
          }
          _history = merged.take(100).toList();
          await prefs.setString(
            _historyStorageKey,
            jsonEncode(_history.map((v) => v.toJson()).toList()),
          );
          notifyListeners();
        }
      }

      final phRes = await _apiClient.dio.get(
        '/api/user/playback',
        queryParameters: {'mediaType': 'video_playheads'},
      );
      if (generation != _localDataGeneration) return;
      if (phRes.statusCode == 200 && phRes.data is Map) {
        final payloadJson = (phRes.data as Map)['payloadJson'] as String?;
        if (payloadJson != null && payloadJson.isNotEmpty) {
          final decoded = jsonDecode(payloadJson) as Map<String, dynamic>;
          for (final entry in decoded.entries) {
            if (entry.value is Map) {
              final remoteMap = Map<String, dynamic>.from(entry.value as Map);
              final remoteUpdated =
                  (remoteMap['updatedAt'] as num?)?.toInt() ?? 0;
              final localUpdated =
                  (_playheads[entry.key]?['updatedAt'] as num?)?.toInt() ?? 0;
              if (remoteUpdated > localUpdated) {
                _playheads[entry.key] = remoteMap;
              }
            }
          }
          await prefs.setString(_playheadsStorageKey, jsonEncode(_playheads));
        }
      }
    } catch (_) {
      // Non-critical offline fallback
    }
  }

  Future<void> _onSyncStateChanged() async {
    if (UserSyncService.instance.activeUserId == null) {
      _localDataGeneration++;
      unawaited(WatchLaterService.instance.clearLocalState());
      unawaited(PlaylistService.instance.clearLocalState());
      final hadState = _history.isNotEmpty ||
          _playheads.isNotEmpty ||
          _completedVideoIds.isNotEmpty ||
          _favouriteVideoIds.isNotEmpty ||
          _favouriteVideoSnapshots.isNotEmpty;
      _history = [];
      _playheads = {};
      _completedVideoIds.clear();
      _videoCompletionResets.clear();
      _favouriteVideoIds = {};
      _favouriteVideoSnapshots = {};
      _favouriteLoaded = true;
      if (hadState) {
        notifyListeners();
      }
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.remove(_completedVideosKey);
        await prefs.remove(_completionTombstonesKey);
        await prefs.remove(_favouriteVideosStorageKey);
        await prefs.remove(_favouriteVideoSnapshotsStorageKey);
      } catch (_) {}
      return;
    }
    final remote = UserSyncService.instance.remoteState;
    if (remote == null) return;
    final pending = UserSyncService.instance.pendingOps;
    var historyChanged = false;
    var favouritesChanged = false;

    final remoteHistory = remote['videoHistory'];
    if (remoteHistory is List) {
      final tombstones = (remote['videoHistoryTombstones'] as Map?) ?? {};
      final existingIds = _history.map((v) => v.id).toSet();
      final next = _history.where((v) {
        final op = pending['video_history:${v.id}'];
        if (op?.isDeleted == true) return false;
        if (tombstones.containsKey(v.id) && op == null) return false;
        return true;
      }).toList();
      final nextIds = next.map((v) => v.id).toSet();
      for (final item in remoteHistory.whereType<Map>()) {
        final videoMap = item['video'] is Map
            ? Map<String, dynamic>.from(item['video'] as Map)
            : Map<String, dynamic>.from(item);
        final video = Video.fromJson(videoMap);
        final op = pending['video_history:${video.id}'];
        if (video.id.isNotEmpty &&
            op?.isDeleted != true &&
            !nextIds.contains(video.id)) {
          nextIds.add(video.id);
          next.add(video);
          historyChanged = true;
        }
      }
      if (next.length != existingIds.length || historyChanged) {
        _history = next.take(100).toList();
        historyChanged = true;
      }
    }

    final syncedFavouriteIds = UserSyncService.instance
        .favouriteIds(UserSyncService.favouriteVideoType);
    _favouriteLoaded = true;
    if (!setEquals(_favouriteVideoIds, syncedFavouriteIds)) {
      _favouriteVideoIds = syncedFavouriteIds;
      _favouriteVideoSnapshots
          .removeWhere((id, _) => !syncedFavouriteIds.contains(id));
      favouritesChanged = true;
    }
    for (final item in UserSyncService.instance
        .favouriteItems(UserSyncService.favouriteVideoType)) {
      final video = Video.fromJson(item);
      if (video.id.isNotEmpty &&
          video.title.isNotEmpty &&
          !_favouriteVideoSnapshots.containsKey(video.id)) {
        _favouriteVideoSnapshots[video.id] = video;
        favouritesChanged = true;
      }
    }
    if (favouritesChanged) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setStringList(
          _favouriteVideosStorageKey,
          _favouriteVideoIds.toList(),
        );
        await prefs.setString(
          _favouriteVideoSnapshotsStorageKey,
          jsonEncode(
            _favouriteVideoSnapshots.map((k, v) => MapEntry(k, v.toJson())),
          ),
        );
      } catch (_) {}
    }

    final remoteCompleted = remote['videoCompletedIds'];
    var completionChanged = false;
    final completionTombstones = remote['videoCompletionTombstones'];
    if (completionTombstones is Map) {
      for (final id in completionTombstones.keys.whereType<String>()) {
        final resetAt = (completionTombstones[id] as num?)?.toInt() ?? 0;
        final pendingCompletion = pending['video_completion:$id'];
        if (resetAt > (_videoCompletionResets[id] ?? 0) &&
            (pendingCompletion?.clientUpdatedAt ?? 0) <= resetAt) {
          _videoCompletionResets[id] = resetAt;
          _completedVideoIds.remove(id);
          completionChanged = true;
        }
      }
    }
    if (remoteCompleted is List) {
      for (final id in remoteCompleted.whereType<String>()) {
        final completionTimes = remote['videoCompletionTimes'];
        final completedAt = completionTimes is Map
            ? (completionTimes[id] as num?)?.toInt() ?? 0
            : 0;
        if (pending['video_completion:$id']?.isDeleted != true &&
            (!_videoCompletionResets.containsKey(id) ||
                completedAt > _videoCompletionResets[id]!)) {
          completionChanged = _completedVideoIds.add(id) || completionChanged;
        }
      }
    }
    if (completionChanged) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setStringList(
          _completedVideosKey,
          _completedVideoIds.toList(),
        );
        await prefs.setString(
          _completionTombstonesKey,
          jsonEncode(_videoCompletionResets),
        );
      } catch (_) {}
    }
    var playheadsChanged = false;
    final remotePlayheads = remote['videoPlayheads'];
    if (remotePlayheads is Map) {
      for (final entry in remotePlayheads.entries) {
        final vid = entry.key.toString();
        if (entry.value is Map && !pending.containsKey('video_playhead:$vid')) {
          final map = Map<String, dynamic>.from(entry.value as Map);
          final remoteUpdated = (map['updatedAt'] as num?)?.toInt() ?? 0;
          final localUpdated =
              (_playheads[vid]?['updatedAt'] as num?)?.toInt() ?? 0;
          if (remoteUpdated >= localUpdated) {
            _playheads[vid] = map;
            playheadsChanged = true;
          }
        }
      }
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(_playheadsStorageKey, jsonEncode(_playheads));
      } catch (_) {}
    }

    if (historyChanged) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(
          _historyStorageKey,
          jsonEncode(_history.map((v) => v.toJson()).toList()),
        );
      } catch (_) {}
    }
    if (historyChanged ||
        favouritesChanged ||
        completionChanged ||
        playheadsChanged) {
      notifyListeners();
    }
  }

  Future<void> _persistHistoryItemToSync(Video video,
      {bool isDeleted = false}) async {
    await UserSyncService.instance.enqueueWatchItem(
      itemType: 'video_history',
      itemId: video.id,
      positionSeconds:
          (_playheads[video.id]?['positionSeconds'] as num?)?.toInt() ?? 0,
      durationSeconds:
          (_playheads[video.id]?['durationSeconds'] as num?)?.toInt() ?? 0,
      payloadJson: isDeleted ? null : jsonEncode(video.toJson()),
      isDeleted: isDeleted,
    );
  }

  Future<void> addToHistory(Video video) async {
    // Remove if already present so it moves to index 0 (most recent)
    _history.removeWhere((v) => v.id == video.id);
    _history.insert(0, video);

    // Limit history to 100 entries
    if (_history.length > 100) {
      _history = _history.sublist(0, 100);
    }

    notifyListeners();

    // 1. Save to local storage
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = jsonEncode(_history.map((v) => v.toJson()).toList());
      await prefs.setString(_historyStorageKey, raw);
    } catch (e) {
      debugPrint('Error persisting watch history: $e');
    }

    // 2. Enqueue atomic sync op
    await _persistHistoryItemToSync(video, isDeleted: false);
  }

  Future<void> removeFromHistory(String videoId) async {
    Video? removed;
    for (final video in _history) {
      if (video.id == videoId) {
        removed = video;
        break;
      }
    }
    _history.removeWhere((v) => v.id == videoId);
    notifyListeners();

    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = jsonEncode(_history.map((v) => v.toJson()).toList());
      await prefs.setString(_historyStorageKey, raw);
    } catch (e) {
      debugPrint('Error updating watch history: $e');
    }

    await UserSyncService.instance.enqueueWatchItem(
      itemType: 'video_history',
      itemId: videoId,
      payloadJson: removed != null ? jsonEncode(removed.toJson()) : null,
      isDeleted: true,
    );
  }

  Future<void> clearHistory() async {
    final removedVideos = List<Video>.from(_history);
    _history.clear();
    notifyListeners();

    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_historyStorageKey);
    } catch (e) {
      debugPrint('Error clearing watch history: $e');
    }

    for (final video in removedVideos) {
      if (video.id.isEmpty) continue;
      await UserSyncService.instance.enqueueWatchItem(
        itemType: 'video_history',
        itemId: video.id,
        payloadJson: jsonEncode(video.toJson()),
        isDeleted: true,
      );
    }
  }

  Future<void> fetchUserData() async {
    try {
      final resPlaylists = await _apiClient.dio.get('/user/playlists');
      if (resPlaylists.statusCode == 200 && resPlaylists.data != null) {
        final dynamic raw = resPlaylists.data;
        final List<dynamic> list = raw is List ? raw : raw['playlists'] ?? [];
        _playlists = list.map((p) => Playlist.fromJson(p)).toList();
      }
    } catch (_) {}

    try {
      final resHistory = await _apiClient.dio.get('/user/history');
      if (resHistory.statusCode == 200 && resHistory.data != null) {
        final dynamic raw = resHistory.data;
        final List<dynamic> list = raw is List ? raw : raw['history'] ?? [];
        if (list.isNotEmpty) {
          final remoteHistory = list.map((v) => Video.fromJson(v)).toList();
          // Merge remote history without duplicating
          final ids = _history.map((v) => v.id).toSet();
          for (final v in remoteHistory) {
            if (!ids.contains(v.id)) {
              _history.add(v);
            }
          }
        }
      }
    } catch (_) {}

    notifyListeners();
  }

  Future<void> fetchRegisteredUsers([String? search]) async {
    _isLoadingUsers = true;
    notifyListeners();

    try {
      final Map<String, dynamic> params = {};
      if (search != null && search.trim().isNotEmpty) {
        params['search'] = search.trim();
      }

      final res = await _apiClient.dio.get('/users', queryParameters: params);
      if (res.statusCode == 200 && res.data != null) {
        final List<dynamic> list = res.data is List ? res.data : [];
        _registeredUsers = list.whereType<Map<String, dynamic>>().toList();
      }
    } catch (e) {
      debugPrint('Error fetching registered users: $e');
    } finally {
      _isLoadingUsers = false;
      notifyListeners();
    }
  }

  Future<bool> toggleBlockUser(String userId) async {
    try {
      final res = await _apiClient.dio.post('/users/$userId/toggle-block');
      if (res.statusCode == 200 || res.statusCode == 201) {
        final updatedUser = res.data;
        final idx = _registeredUsers.indexWhere((u) => u['id'] == userId);
        if (idx != -1) {
          _registeredUsers[idx] = updatedUser;
          notifyListeners();
        }
        return true;
      }
    } catch (e) {
      debugPrint('Error toggling block user: $e');
    }
    return false;
  }

  Future<bool> createPlaylist(String title, String? description) async {
    try {
      final response = await _apiClient.dio.post(
        '/user/playlists',
        data: {'title': title, 'description': description},
      );
      if (response.statusCode == 200 || response.statusCode == 201) {
        final newPlaylist = Playlist.fromJson(response.data);
        _playlists.add(newPlaylist);
        notifyListeners();
        return true;
      }
    } catch (_) {}
    return false;
  }

  static const String _videoPositionPrefix = 'video_playhead_';
  static const String _favouriteVideosStorageKey = 'favourite_video_ids_v1';
  static const String _favouriteVideoSnapshotsStorageKey =
      'favourite_video_snapshots_v1';
  Set<String> _favouriteVideoIds = {};
  Map<String, Video> _favouriteVideoSnapshots = {};
  bool _favouriteLoaded = false;

  @visibleForTesting
  void resetFavouriteForTesting() {
    _favouriteLoaded = false;
    _favouriteVideoIds = {};
    _favouriteVideoSnapshots = {};
  }

  Future<void> _ensureFavouriteLoaded() async {
    if (_favouriteLoaded) return;
    _favouriteLoaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      var changed = false;
      final list = prefs.getStringList(_favouriteVideosStorageKey);
      if (list != null) {
        _favouriteVideoIds = list.toSet();
        changed = true;
      }
      final rawSnapshots = prefs.getString(_favouriteVideoSnapshotsStorageKey);
      if (rawSnapshots != null && rawSnapshots.isNotEmpty) {
        final decoded = jsonDecode(rawSnapshots);
        if (decoded is Map) {
          final loaded = <String, Video>{};
          for (final entry in decoded.entries) {
            if (entry.value is Map) {
              final map = Map<String, dynamic>.from(entry.value as Map);
              map.putIfAbsent('id', () => entry.key.toString());
              final video = Video.fromJson(map);
              if (video.id.isNotEmpty) {
                loaded[video.id] = video;
              }
            }
          }
          _favouriteVideoSnapshots = loaded;
          changed = true;
        }
      }
      if (UserSyncService.instance.activeUserId != null &&
          UserSyncService.instance.remoteState != null) {
        final syncedIds = UserSyncService.instance
            .favouriteIds(UserSyncService.favouriteVideoType);
        if (!setEquals(_favouriteVideoIds, syncedIds)) {
          _favouriteVideoIds = syncedIds;
          _favouriteVideoSnapshots
              .removeWhere((id, _) => !syncedIds.contains(id));
          changed = true;
        }
      }
      if (changed) {
        notifyListeners();
      }
    } catch (_) {}
  }

  Set<String> get favouriteVideoIds {
    if (!_favouriteLoaded) {
      unawaited(_ensureFavouriteLoaded());
    }
    if (UserSyncService.instance.activeUserId != null) {
      final synced = UserSyncService.instance
          .favouriteIds(UserSyncService.favouriteVideoType);
      if (UserSyncService.instance.remoteState != null) {
        return synced;
      }
      return {..._favouriteVideoIds, ...synced};
    }
    return Set<String>.unmodifiable(_favouriteVideoIds);
  }

  List<Video> getFavouriteVideoSnapshots() {
    if (!_favouriteLoaded) {
      unawaited(_ensureFavouriteLoaded());
    }
    final byId = <String, Video>{};
    if (UserSyncService.instance.activeUserId != null) {
      for (final item in UserSyncService.instance
          .favouriteItems(UserSyncService.favouriteVideoType)) {
        final video = Video.fromJson(item);
        if (video.id.isEmpty) continue;
        if (video.title.isNotEmpty) {
          byId[video.id] = video;
        } else {
          final local = _favouriteVideoSnapshots[video.id];
          if (local != null && local.title.isNotEmpty) {
            byId[video.id] = local;
          }
        }
      }
      if (UserSyncService.instance.remoteState == null) {
        for (final id in favouriteVideoIds) {
          if (byId.containsKey(id)) continue;
          final local = _favouriteVideoSnapshots[id];
          if (local != null && local.title.isNotEmpty) {
            byId[id] = local;
          }
        }
      }
    } else {
      for (final id in _favouriteVideoIds) {
        final local = _favouriteVideoSnapshots[id];
        if (local != null && local.title.isNotEmpty) {
          byId[id] = local;
        }
      }
    }
    return byId.values.toList(growable: false);
  }

  bool isVideoFavourite(String videoId) {
    if (videoId.isEmpty) return false;
    return favouriteVideoIds.contains(videoId);
  }

  Future<void> setVideoFavourite(
    String videoId,
    bool favourite, {
    Video? video,
  }) async {
    if (videoId.isEmpty) return;
    await _ensureFavouriteLoaded();
    if (favourite) {
      _favouriteVideoIds = {..._favouriteVideoIds, videoId};
      if (video != null) {
        _favouriteVideoSnapshots = {
          ..._favouriteVideoSnapshots,
          videoId: video
        };
      }
    } else {
      _favouriteVideoIds = {..._favouriteVideoIds}..remove(videoId);
      _favouriteVideoSnapshots = {..._favouriteVideoSnapshots}..remove(videoId);
    }
    unawaited(
      UserSyncService.instance.setFavourite(
        itemType: UserSyncService.favouriteVideoType,
        itemId: videoId,
        favourite: favourite,
      ),
    );
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(
          _favouriteVideosStorageKey, _favouriteVideoIds.toList());
      await prefs.setString(
        _favouriteVideoSnapshotsStorageKey,
        jsonEncode(
          _favouriteVideoSnapshots.map((k, v) => MapEntry(k, v.toJson())),
        ),
      );
    } catch (_) {}
  }

  /// Parses a formatted duration (`MM:SS` or `HH:MM:SS`) into total seconds.
  static int parseDurationSeconds(String? duration) {
    if (duration == null || duration.isEmpty) return 0;
    final parts = duration.trim().split(':').map(int.tryParse).toList();
    if (parts.any((p) => p == null)) return 0;
    if (parts.length == 2) {
      return parts[0]! * 60 + parts[1]!;
    }
    if (parts.length == 3) {
      return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
    }
    return 0;
  }

  bool _playheadClearedByReset(String videoId) {
    final reset = _videoCompletionResets[videoId] ?? 0;
    final updated =
        (_playheads[videoId]?['updatedAt'] as num?)?.toInt() ?? 0;
    return reset > 0 && updated <= reset;
  }

  /// Fraction watched in `[0.0, 1.0]`, returning `0.0` below 3% or without duration.
  double progressFraction(
    String videoId, {
    String? duration,
    int? durationSeconds,
  }) {
    if (videoId.isEmpty || _playheadClearedByReset(videoId)) return 0.0;
    final entry = _playheads[videoId];
    final pos = (entry?['positionSeconds'] as num?)?.toDouble() ?? 0.0;
    final dur = (durationSeconds != null && durationSeconds > 0)
        ? durationSeconds
        : ((entry?['durationSeconds'] as num?)?.toInt() ??
            parseDurationSeconds(duration));
    if (dur <= 0 || pos <= 0) return 0.0;
    final ratio = pos / dur;
    if (ratio < 0.03) return 0.0;
    return ratio.clamp(0.0, 1.0);
  }

  int videoPlaybackDurationSeconds(String videoId) =>
      (_playheads[videoId]?['durationSeconds'] as num?)?.toInt() ?? 0;

  int _effectiveVideoDuration(String videoId, String? duration, int? seconds) {
    if (seconds != null && seconds > 0) return seconds;
    final saved = videoPlaybackDurationSeconds(videoId);
    return saved > 0 ? saved : parseDurationSeconds(duration);
  }

  static bool _reachedVideoEnd(double position, int duration) =>
      duration > 0 &&
      position > 0 &&
      position >= (duration > 10 ? duration - 10 : duration - 1);

  /// Completion survives replays. Legacy terminal playheads still count.
  bool isWatched(String videoId, {String? duration, int? durationSeconds}) {
    if (videoId.isEmpty) return false;
    final position = (_playheads[videoId]?['positionSeconds'] as num?)
            ?.toDouble() ??
        0.0;
    return _completedVideoIds.contains(videoId) ||
        (!_playheadClearedByReset(videoId) &&
            _reachedVideoEnd(
              position,
              _effectiveVideoDuration(videoId, duration, durationSeconds),
            ));
  }

  /// Current partial playback is independent of historical completion.
  bool isVideoInProgress(
    String videoId, {
    String? duration,
    int? durationSeconds,
  }) {
    final position = (_playheads[videoId]?['positionSeconds'] as num?)
            ?.toDouble() ??
        0.0;
    return !_playheadClearedByReset(videoId) &&
        position > 5 &&
        !_reachedVideoEnd(
          position,
          _effectiveVideoDuration(videoId, duration, durationSeconds),
        );
  }

  Future<void> _persistVideoCompletion(String videoId) async {
    if (videoId.isEmpty || !_completedVideoIds.add(videoId)) return;
    final generation = _localDataGeneration;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      if (generation != _localDataGeneration) return;
      await prefs.setStringList(_completedVideosKey, _completedVideoIds.toList());
    } catch (_) {}
    if (generation != _localDataGeneration) return;
    await UserSyncService.instance.enqueueWatchItem(
      itemType: 'video_completion',
      itemId: videoId,
    );
  }

  Future<void> markVideoCompleted(String videoId) async {
    if (videoId.isEmpty) return;
    final generation = _localDataGeneration;
    await _persistVideoCompletion(videoId);
    if (generation != _localDataGeneration) return;
    final duration = videoPlaybackDurationSeconds(videoId);
    await saveVideoPosition(
      videoId,
      duration.toDouble(),
      durationSeconds: duration,
    );
  }

  /// Saves the last known playback position in seconds for [videoId].
  Future<void> saveVideoPosition(
    String videoId,
    double seconds, {
    int? durationSeconds,
  }) async {
    if (videoId.isEmpty || !seconds.isFinite) return;
    final generation = _localDataGeneration;
    final wasWatched = isWatched(videoId, durationSeconds: durationSeconds);
    try {
      final prefs = await SharedPreferences.getInstance();
      if (generation != _localDataGeneration) return;
      final position = seconds < 0 ? 0.0 : seconds;
      await prefs.setDouble('$_videoPositionPrefix$videoId', position);
      if (generation != _localDataGeneration) return;

      final existingDur =
          (_playheads[videoId]?['durationSeconds'] as num?)?.toInt() ?? 0;
      final resolvedDur = (durationSeconds != null && durationSeconds > 0)
          ? durationSeconds
          : existingDur;

      if (wasWatched || _reachedVideoEnd(position, resolvedDur)) {
        unawaited(_persistVideoCompletion(videoId));
      }
      _playheads[videoId] = {
        'positionSeconds': position.round(),
        if (resolvedDur > 0) 'durationSeconds': resolvedDur,
        'updatedAt': UserSyncService.instance.nowServerAligned(),
      };
      if (_playheads.length > 200) {
        final sorted = _playheads.entries.toList()
          ..sort((a, b) => ((b.value['updatedAt'] as num?)?.toInt() ?? 0)
              .compareTo((a.value['updatedAt'] as num?)?.toInt() ?? 0));
        _playheads = Map.fromEntries(sorted.take(200));
      }
      notifyListeners();
      await prefs.setString(_playheadsStorageKey, jsonEncode(_playheads));

      unawaited(
        UserSyncService.instance.enqueueWatchItem(
          itemType: 'video_playhead',
          itemId: videoId,
          positionSeconds: position.round(),
          durationSeconds: resolvedDur > 0 ? resolvedDur : 0,
          isDeleted: false,
        ),
      );
    } catch (_) {}
  }

  /// Gets the last known playback position in seconds for [videoId], defaulting to 0.0.
  Future<double> getVideoPosition(String videoId) async {
    if (videoId.isEmpty || _playheadClearedByReset(videoId)) return 0.0;
    try {
      final synced =
          (_playheads[videoId]?['positionSeconds'] as num?)?.toDouble();
      if (synced != null) return synced;
      final prefs = await SharedPreferences.getInstance();
      return prefs.getDouble('$_videoPositionPrefix$videoId') ?? 0.0;
    } catch (_) {
      return 0.0;
    }
  }

  Future<bool> removeUser(String userId) async {
    try {
      final res = await _apiClient.dio.delete('/users/$userId');
      if (res.statusCode == 200 || res.statusCode == 204) {
        _registeredUsers.removeWhere((u) => u['id'] == userId);
        notifyListeners();
        return true;
      }
    } catch (e) {
      debugPrint('Error removing user: $e');
    }
    return false;
  }
}
