import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite/sqflite.dart';

import '../models/audio_series.dart';
import '../models/audio_track.dart';
import 'audio_catalog_adapter.dart';

class SqliteAudioCatalogAdapter implements AudioCatalogAdapter {
  static const String defaultFileName = 'audio_sync.sqlite';
  static const String syncedPrefKey = 'audio_sqlite_synced';
  static const int schemaVersion = 6;

  final String? dbPathOverride;
  Database? _db;
  Completer<Database>? _dbOpenCompleter;

  SqliteAudioCatalogAdapter({this.dbPathOverride});

  Future<String> _resolveDbPath() async {
    if (dbPathOverride != null) return dbPathOverride!;
    try {
      final dir = await getDatabasesPath();
      return p.join(dir, defaultFileName);
    } catch (_) {
      return defaultFileName;
    }
  }

  Future<bool> get isInitialized async {
    if (kIsWeb) return false;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(syncedPrefKey) != true) {
        return false;
      }
      final path = await _resolveDbPath();
      if (!await File(path).exists()) return false;
      
      // Check if we have synced any data
      final db = await _getDb();
      final count = Sqflite.firstIntValue(await db.rawQuery('SELECT COUNT(*) FROM series'));
      return (count ?? 0) > 0;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> get isReady => isInitialized;

  Future<Database> _getDb() async {
    if (_db != null && _db!.isOpen) return _db!;
    if (_dbOpenCompleter != null) {
      return _dbOpenCompleter!.future;
    }

    final completer = Completer<Database>();
    _dbOpenCompleter = completer;
    try {
      final path = await _resolveDbPath();
      final db = await openDatabase(
      path,
      version: schemaVersion,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE series (
            id TEXT PRIMARY KEY,
            title TEXT,
            description TEXT,
            speaker TEXT,
            category TEXT,
            language TEXT,
            coverUrl TEXT,
            trackCount INTEGER DEFAULT 0,
            latestPublishedAt INTEGER,
            channelId TEXT,
            channelName TEXT,
            channelThumbnail TEXT,
            groupId TEXT,
            groupName TEXT,
            groupIconName TEXT,
            groupIconColor TEXT,
            updatedAt INTEGER
          )
        ''');
        
        await db.execute('''
          CREATE TABLE tracks (
            id TEXT PRIMARY KEY,
            seriesId TEXT,
            seriesTitle TEXT,
            title TEXT,
            speaker TEXT,
            durationSeconds INTEGER,
            audioUrl TEXT,
            streamUrl TEXT,
            fallbackUrl TEXT,
            coverUrl TEXT,
            thumbnailUrl TEXT,
            youtubeVideoId TEXT,
            channelName TEXT,
            publishedAt INTEGER,
            scriptureBook TEXT,
            scriptureChapter INTEGER,
            scriptureVerse INTEGER,
            updatedAt INTEGER,
            FOREIGN KEY (seriesId) REFERENCES series (id) ON DELETE CASCADE
          )
        ''');

        // Create FTS5 table for fast searching
        await db.execute('''
          CREATE VIRTUAL TABLE series_fts USING fts5(
            id UNINDEXED,
            title,
            description,
            speaker,
            category,
            language,
            content='series',
            content_rowid='rowid'
          )
        ''');

        await db.execute('''
          CREATE VIRTUAL TABLE tracks_fts USING fts5(
            id UNINDEXED,
            title,
            speaker,
            seriesTitle,
            content='tracks',
            content_rowid='rowid'
          )
        ''');
        
        await db.execute('''
          CREATE TRIGGER series_ai AFTER INSERT ON series BEGIN
            INSERT INTO series_fts(rowid, id, title, description, speaker, category, language) 
            VALUES (new.rowid, new.id, new.title, new.description, new.speaker, new.category, new.language);
          END;
        ''');
        
        await db.execute('''
          CREATE TRIGGER series_au AFTER UPDATE ON series BEGIN
            INSERT INTO series_fts(series_fts, rowid, id, title, description, speaker, category, language) 
            VALUES('delete', old.rowid, old.id, old.title, old.description, old.speaker, old.category, old.language);
            INSERT INTO series_fts(rowid, id, title, description, speaker, category, language) 
            VALUES (new.rowid, new.id, new.title, new.description, new.speaker, new.category, new.language);
          END;
        ''');

        await db.execute('''
          CREATE TRIGGER series_ad AFTER DELETE ON series BEGIN
            INSERT INTO series_fts(series_fts, rowid, id, title, description, speaker, category, language) 
            VALUES('delete', old.rowid, old.id, old.title, old.description, old.speaker, old.category, old.language);
          END;
        ''');

        await db.execute('''
          CREATE TRIGGER tracks_ai AFTER INSERT ON tracks BEGIN
            INSERT INTO tracks_fts(rowid, id, title, speaker, seriesTitle) 
            VALUES (new.rowid, new.id, new.title, new.speaker, new.seriesTitle);
          END;
        ''');

        await db.execute('''
          CREATE TRIGGER tracks_au AFTER UPDATE ON tracks BEGIN
            INSERT INTO tracks_fts(tracks_fts, rowid, id, title, speaker, seriesTitle) 
            VALUES('delete', old.rowid, old.id, old.title, old.speaker, old.seriesTitle);
            INSERT INTO tracks_fts(rowid, id, title, speaker, seriesTitle) 
            VALUES (new.rowid, new.id, new.title, new.speaker, new.seriesTitle);
          END;
        ''');

        await db.execute('''
          CREATE TRIGGER tracks_ad AFTER DELETE ON tracks BEGIN
            INSERT INTO tracks_fts(tracks_fts, rowid, id, title, speaker, seriesTitle) 
            VALUES('delete', old.rowid, old.id, old.title, old.speaker, old.seriesTitle);
          END;
        ''');
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 3) {
          await db.execute(
              'ALTER TABLE series ADD COLUMN latestPublishedAt INTEGER');
        }
        if (oldVersion < 4) {
          await db.execute('ALTER TABLE series ADD COLUMN channelId TEXT');
          await db.execute('ALTER TABLE series ADD COLUMN channelName TEXT');
          await db.execute('ALTER TABLE series ADD COLUMN channelThumbnail TEXT');
        }
        if (oldVersion < 5) {
          try {
            await db.execute('ALTER TABLE tracks ADD COLUMN youtubeVideoId TEXT');
          } catch (_) {}
          try {
            await db.execute('ALTER TABLE tracks ADD COLUMN channelName TEXT');
          } catch (_) {}
          try {
            await db.execute('ALTER TABLE tracks ADD COLUMN publishedAt INTEGER');
          } catch (_) {}
          try {
            await db.execute('''
              CREATE TRIGGER IF NOT EXISTS series_ad AFTER DELETE ON series BEGIN
                INSERT INTO series_fts(series_fts, rowid, id, title, description, speaker, category, language) 
                VALUES('delete', old.rowid, old.id, old.title, old.description, old.speaker, old.category, old.language);
              END;
            ''');
          } catch (_) {}
        }
        if (oldVersion < 6) {
          for (final col in ['groupId', 'groupName', 'groupIconName', 'groupIconColor']) {
            try {
              await db.execute('ALTER TABLE series ADD COLUMN $col TEXT');
            } catch (_) {}
          }
        }
      },
    );
    _db = db;
    completer.complete(db);
    return db;
    } catch (e, st) {
      completer.completeError(e, st);
      rethrow;
    } finally {
      _dbOpenCompleter = null;
    }
  }

  Future<void> upsertSeries(AudioSeries series, {int? updatedAtMs}) async {
    final db = await _getDb();
    
    await db.insert('series', {
      'id': series.id,
      'title': series.title,
      'description': series.description,
      'speaker': series.speaker,
      'category': series.category,
      'language': series.language,
      'coverUrl': series.coverUrl,
      'trackCount': series.trackCount,
      'latestPublishedAt': series.latestPublishedAt?.millisecondsSinceEpoch,
      'channelId': series.channelId,
      'channelName': series.channelName,
      'channelThumbnail': series.channelThumbnail,
      'groupId': series.groupId,
      'groupName': series.groupName,
      'groupIconName': series.groupIconName,
      'groupIconColor': series.groupIconColor,
      'updatedAt': updatedAtMs ?? DateTime.now().millisecondsSinceEpoch,
    }, conflictAlgorithm: ConflictAlgorithm.replace);

    if (series.tracks.isNotEmpty) {
      final batch = db.batch();
      for (final track in series.tracks) {
        batch.insert('tracks', {
          'id': track.id,
          'seriesId': track.seriesId,
          'seriesTitle': track.seriesTitle,
          'title': track.title,
          'speaker': track.speaker,
          'durationSeconds': track.durationSeconds,
          'audioUrl': track.audioUrl,
          'streamUrl': track.streamUrl,
          'fallbackUrl': track.fallbackUrl,
          'coverUrl': track.coverUrl,
          'thumbnailUrl': track.thumbnailUrl,
          'youtubeVideoId': track.youtubeVideoId,
          'channelName': track.channelName ?? series.channelName,
          'publishedAt': track.publishedAt != null
              ? DateTime.tryParse(track.publishedAt!)?.millisecondsSinceEpoch
              : null,
          'scriptureBook': track.scriptureBook,
          'scriptureChapter': track.scriptureChapter,
          'scriptureVerse': track.scriptureVerse,
          'updatedAt': updatedAtMs ?? DateTime.now().millisecondsSinceEpoch,
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      await batch.commit(noResult: true);
      final keepIds = series.tracks.map((t) => t.id).toList();
      final placeholders = List.filled(keepIds.length, '?').join(',');
      await db.delete(
        'tracks',
        where: 'seriesId = ? AND id NOT IN ($placeholders)',
        whereArgs: [series.id, ...keepIds],
      );
    } else {
      await db.delete('tracks', where: 'seriesId = ?', whereArgs: [series.id]);
    }
  }

  Future<int> getLastSyncTimestamp() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(syncedPrefKey) != true) return 0;
      final path = await _resolveDbPath();
      if (!await File(path).exists()) return 0;
      final db = await _getDb();
      final result = await db.rawQuery('SELECT MAX(updatedAt) as max_time FROM series');
      if (result.isNotEmpty && result.first['max_time'] != null) {
        return result.first['max_time'] as int;
      }
    } catch (_) {}
    return 0;
  }

  @override
  Future<List<AudioSeries>> fetchCatalog({bool forceRefresh = false}) async {
    final db = await _getDb();
    final results = await db.query('series', orderBy: 'title ASC');

    return results.map(_seriesFromRow).toList();
  }

  Future<void> deleteMissingSeries(Set<String> keepSeriesIds) async {
    final db = await _getDb();
    if (keepSeriesIds.isEmpty) {
      await db.delete('tracks');
      await db.delete('series');
      return;
    }
    final keepList = keepSeriesIds.toList();
    final placeholders = List.filled(keepList.length, '?').join(',');
    await db.delete(
      'tracks',
      where: 'seriesId NOT IN ($placeholders)',
      whereArgs: keepList,
    );
    await db.delete(
      'series',
      where: 'id NOT IN ($placeholders)',
      whereArgs: keepList,
    );
  }

  AudioSeries _seriesFromRow(Map<String, Object?> row) {
    final rawEpoch = row['latestPublishedAt'] as int?;
    return AudioSeries(
      id: row['id'] as String,
      title: row['title'] as String,
      description: row['description'] as String,
      speaker: row['speaker'] as String,
      trackCount: row['trackCount'] as int,
      category: row['category'] as String,
      language: row['language'] as String,
      coverUrl: row['coverUrl'] as String?,
      latestPublishedAt: rawEpoch != null
          ? DateTime.fromMillisecondsSinceEpoch(rawEpoch)
          : null,
      channelId: row['channelId'] as String?,
      channelName: row['channelName'] as String?,
      channelThumbnail: row['channelThumbnail'] as String?,
      groupId: row['groupId'] as String?,
      groupName: row['groupName'] as String?,
      groupIconName: row['groupIconName'] as String?,
      groupIconColor: row['groupIconColor'] as String?,
      tracks: [],
    );
  }

  @override
  Future<AudioSeries?> fetchSeries(String seriesId, {bool forceRefresh = false}) async {
    final db = await _getDb();
    
    final seriesRes = await db.query('series', where: 'id = ?', whereArgs: [seriesId]);
    if (seriesRes.isEmpty) return null;
    
    final row = seriesRes.first;
    
    final tracksRes = await db.query('tracks', where: 'seriesId = ?', whereArgs: [seriesId]);
    final tracks = tracksRes.map((t) {
      final rawPub = t['publishedAt'] as int?;
      final audioUrl = t['audioUrl'] as String;
      final resolvedStreamUrl =
          AudioTrack.resolveAudioComStreamUrl(audioUrl) ??
          t['streamUrl'] as String?;
      return AudioTrack(
        id: t['id'] as String,
        seriesId: t['seriesId'] as String,
        seriesTitle: t['seriesTitle'] as String? ?? row['title'] as String,
        title: t['title'] as String,
        speaker: t['speaker'] as String? ?? t['channelName'] as String? ?? '',
        durationSeconds: t['durationSeconds'] as int,
        audioUrl: audioUrl,
        streamUrl: resolvedStreamUrl,
        fallbackUrl: t['fallbackUrl'] as String?,
        coverUrl: t['coverUrl'] as String?,
        thumbnailUrl: t['thumbnailUrl'] as String?,
        youtubeVideoId: t['youtubeVideoId'] as String?,
        channelName: t['channelName'] as String? ?? row['channelName'] as String?,
        publishedAt: rawPub != null
            ? DateTime.fromMillisecondsSinceEpoch(rawPub).toIso8601String()
            : null,
        scriptureBook: t['scriptureBook'] as String?,
        scriptureChapter: t['scriptureChapter'] as int?,
        scriptureVerse: t['scriptureVerse'] as int?,
      );
    }).toList();
    
    return AudioSeries(
      id: row['id'] as String,
      title: row['title'] as String,
      description: row['description'] as String,
      speaker: row['speaker'] as String,
      trackCount: row['trackCount'] as int,
      category: row['category'] as String,
      language: row['language'] as String,
      coverUrl: row['coverUrl'] as String?,
      latestPublishedAt: row['latestPublishedAt'] != null
          ? DateTime.fromMillisecondsSinceEpoch(
              row['latestPublishedAt'] as int)
          : null,
      channelId: row['channelId'] as String?,
      channelName: row['channelName'] as String?,
      channelThumbnail: row['channelThumbnail'] as String?,
      groupId: row['groupId'] as String?,
      groupName: row['groupName'] as String?,
      groupIconName: row['groupIconName'] as String?,
      groupIconColor: row['groupIconColor'] as String?,
      tracks: tracks,
    );
  }

  /// Finds a single track by associated YouTube video ID from the local mirror.
  Future<AudioTrack?> findTrackByYoutubeId(String videoId) async {
    if (kIsWeb) return null;
    try {
      if (!await isInitialized) return null;
      final db = await _getDb();
      final res = await db.query('tracks', where: 'youtubeVideoId = ?', whereArgs: [videoId], limit: 1);
      if (res.isEmpty) return null;
      final t = res.first;
      final rawPub = t['publishedAt'] as int?;
      final audioUrl = t['audioUrl'] as String;
      final resolvedStreamUrl =
          AudioTrack.resolveAudioComStreamUrl(audioUrl) ??
          t['streamUrl'] as String?;
      return AudioTrack(
        id: t['id'] as String,
        seriesId: t['seriesId'] as String,
        seriesTitle: t['seriesTitle'] as String? ?? '',
        title: t['title'] as String,
        speaker: t['speaker'] as String? ?? t['channelName'] as String? ?? '',
        durationSeconds: t['durationSeconds'] as int,
        audioUrl: audioUrl,
        streamUrl: resolvedStreamUrl,
        fallbackUrl: t['fallbackUrl'] as String?,
        coverUrl: t['coverUrl'] as String?,
        thumbnailUrl: t['thumbnailUrl'] as String?,
        youtubeVideoId: t['youtubeVideoId'] as String?,
        channelName: t['channelName'] as String?,
        publishedAt: rawPub != null
            ? DateTime.fromMillisecondsSinceEpoch(rawPub).toIso8601String()
            : null,
        scriptureBook: t['scriptureBook'] as String?,
        scriptureChapter: t['scriptureChapter'] as int?,
        scriptureVerse: t['scriptureVerse'] as int?,
      );
    } catch (_) {
      return null;
    }
  }
  
  @override
  Future<List<AudioSeries>> search(String query, {int limit = 50}) async {
    final db = await _getDb();
    
    // Fuzzy search using FTS5 virtual table
    final cleanQuery = query.replaceAll('"', '""').trim();
    final ftsQuery = '"$cleanQuery"*';
    
    final results = await db.rawQuery('''
      SELECT s.* 
      FROM series s
      WHERE s.id IN (
        SELECT id FROM series_fts WHERE series_fts MATCH ?
        UNION
        SELECT t.seriesId FROM tracks_fts tf 
        JOIN tracks t ON t.id = tf.id 
        WHERE tracks_fts MATCH ?
      )
      LIMIT ?
    ''', [ftsQuery, ftsQuery, limit]);

    return results.map(_seriesFromRow).toList();
  }

  Future<void> close() async {
    if (_db != null) {
      await _db!.close();
      _db = null;
    }
  }
}
