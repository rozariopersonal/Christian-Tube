import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/config/app_config.dart';
import '../adapters/sqlite_audio_catalog_adapter.dart';
import 'audio_sync_record.dart';

class AudioSyncManager {
  final SqliteAudioCatalogAdapter _sqliteAdapter;
  final http.Client _client;
  final Duration syncCooldown;

  static Future<void>? _active;
  static bool _activeFullRefresh = false;

  AudioSyncManager(this._sqliteAdapter, {
    http.Client? client,
    this.syncCooldown = const Duration(minutes: 15),
  })
      : _client = client ?? http.Client();

  Future<void> syncCatalog({bool fullRefresh = false}) {
    if (kIsWeb) return Future.value();
    final active = _active;
    if (active != null) {
      if (!fullRefresh || _activeFullRefresh) return active;
      return active.then((_) => syncCatalog(fullRefresh: true));
    }
    final operation = _syncCatalog(fullRefresh: fullRefresh);
    _active = operation;
    _activeFullRefresh = fullRefresh;
    return operation.whenComplete(() {
      if (identical(_active, operation)) {
        _active = null;
        _activeFullRefresh = false;
      }
    });
  }

  Future<void> _syncCatalog({required bool fullRefresh}) async {
    try {
      final previous =
          fullRefresh ? 0 : await _sqliteAdapter.getLastSyncTimestamp();
      final legacyIds = !fullRefresh && previous > 0
          ? await _sqliteAdapter.getLegacyIncompleteSeriesIds()
          : <String>[];
      final checkKey = 'audio_sync_checked_at_v1:${AppConfig.apiBaseUrl}';
      if (!fullRefresh && previous > 0 && legacyIds.isEmpty && syncCooldown > Duration.zero) {
        try {
          final prefs = await SharedPreferences.getInstance();
          final checkedAt = prefs.getInt(checkKey);
          final elapsed = checkedAt == null ? null : DateTime.now().millisecondsSinceEpoch - checkedAt;
          if (elapsed != null && elapsed >= 0 && elapsed < syncCooldown.inMilliseconds) return;
        } catch (_) {
          // A preferences failure should never prevent a sync.
        }
      }
      var snapshot = fullRefresh || previous == 0 || legacyIds.length > 10;
      final repairs = <AudioSyncRecord>[];
      if (!snapshot) {
        for (final id in legacyIds) {
          final repair = await _fetchSeries(id);
          if (repair == null) {
            snapshot = true;
            break;
          }
          repairs.add(repair);
        }
      }

      final url = Uri.parse(AppConfig.apiBaseUrl +
          '/api/audio/sync' +
          (snapshot ? '' : '?since=$previous&compact=1'));
      final records = await _fetchRecords(url);
      if (snapshot && records.isEmpty) {
        // An empty response must not erase an existing offline catalog.
        debugPrint('AudioSyncManager: No new updates found.');
        return;
      }

      await _sqliteAdapter.beginSync(snapshot ? 0 : previous);
      if (!snapshot) {
        for (final repair in repairs) {
          await _sqliteAdapter.upsertSeries(repair.series,
              updatedAtMs: previous,
              replaceTracks: true,
              updateMetadata: false);
        }
      }

      var cursor = snapshot ? 0 : previous;
      var timestampsComplete = true;
      for (final record in records) {
        timestampsComplete = timestampsComplete && record.hasAllTimestamps;
        if (record.latestTimestamp != null) {
          cursor = max(cursor, record.latestTimestamp!);
        }
        await _sqliteAdapter.upsertSeries(record.series,
            updatedAtMs: record.latestTimestamp ?? previous,
            replaceTracks: snapshot);

        // A delta may imply a removal. Fetch only that series before pruning.
        if (!snapshot &&
            await _sqliteAdapter.hasUnexpectedTrackCount(
                record.series.id, record.series.trackCount)) {
          final complete = await _fetchSeries(record.series.id);
          if (complete == null) {
            await _syncCatalog(fullRefresh: true);
            return;
          }
          await _sqliteAdapter.upsertSeries(complete.series,
              updatedAtMs: record.latestTimestamp ?? previous,
              replaceTracks: true,
              updateMetadata: false);
        }
      }
      if (snapshot) {
        await _sqliteAdapter.deleteMissingSeries(
            records.map((record) => record.series.id).toSet());
      }
      await _sqliteAdapter.completeSync(
          timestampsComplete ? cursor : (snapshot ? 0 : previous));
      if (timestampsComplete && cursor > 0) {
        try {
          final prefs = await SharedPreferences.getInstance();
          await prefs.setInt(checkKey, DateTime.now().millisecondsSinceEpoch);
        } catch (_) {}
      }
      debugPrint('AudioSyncManager: Sync complete.');
    } catch (e) {
      debugPrint('AudioSyncManager Error: $e');
    }
  }

  Future<List<AudioSyncRecord>> _fetchRecords(Uri url) async {
    final response =
        await _client.get(url).timeout(const Duration(seconds: 90));
    if (response.statusCode != 200) {
      throw Exception('Audio sync failed: $response.statusCode');
    }
    final data = jsonDecode(utf8.decode(response.bodyBytes));
    if (data is! Map || data['data'] is! List) {
      throw const FormatException('Invalid audio sync response');
    }
    final records = (data['data'] as List)
        .map((row) =>
            AudioSyncRecord.fromJson(Map<String, dynamic>.from(row as Map)))
        .toList();
    if (records.map((r) => r.series.id).toSet().length != records.length) {
      throw const FormatException('Duplicate audio series');
    }
    return records;
  }

  Future<AudioSyncRecord?> _fetchSeries(String id) async {
    final url = Uri.parse(
        AppConfig.apiBaseUrl + '/api/audio/series/' + Uri.encodeComponent(id));
    final response =
        await _client.get(url).timeout(const Duration(seconds: 30));
    if (response.statusCode == 404) return null;
    if (response.statusCode != 200) {
      throw Exception('Audio series sync failed: $response.statusCode');
    }
    final data = jsonDecode(utf8.decode(response.bodyBytes));
    if (data is! Map || data['data'] is! Map) {
      throw const FormatException('Invalid audio series response');
    }
    final record = AudioSyncRecord.fromJson(
        Map<String, dynamic>.from(data['data'] as Map));
    if (record.series.id != id) {
      throw const FormatException('Unexpected audio series');
    }
    return record;
  }
}
