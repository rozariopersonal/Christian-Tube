import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';

/// Reasons a track snapshot is pinned in [AudioLocalStore] independently of
/// catalog cache eviction.
enum AudioPinReason {
  download,
  liked,
  listenLater,
  activeQueue,
  history,
}

/// Single listening history entry persisted in [AudioLocalStore] (up to 200).
@immutable
class AudioHistoryEntry {
  final String trackId;
  final AudioTrack? trackSnapshot;
  final int positionSeconds;
  final int durationSeconds;
  final int playedAtMs;
  final bool completed;

  const AudioHistoryEntry({
    required this.trackId,
    this.trackSnapshot,
    this.positionSeconds = 0,
    this.durationSeconds = 0,
    required this.playedAtMs,
    this.completed = false,
  });

  factory AudioHistoryEntry.fromJson(Map<String, dynamic> json) {
    final rawSnapshot = json['trackSnapshot'];
    return AudioHistoryEntry(
      trackId: json['trackId'] as String? ?? '',
      trackSnapshot: rawSnapshot is Map
          ? AudioTrack.fromJson(Map<String, dynamic>.from(rawSnapshot))
          : null,
      positionSeconds: (json['positionSeconds'] as num?)?.toInt() ?? 0,
      durationSeconds: (json['durationSeconds'] as num?)?.toInt() ?? 0,
      playedAtMs: (json['playedAtMs'] as num?)?.toInt() ?? 0,
      completed: json['completed'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'trackId': trackId,
        if (trackSnapshot != null) 'trackSnapshot': trackSnapshot!.toJson(),
        'positionSeconds': positionSeconds,
        'durationSeconds': durationSeconds,
        'playedAtMs': playedAtMs,
        'completed': completed,
      };
}

/// Persisted active queue snapshot.
@immutable
class PinnedActiveQueue {
  final List<AudioTrack> tracks;
  final int queueIndex;
  final String? currentTrackId;
  final int updatedAtMs;

  const PinnedActiveQueue({
    required this.tracks,
    this.queueIndex = 0,
    this.currentTrackId,
    required this.updatedAtMs,
  });
}

/// Web-safe pinned local store for Audio v2.
///
/// Persists pinned `TrackSnapshot` and `SeriesSnapshot` JSON in
/// `SharedPreferences` for downloads, liked/saved items, active queues, and up
/// to [maxHistoryEntries] (200) listening history entries — completely
/// independent of catalog cache eviction.
///
/// Also persists the dismissed-session marker (`isSessionDismissed`) and
/// `markAsPlayed` overrides.
class AudioLocalStore {
  static final AudioLocalStore instance = AudioLocalStore._internal();
  factory AudioLocalStore() => instance;

  AudioLocalStore._internal();

  @visibleForTesting
  AudioLocalStore.forTesting();

  static const int maxHistoryEntries = 200;

  static const String _keyTrackSnapshots = 'audio_local_store_track_snapshots_v2';
  static const String _keySeriesSnapshots = 'audio_local_store_series_snapshots_v2';
  static const String _keyPinIndex = 'audio_local_store_pin_index_v2';
  static const String _keyHistory = 'audio_local_store_history_v2';
  static const String _keyActiveQueue = 'audio_local_store_active_queue_v2';
  static const String _keySessionDismissed = 'audio_local_store_session_dismissed_v2';
  static const String _keyMarkAsPlayed = 'audio_local_store_mark_as_played_v2';

  Future<Map<String, Map<String, dynamic>>> _readJsonMap(
    SharedPreferences prefs,
    String key,
  ) async {
    final raw = prefs.getString(key);
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        return decoded.map(
          (k, v) => MapEntry(
            k.toString(),
            v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{},
          ),
        );
      }
    } catch (_) {}
    return {};
  }

  Future<Map<String, Set<String>>> _readPinIndex(SharedPreferences prefs) async {
    final raw = prefs.getString(_keyPinIndex);
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        return decoded.map(
          (k, v) => MapEntry(
            k.toString(),
            v is List ? v.map((e) => e.toString()).toSet() : <String>{},
          ),
        );
      }
    } catch (_) {}
    return {};
  }

  Future<void> _writePinIndex(
    SharedPreferences prefs,
    Map<String, Set<String>> index,
  ) async {
    final serialized = index.map((k, v) => MapEntry(k, v.toList()));
    await prefs.setString(_keyPinIndex, jsonEncode(serialized));
  }

  /// Pins a [track] snapshot under [reason] so it survives catalog cache
  /// eviction.
  Future<void> pinTrack(AudioTrack track, AudioPinReason reason) async {
    if (track.id.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
    snapshots[track.id] = track.toJson();
    await prefs.setString(_keyTrackSnapshots, jsonEncode(snapshots));

    final index = await _readPinIndex(prefs);
    final reasons = index.putIfAbsent(track.id, () => <String>{});
    reasons.add(reason.name);
    await _writePinIndex(prefs, index);
  }

  /// Unpins [trackId] from [reason]. Only removes the underlying snapshot when
  /// no other pin reason references it.
  Future<void> unpinTrack(String trackId, AudioPinReason reason) async {
    if (trackId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final index = await _readPinIndex(prefs);
    final reasons = index[trackId];
    if (reasons == null) return;
    reasons.remove(reason.name);
    if (reasons.isEmpty) {
      index.remove(trackId);
      final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
      snapshots.remove(trackId);
      await prefs.setString(_keyTrackSnapshots, jsonEncode(snapshots));
    }
    await _writePinIndex(prefs, index);
  }

  /// Reads a pinned [AudioTrack] snapshot by ID, or `null` if not pinned.
  Future<AudioTrack?> getTrackSnapshot(String trackId) async {
    if (trackId.isEmpty) return null;
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
    final raw = snapshots[trackId];
    if (raw == null || raw.isEmpty) return null;
    try {
      return AudioTrack.fromJson(raw);
    } catch (_) {
      return null;
    }
  }

  /// Returns all pinned tracks for a given [reason].
  Future<List<AudioTrack>> getPinnedTracks(AudioPinReason reason) async {
    final prefs = await SharedPreferences.getInstance();
    final index = await _readPinIndex(prefs);
    final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
    final result = <AudioTrack>[];
    for (final entry in index.entries) {
      if (!entry.value.contains(reason.name)) continue;
      final raw = snapshots[entry.key];
      if (raw == null || raw.isEmpty) continue;
      try {
        result.add(AudioTrack.fromJson(raw));
      } catch (_) {}
    }
    return result;
  }

  /// Pins a [series] snapshot (e.g. saved series) so it survives catalog cache
  /// eviction.
  Future<void> pinSeries(AudioSeries series) async {
    if (series.id.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keySeriesSnapshots);
    snapshots[series.id] = series.toJson();
    await prefs.setString(_keySeriesSnapshots, jsonEncode(snapshots));
  }

  /// Unpins a saved series snapshot.
  Future<void> unpinSeries(String seriesId) async {
    if (seriesId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keySeriesSnapshots);
    snapshots.remove(seriesId);
    await prefs.setString(_keySeriesSnapshots, jsonEncode(snapshots));
  }

  /// Reads a pinned [AudioSeries] snapshot by ID, or `null` if not pinned.
  Future<AudioSeries?> getSeriesSnapshot(String seriesId) async {
    if (seriesId.isEmpty) return null;
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keySeriesSnapshots);
    final raw = snapshots[seriesId];
    if (raw == null || raw.isEmpty) return null;
    try {
      return AudioSeries.fromJson(raw);
    } catch (_) {
      return null;
    }
  }

  /// Returns all pinned series snapshots.
  Future<List<AudioSeries>> getPinnedSeries() async {
    final prefs = await SharedPreferences.getInstance();
    final snapshots = await _readJsonMap(prefs, _keySeriesSnapshots);
    final list = <AudioSeries>[];
    for (final raw in snapshots.values) {
      if (raw.isEmpty) continue;
      try {
        list.add(AudioSeries.fromJson(raw));
      } catch (_) {}
    }
    return list;
  }

  /// Persists the active playback queue and pins every track in it.
  Future<void> saveActiveQueue(
    List<AudioTrack> queue, {
    int queueIndex = 0,
    String? currentTrackId,
    int? updatedAtMs,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    // Unpin previous activeQueue references
    final index = await _readPinIndex(prefs);
    final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
    final newIds = queue.map((t) => t.id).where((id) => id.isNotEmpty).toSet();

    for (final entry in index.entries.toList()) {
      if (entry.value.contains(AudioPinReason.activeQueue.name) &&
          !newIds.contains(entry.key)) {
        entry.value.remove(AudioPinReason.activeQueue.name);
        if (entry.value.isEmpty) {
          index.remove(entry.key);
          snapshots.remove(entry.key);
        }
      }
    }

    for (final track in queue) {
      if (track.id.isEmpty) continue;
      snapshots[track.id] = track.toJson();
      index.putIfAbsent(track.id, () => <String>{})
          .add(AudioPinReason.activeQueue.name);
    }

    await prefs.setString(_keyTrackSnapshots, jsonEncode(snapshots));
    await _writePinIndex(prefs, index);

    final payload = {
      'trackIds': queue.map((t) => t.id).toList(),
      'queueIndex': queueIndex,
      if (currentTrackId != null) 'currentTrackId': currentTrackId,
      'updatedAtMs': updatedAtMs ?? DateTime.now().toUtc().millisecondsSinceEpoch,
    };
    await prefs.setString(_keyActiveQueue, jsonEncode(payload));
  }

  /// Restores the pinned active queue, if any.
  Future<PinnedActiveQueue?> getActiveQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_keyActiveQueue);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final ids = (decoded['trackIds'] as List? ?? const [])
          .map((e) => e.toString())
          .toList();
      final snapshots = await _readJsonMap(prefs, _keyTrackSnapshots);
      final tracks = <AudioTrack>[];
      for (final id in ids) {
        final snap = snapshots[id];
        if (snap != null && snap.isNotEmpty) {
          tracks.add(AudioTrack.fromJson(snap));
        }
      }
      if (tracks.isEmpty) return null;
      final idx = ((decoded['queueIndex'] as num?)?.toInt() ?? 0)
          .clamp(0, tracks.length - 1);
      return PinnedActiveQueue(
        tracks: tracks,
        queueIndex: idx,
        currentTrackId: decoded['currentTrackId'] as String?,
        updatedAtMs: (decoded['updatedAtMs'] as num?)?.toInt() ?? 0,
      );
    } catch (_) {
      return null;
    }
  }

  /// Records or updates a listening history entry (bounded to
  /// [maxHistoryEntries] = 200) and pins the track snapshot.
  Future<void> recordHistory({
    required AudioTrack track,
    int positionSeconds = 0,
    int? durationSeconds,
    int? playedAtMs,
    bool completed = false,
  }) async {
    if (track.id.isEmpty) return;
    await pinTrack(track, AudioPinReason.history);

    final prefs = await SharedPreferences.getInstance();
    final entries = await getHistory();
    entries.removeWhere((e) => e.trackId == track.id);
    entries.insert(
      0,
      AudioHistoryEntry(
        trackId: track.id,
        trackSnapshot: track,
        positionSeconds: positionSeconds,
        durationSeconds: durationSeconds ?? track.durationSeconds,
        playedAtMs: playedAtMs ?? DateTime.now().toUtc().millisecondsSinceEpoch,
        completed: completed,
      ),
    );

    final evictedIds = <String>[];
    while (entries.length > maxHistoryEntries) {
      final removed = entries.removeLast();
      evictedIds.add(removed.trackId);
    }

    await prefs.setString(
      _keyHistory,
      jsonEncode(entries.map((e) => e.toJson()).toList()),
    );

    for (final evictedId in evictedIds) {
      await unpinTrack(evictedId, AudioPinReason.history);
    }
  }

  /// Returns listening history entries (most recent first, max 200).
  Future<List<AudioHistoryEntry>> getHistory() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_keyHistory);
    if (raw == null || raw.isEmpty) return [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is List) {
        return decoded
            .whereType<Map>()
            .map((m) => AudioHistoryEntry.fromJson(Map<String, dynamic>.from(m)))
            .where((e) => e.trackId.isNotEmpty)
            .toList();
      }
    } catch (_) {}
    return [];
  }

  /// Removes a single track from listening history and unpins its history ref.
  Future<void> removeHistoryEntry(String trackId) async {
    if (trackId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final entries = await getHistory();
    entries.removeWhere((e) => e.trackId == trackId);
    await prefs.setString(
      _keyHistory,
      jsonEncode(entries.map((e) => e.toJson()).toList()),
    );
    await unpinTrack(trackId, AudioPinReason.history);
  }

  /// Removes all listening history entries played at or before [timestampMs]
  /// (enforcing the monotonic `audioHistoryClearBefore` watermark).
  Future<void> clearHistoryBefore(int timestampMs) async {
    final prefs = await SharedPreferences.getInstance();
    final entries = await getHistory();
    final removedIds = <String>[];
    final kept = <AudioHistoryEntry>[];
    for (final entry in entries) {
      if (entry.playedAtMs <= timestampMs) {
        removedIds.add(entry.trackId);
      } else {
        kept.add(entry);
      }
    }
    await prefs.setString(
      _keyHistory,
      jsonEncode(kept.map((e) => e.toJson()).toList()),
    );
    for (final id in removedIds) {
      await unpinTrack(id, AudioPinReason.history);
    }
  }

  /// Returns whether the user explicitly dismissed the audio mini-player session.
  Future<bool> isSessionDismissed() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keySessionDismissed) ?? false;
  }

  /// Persists the dismissed-session marker (`true` when user swipes/closes the
  /// mini-player; `false` when new playback starts).
  Future<void> setSessionDismissed(bool dismissed) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keySessionDismissed, dismissed);
  }

  /// Marks [trackId] as manually played (override).
  Future<void> markAsPlayed(String trackId, {int? markedAtMs}) async {
    if (trackId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final map = await _readMarkAsPlayedMap(prefs);
    map[trackId] = markedAtMs ?? DateTime.now().toUtc().millisecondsSinceEpoch;
    await prefs.setString(_keyMarkAsPlayed, jsonEncode(map));
  }

  /// Clears a manual `markAsPlayed` override for [trackId].
  Future<void> unmarkAsPlayed(String trackId) async {
    if (trackId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    final map = await _readMarkAsPlayedMap(prefs);
    map.remove(trackId);
    await prefs.setString(_keyMarkAsPlayed, jsonEncode(map));
  }

  /// Returns true if [trackId] has a `markAsPlayed` override.
  Future<bool> isMarkedAsPlayed(String trackId) async {
    if (trackId.isEmpty) return false;
    final prefs = await SharedPreferences.getInstance();
    final map = await _readMarkAsPlayedMap(prefs);
    return map.containsKey(trackId);
  }

  /// Returns all track IDs with a `markAsPlayed` override.
  Future<Set<String>> getMarkedAsPlayedIds() async {
    final prefs = await SharedPreferences.getInstance();
    final map = await _readMarkAsPlayedMap(prefs);
    return map.keys.toSet();
  }

  Future<Map<String, int>> _readMarkAsPlayedMap(SharedPreferences prefs) async {
    final raw = prefs.getString(_keyMarkAsPlayed);
    if (raw == null || raw.isEmpty) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        return decoded.map(
          (k, v) => MapEntry(k.toString(), (v as num?)?.toInt() ?? 0),
        );
      }
    } catch (_) {}
    return {};
  }

  /// Clears all persisted data in [AudioLocalStore].
  Future<void> clearAll() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_keyTrackSnapshots);
    await prefs.remove(_keySeriesSnapshots);
    await prefs.remove(_keyPinIndex);
    await prefs.remove(_keyHistory);
    await prefs.remove(_keyActiveQueue);
    await prefs.remove(_keySessionDismissed);
    await prefs.remove(_keyMarkAsPlayed);
  }
}
