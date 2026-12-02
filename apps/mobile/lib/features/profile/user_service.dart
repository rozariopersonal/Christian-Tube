import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/api/api_client.dart';
import '../../core/models/playlist.dart';
import '../../core/models/video.dart';
import '../../core/services/user_sync_service.dart';
import '../audio/models/audio_series.dart';
import '../audio/models/audio_track.dart';
import '../audio/models/user_playlist_model.dart';
import '../audio/services/audio_local_store.dart';
import '../audio/services/audio_playlist_service.dart';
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

  List<Playlist> _playlists = [];
  List<Video> _history = [];
  Map<String, Map<String, dynamic>> _playheads = {};
  List<Map<String, dynamic>> _registeredUsers = [];
  bool _isLoadingUsers = false;

  List<Playlist> get playlists => _playlists;
  List<Video> get history => _history;
  List<Map<String, dynamic>> get registeredUsers => _registeredUsers;
  bool get isLoadingUsers => _isLoadingUsers;

  Future<void> loadLocalHistory() async {
    try {
      final prefs = await SharedPreferences.getInstance();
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
    _syncHistoryAndPlayheadsFromBackend();
  }

  Future<void> _syncHistoryAndPlayheadsFromBackend() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString('auth_token');
      if (token == null || token.isEmpty) return;

      final histRes = await _apiClient.dio.get(
        '/api/user/playback',
        queryParameters: {'mediaType': 'video_history'},
      );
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
      unawaited(WatchLaterService.instance.clearLocalState());
      unawaited(PlaylistService.instance.clearLocalState());
      final hadState = _history.isNotEmpty ||
          _playheads.isNotEmpty ||
          _likedVideoIds.isNotEmpty ||
          _likedVideoSnapshots.isNotEmpty;
      _history = [];
      _playheads = {};
      _likedVideoIds = {};
      _likedVideoSnapshots = {};
      _likedLoaded = true;
      if (hadState) {
        notifyListeners();
      }
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.remove(_likedVideosStorageKey);
        await prefs.remove(_likedVideoSnapshotsStorageKey);
      } catch (_) {}
      return;
    }
    final remote = UserSyncService.instance.remoteState;
    if (remote == null) return;
    final pending = UserSyncService.instance.pendingOps;
    var historyChanged = false;
    var likesChanged = false;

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

    final syncedLikedIds =
        UserSyncService.instance.likedIds(UserSyncService.likedVideoType);
    _likedLoaded = true;
    if (!setEquals(_likedVideoIds, syncedLikedIds)) {
      _likedVideoIds = syncedLikedIds;
      _likedVideoSnapshots.removeWhere((id, _) => !syncedLikedIds.contains(id));
      likesChanged = true;
    }
    for (final item in UserSyncService.instance
        .likedItems(UserSyncService.likedVideoType)) {
      final video = Video.fromJson(item);
      if (video.id.isNotEmpty &&
          video.title.isNotEmpty &&
          !_likedVideoSnapshots.containsKey(video.id)) {
        _likedVideoSnapshots[video.id] = video;
        likesChanged = true;
      }
    }
    if (likesChanged) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setStringList(
          _likedVideosStorageKey,
          _likedVideoIds.toList(),
        );
        await prefs.setString(
          _likedVideoSnapshotsStorageKey,
          jsonEncode(
            _likedVideoSnapshots.map((k, v) => MapEntry(k, v.toJson())),
          ),
        );
      } catch (_) {}
    }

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
    if (historyChanged || likesChanged) {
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
  static const String _likedVideosStorageKey = 'liked_video_ids_v1';
  static const String _likedVideoSnapshotsStorageKey =
      'liked_video_snapshots_v1';
  Set<String> _likedVideoIds = {};
  Map<String, Video> _likedVideoSnapshots = {};
  bool _likedLoaded = false;

  @visibleForTesting
  void resetLikesForTesting() {
    _likedLoaded = false;
    _likedVideoIds = {};
    _likedVideoSnapshots = {};
  }

  Future<void> _ensureLikedLoaded() async {
    if (_likedLoaded) return;
    _likedLoaded = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      var changed = false;
      final list = prefs.getStringList(_likedVideosStorageKey);
      if (list != null) {
        _likedVideoIds = list.toSet();
        changed = true;
      }
      final rawSnapshots = prefs.getString(_likedVideoSnapshotsStorageKey);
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
          _likedVideoSnapshots = loaded;
          changed = true;
        }
      }
      if (UserSyncService.instance.activeUserId != null &&
          UserSyncService.instance.remoteState != null) {
        final syncedIds =
            UserSyncService.instance.likedIds(UserSyncService.likedVideoType);
        if (!setEquals(_likedVideoIds, syncedIds)) {
          _likedVideoIds = syncedIds;
          _likedVideoSnapshots
              .removeWhere((id, _) => !syncedIds.contains(id));
          changed = true;
        }
      }
      if (changed) {
        notifyListeners();
      }
    } catch (_) {}
  }

  Set<String> get likedVideoIds {
    if (!_likedLoaded) {
      unawaited(_ensureLikedLoaded());
    }
    if (UserSyncService.instance.activeUserId != null) {
      final synced =
          UserSyncService.instance.likedIds(UserSyncService.likedVideoType);
      if (UserSyncService.instance.remoteState != null) {
        return synced;
      }
      return {..._likedVideoIds, ...synced};
    }
    return Set<String>.unmodifiable(_likedVideoIds);
  }

  List<Video> getLikedVideoSnapshots() {
    if (!_likedLoaded) {
      unawaited(_ensureLikedLoaded());
    }
    final byId = <String, Video>{};
    if (UserSyncService.instance.activeUserId != null) {
      for (final item in UserSyncService.instance
          .likedItems(UserSyncService.likedVideoType)) {
        final video = Video.fromJson(item);
        if (video.id.isEmpty) continue;
        if (video.title.isNotEmpty) {
          byId[video.id] = video;
        } else {
          final local = _likedVideoSnapshots[video.id];
          if (local != null && local.title.isNotEmpty) {
            byId[video.id] = local;
          }
        }
      }
      if (UserSyncService.instance.remoteState == null) {
        for (final id in likedVideoIds) {
          if (byId.containsKey(id)) continue;
          final local = _likedVideoSnapshots[id];
          if (local != null && local.title.isNotEmpty) {
            byId[id] = local;
          }
        }
      }
    } else {
      for (final id in _likedVideoIds) {
        final local = _likedVideoSnapshots[id];
        if (local != null && local.title.isNotEmpty) {
          byId[id] = local;
        }
      }
    }
    return byId.values.toList(growable: false);
  }

  bool isVideoLiked(String videoId) {
    if (videoId.isEmpty) return false;
    return likedVideoIds.contains(videoId);
  }

  Future<void> setVideoLiked(
    String videoId,
    bool liked, {
    Video? video,
  }) async {
    if (videoId.isEmpty) return;
    await _ensureLikedLoaded();
    if (liked) {
      _likedVideoIds = {..._likedVideoIds, videoId};
      if (video != null) {
        _likedVideoSnapshots = {..._likedVideoSnapshots, videoId: video};
      }
    } else {
      _likedVideoIds = {..._likedVideoIds}..remove(videoId);
      _likedVideoSnapshots = {..._likedVideoSnapshots}..remove(videoId);
    }
    unawaited(
      UserSyncService.instance.setLiked(
        itemType: UserSyncService.videoLikeType,
        itemId: videoId,
        liked: liked,
        payloadSnapshot: video?.toJson(),
      ),
    );
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList(
          _likedVideosStorageKey, _likedVideoIds.toList());
      await prefs.setString(
        _likedVideoSnapshotsStorageKey,
        jsonEncode(
          _likedVideoSnapshots.map((k, v) => MapEntry(k, v.toJson())),
        ),
      );
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // Unified Audio + Video Likes / Listen Later / Playlists / Audio History hooks
  // ---------------------------------------------------------------------------

  bool isAudioTrackLiked(String trackId) =>
      UserSyncService.instance.isAudioLiked(trackId);

  Future<void> setAudioTrackLiked(
    AudioTrack track,
    bool liked,
  ) async {
    if (track.id.isEmpty) return;
    if (liked) {
      await AudioLocalStore.instance.pinTrack(track, AudioPinReason.liked);
    } else {
      await AudioLocalStore.instance.unpinTrack(track.id, AudioPinReason.liked);
    }
    await UserSyncService.instance.setAudioLiked(
      trackId: track.id,
      liked: liked,
      trackSnapshot: track.toJson(),
    );
    notifyListeners();
  }

  bool isAudioListenLater(String trackId) =>
      UserSyncService.instance.isAudioListenLater(trackId);

  Future<void> setAudioListenLater(
    AudioTrack track,
    bool saved,
  ) async {
    if (track.id.isEmpty) return;
    if (saved) {
      await AudioLocalStore.instance.pinTrack(track, AudioPinReason.listenLater);
    } else {
      await AudioLocalStore.instance
          .unpinTrack(track.id, AudioPinReason.listenLater);
    }
    await UserSyncService.instance.setAudioListenLater(
      trackId: track.id,
      saved: saved,
      trackSnapshot: track.toJson(),
    );
    notifyListeners();
  }

  bool isAudioSeriesSaved(String seriesId) =>
      UserSyncService.instance.isAudioSeriesSaved(seriesId);

  Future<void> setAudioSeriesSaved(
    AudioSeries series,
    bool saved,
  ) async {
    if (series.id.isEmpty) return;
    if (saved) {
      await AudioLocalStore.instance.pinSeries(series);
    } else {
      await AudioLocalStore.instance.unpinSeries(series.id);
    }
    await UserSyncService.instance.setAudioSeriesSaved(
      seriesId: series.id,
      saved: saved,
      seriesSnapshot: series.toJson(),
    );
    notifyListeners();
  }

  List<Map<String, dynamic>> get syncedAudioHistory =>
      UserSyncService.instance.audioHistoryItems();

  Future<void> clearAudioHistory() async {
    final watermark = await UserSyncService.instance.clearAudioHistory();
    await AudioLocalStore.instance.clearHistoryBefore(watermark);
    notifyListeners();
  }

  Future<List<UserPlaylistModel>> listUnifiedPlaylists() =>
      AudioPlaylistService.instance.listPlaylists();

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

  /// Fraction watched in `[0.0, 1.0]`, returning `0.0` below 3% or without duration.
  double progressFraction(
    String videoId, {
    String? duration,
    int? durationSeconds,
  }) {
    if (videoId.isEmpty) return 0.0;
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

  /// True when the user has reached the last 10 seconds of the video/short
  /// (or last 1 second for clips <= 10 seconds).
  bool isWatched(
    String videoId, {
    String? duration,
    int? durationSeconds,
  }) {
    if (videoId.isEmpty) return false;
    final entry = _playheads[videoId];
    final pos = (entry?['positionSeconds'] as num?)?.toDouble() ?? 0.0;
    final dur = (durationSeconds != null && durationSeconds > 0)
        ? durationSeconds
        : ((entry?['durationSeconds'] as num?)?.toInt() ??
            parseDurationSeconds(duration));
    if (dur <= 0 || pos <= 0) return false;
    final threshold = dur > 10 ? dur - 10 : dur - 1;
    return pos >= threshold;
  }

  /// Saves the last known playback position in seconds for [videoId].
  Future<void> saveVideoPosition(
    String videoId,
    double seconds, {
    int? durationSeconds,
  }) async {
    if (videoId.isEmpty) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setDouble('$_videoPositionPrefix$videoId', seconds);

      final existingDur =
          (_playheads[videoId]?['durationSeconds'] as num?)?.toInt() ?? 0;
      final resolvedDur = (durationSeconds != null && durationSeconds > 0)
          ? durationSeconds
          : existingDur;

      _playheads[videoId] = {
        'positionSeconds': seconds.round(),
        if (resolvedDur > 0) 'durationSeconds': resolvedDur,
        'updatedAt': DateTime.now().millisecondsSinceEpoch,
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
          positionSeconds: seconds.round(),
          durationSeconds: resolvedDur > 0 ? resolvedDur : 0,
          isDeleted: false,
        ),
      );
    } catch (_) {}
  }

  /// Gets the last known playback position in seconds for [videoId], defaulting to 0.0.
  Future<double> getVideoPosition(String videoId) async {
    if (videoId.isEmpty) return 0.0;
    try {
      final synced =
          (_playheads[videoId]?['positionSeconds'] as num?)?.toDouble();
      if (synced != null && synced > 0) return synced;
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
