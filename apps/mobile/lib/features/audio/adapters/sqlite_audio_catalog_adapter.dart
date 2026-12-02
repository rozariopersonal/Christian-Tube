import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite/sqflite.dart';

import '../models/audio_catalog_models.dart';
import '../models/audio_scripture_ref.dart';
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

      final db = await _getDb();
      final count = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM series'));
      return (count ?? 0) > 0;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<bool> get isReady => isInitialized;

  Future<void> _createV6Schema(Database db) async {
    await db.execute('''
      CREATE TABLE series (
        id TEXT PRIMARY KEY,
        title TEXT,
        description TEXT,
        category TEXT,
        language TEXT,
        collectionType TEXT DEFAULT 'series',
        contentKindsJson TEXT,
        languagesJson TEXT,
        topicsJson TEXT,
        coverUrl TEXT,
        trackCount INTEGER DEFAULT 0,
        latestPublishedAt INTEGER,
        channelId TEXT,
        channelName TEXT,
        channelThumbnail TEXT,
        updatedAt INTEGER
      )
    ''');

    await db.execute('''
      CREATE TABLE tracks (
        id TEXT PRIMARY KEY,
        seriesId TEXT,
        seriesTitle TEXT,
        title TEXT,
        sequence INTEGER,
        contentKind TEXT,
        teachingSubtype TEXT,
        languagesJson TEXT,
        topicsJson TEXT,
        scriptureReferencesJson TEXT,
        downloadAllowed INTEGER DEFAULT 1,
        seekable INTEGER DEFAULT 1,
        alignmentOffsetSeconds INTEGER,
        durationSeconds INTEGER,
        audioUrl TEXT,
        streamUrl TEXT,
        fallbackUrl TEXT,
        coverUrl TEXT,
        thumbnailUrl TEXT,
        youtubeVideoId TEXT,
        channelName TEXT,
        publishedAt INTEGER,
        language TEXT,
        secondaryLanguage TEXT,
        scriptureBook TEXT,
        scriptureChapter INTEGER,
        scriptureVerse INTEGER,
        updatedAt INTEGER,
        FOREIGN KEY (seriesId) REFERENCES series (id) ON DELETE CASCADE
      )
    ''');

    await _createFtsAndTriggers(db);
  }

  Future<void> _createFtsAndTriggers(Database db) async {
    await db.execute('''
      CREATE VIRTUAL TABLE series_fts USING fts5(
        id UNINDEXED,
        title,
        description,
        category,
        language,
        topicsJson,
        channelName,
        content='series',
        content_rowid='rowid'
      )
    ''');

    await db.execute('''
      CREATE VIRTUAL TABLE tracks_fts USING fts5(
        id UNINDEXED,
        title,
        seriesTitle,
        channelName,
        topicsJson,
        content='tracks',
        content_rowid='rowid'
      )
    ''');

    await db.execute('''
      CREATE TRIGGER series_ai AFTER INSERT ON series BEGIN
        INSERT INTO series_fts(rowid, id, title, description, category, language, topicsJson, channelName)
        VALUES (new.rowid, new.id, new.title, new.description, new.category, new.language, new.topicsJson, new.channelName);
      END;
    ''');

    await db.execute('''
      CREATE TRIGGER series_au AFTER UPDATE ON series BEGIN
        INSERT INTO series_fts(series_fts, rowid, id, title, description, category, language, topicsJson, channelName)
        VALUES('delete', old.rowid, old.id, old.title, old.description, old.category, old.language, old.topicsJson, old.channelName);
        INSERT INTO series_fts(rowid, id, title, description, category, language, topicsJson, channelName)
        VALUES (new.rowid, new.id, new.title, new.description, new.category, new.language, new.topicsJson, new.channelName);
      END;
    ''');

    await db.execute('''
      CREATE TRIGGER series_ad AFTER DELETE ON series BEGIN
        INSERT INTO series_fts(series_fts, rowid, id, title, description, category, language, topicsJson, channelName)
        VALUES('delete', old.rowid, old.id, old.title, old.description, old.category, old.language, old.topicsJson, old.channelName);
      END;
    ''');

    await db.execute('''
      CREATE TRIGGER tracks_ai AFTER INSERT ON tracks BEGIN
        INSERT INTO tracks_fts(rowid, id, title, seriesTitle, channelName, topicsJson)
        VALUES (new.rowid, new.id, new.title, new.seriesTitle, new.channelName, new.topicsJson);
      END;
    ''');

    await db.execute('''
      CREATE TRIGGER tracks_au AFTER UPDATE ON tracks BEGIN
        INSERT INTO tracks_fts(tracks_fts, rowid, id, title, seriesTitle, channelName, topicsJson)
        VALUES('delete', old.rowid, old.id, old.title, old.seriesTitle, old.channelName, old.topicsJson);
        INSERT INTO tracks_fts(rowid, id, title, seriesTitle, channelName, topicsJson)
        VALUES (new.rowid, new.id, new.title, new.seriesTitle, new.channelName, new.topicsJson);
      END;
    ''');

    await db.execute('''
      CREATE TRIGGER tracks_ad AFTER DELETE ON tracks BEGIN
        INSERT INTO tracks_fts(tracks_fts, rowid, id, title, seriesTitle, channelName, topicsJson)
        VALUES('delete', old.rowid, old.id, old.title, old.seriesTitle, old.channelName, old.topicsJson);
      END;
    ''');
  }

  /// Scrubs and drops the legacy `speaker` column from `series`, `tracks`, and
  /// FTS tables on upgrade to v6 so zero legacy speaker data persists on device.
  Future<void> _migrateToV6DropSpeaker(Database db) async {
    await db.execute('DROP TRIGGER IF EXISTS series_ai');
    await db.execute('DROP TRIGGER IF EXISTS series_au');
    await db.execute('DROP TRIGGER IF EXISTS series_ad');
    await db.execute('DROP TRIGGER IF EXISTS tracks_ai');
    await db.execute('DROP TRIGGER IF EXISTS tracks_au');
    await db.execute('DROP TRIGGER IF EXISTS tracks_ad');
    await db.execute('DROP TABLE IF EXISTS series_fts');
    await db.execute('DROP TABLE IF EXISTS tracks_fts');

    // Read existing rows (excluding legacy speaker column)
    final oldSeries = await db.query('series');
    final oldTracks = await db.query('tracks');

    await db.execute('DROP TABLE IF EXISTS tracks');
    await db.execute('DROP TABLE IF EXISTS series');

    await _createV6Schema(db);

    final batch = db.batch();
    for (final row in oldSeries) {
      batch.insert(
        'series',
        {
          'id': row['id'],
          'title': row['title'],
          'description': row['description'],
          'category': row['category'],
          'language': row['language'] ?? 'en',
          'collectionType':
              row['channelId'] != null ? 'channel' : 'series',
          'contentKindsJson': null,
          'languagesJson': jsonEncode([row['language'] ?? 'en']),
          'topicsJson': null,
          'coverUrl': row['coverUrl'],
          'trackCount': row['trackCount'] ?? 0,
          'latestPublishedAt': row['latestPublishedAt'],
          'channelId': row['channelId'],
          'channelName': row['channelName'],
          'channelThumbnail': row['channelThumbnail'],
          'updatedAt': row['updatedAt'],
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }

    for (final t in oldTracks) {
      batch.insert(
        'tracks',
        {
          'id': t['id'],
          'seriesId': t['seriesId'],
          'seriesTitle': t['seriesTitle'],
          'title': t['title'],
          'sequence': null,
          'contentKind': null,
          'teachingSubtype': null,
          'languagesJson': null,
          'topicsJson': null,
          'scriptureReferencesJson': null,
          'downloadAllowed': 1,
          'seekable': 1,
          'alignmentOffsetSeconds': null,
          'durationSeconds': t['durationSeconds'] ?? 0,
          'audioUrl': t['audioUrl'] ?? '',
          'streamUrl': t['streamUrl'],
          'fallbackUrl': t['fallbackUrl'],
          'coverUrl': t['coverUrl'],
          'thumbnailUrl': t['thumbnailUrl'],
          'youtubeVideoId': t['youtubeVideoId'],
          'channelName': t['channelName'],
          'publishedAt': t['publishedAt'],
          'language': null,
          'secondaryLanguage': null,
          'scriptureBook': t['scriptureBook'],
          'scriptureChapter': t['scriptureChapter'],
          'scriptureVerse': t['scriptureVerse'],
          'updatedAt': t['updatedAt'],
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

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
          await _createV6Schema(db);
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 3) {
            try {
              await db.execute(
                  'ALTER TABLE series ADD COLUMN latestPublishedAt INTEGER');
            } catch (_) {}
          }
          if (oldVersion < 4) {
            try {
              await db.execute('ALTER TABLE series ADD COLUMN channelId TEXT');
            } catch (_) {}
            try {
              await db.execute('ALTER TABLE series ADD COLUMN channelName TEXT');
            } catch (_) {}
            try {
              await db
                  .execute('ALTER TABLE series ADD COLUMN channelThumbnail TEXT');
            } catch (_) {}
          }
          if (oldVersion < 5) {
            try {
              await db
                  .execute('ALTER TABLE tracks ADD COLUMN youtubeVideoId TEXT');
            } catch (_) {}
            try {
              await db.execute('ALTER TABLE tracks ADD COLUMN channelName TEXT');
            } catch (_) {}
            try {
              await db
                  .execute('ALTER TABLE tracks ADD COLUMN publishedAt INTEGER');
            } catch (_) {}
          }
          if (oldVersion < 6) {
            await _migrateToV6DropSpeaker(db);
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
    final nowMs = updatedAtMs ?? DateTime.now().millisecondsSinceEpoch;

    await db.insert(
      'series',
      {
        'id': series.id,
        'title': series.title,
        'description': series.description,
        'category': series.category,
        'language': series.language,
        'collectionType': series.collectionType,
        'contentKindsJson': series.contentKinds.isNotEmpty
            ? jsonEncode(series.contentKinds)
            : null,
        'languagesJson': series.effectiveLanguages.isNotEmpty
            ? jsonEncode(series.effectiveLanguages)
            : null,
        'topicsJson':
            series.topics.isNotEmpty ? jsonEncode(series.topics) : null,
        'coverUrl': series.coverUrl,
        'trackCount': series.trackCount,
        'latestPublishedAt': series.latestPublishedAt?.millisecondsSinceEpoch,
        'channelId': series.channelId,
        'channelName': series.channelName,
        'channelThumbnail': series.channelThumbnail,
        'updatedAt': nowMs,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );

    if (series.tracks.isNotEmpty) {
      final batch = db.batch();
      for (final track in series.tracks) {
        batch.insert(
          'tracks',
          {
            'id': track.id,
            'seriesId': track.seriesId,
            'seriesTitle': track.seriesTitle,
            'title': track.title,
            'sequence': track.sequence,
            'contentKind': track.contentKind,
            'teachingSubtype': track.teachingSubtype,
            'languagesJson':
                track.languages.isNotEmpty ? jsonEncode(track.languages) : null,
            'topicsJson':
                track.topics.isNotEmpty ? jsonEncode(track.topics) : null,
            'scriptureReferencesJson': track.scriptureReferences.isNotEmpty
                ? jsonEncode(
                    track.scriptureReferences.map((r) => r.toJson()).toList())
                : null,
            'downloadAllowed': track.downloadAllowed ? 1 : 0,
            'seekable': track.seekable ? 1 : 0,
            'alignmentOffsetSeconds': track.alignmentOffsetSeconds,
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
            'language': track.language,
            'secondaryLanguage': track.secondaryLanguage,
            'scriptureBook': track.scriptureBook,
            'scriptureChapter': track.scriptureChapter,
            'scriptureVerse': track.scriptureVerse,
            'updatedAt': nowMs,
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    }
  }

  Future<int> getLastSyncTimestamp() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(syncedPrefKey) != true) return 0;
      final path = await _resolveDbPath();
      if (!await File(path).exists()) return 0;
      final db = await _getDb();
      final result =
          await db.rawQuery('SELECT MAX(updatedAt) as max_time FROM series');
      if (result.isNotEmpty && result.first['max_time'] != null) {
        return result.first['max_time'] as int;
      }
    } catch (_) {}
    return 0;
  }

  static List<String> _decodeStringList(Object? raw) {
    if (raw is! String || raw.isEmpty) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is List) {
        return decoded
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty)
            .toList(growable: false);
      }
    } catch (_) {}
    return const [];
  }

  static List<AudioScriptureRef> _decodeScriptureRefs(
    Object? raw,
    String? book,
    int? chapter,
    int? verse,
  ) {
    if (raw is String && raw.isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is List) {
          final refs = decoded
              .whereType<Map>()
              .map((m) => AudioScriptureRef.fromJson(Map<String, dynamic>.from(m)))
              .where((r) => r.book.isNotEmpty && r.chapter > 0)
              .toList(growable: false);
          if (refs.isNotEmpty) return refs;
        }
      } catch (_) {}
    }
    if (book != null && book.isNotEmpty && chapter != null && chapter > 0) {
      return [
        AudioScriptureRef(
          book: book,
          chapter: chapter,
          verseStart: (verse != null && verse > 0) ? verse : null,
        ),
      ];
    }
    return const [];
  }

  AudioSeries _seriesFromRow(
    Map<String, Object?> row, {
    List<AudioTrack> tracks = const [],
  }) {
    final rawEpoch = row['latestPublishedAt'] as int?;
    final language = (row['language'] as String?) ?? 'en';
    final languages = _decodeStringList(row['languagesJson']);
    return AudioSeries(
      id: row['id'] as String,
      title: (row['title'] as String?) ?? '',
      description: (row['description'] as String?) ?? '',
      trackCount: (row['trackCount'] as int?) ?? tracks.length,
      category: (row['category'] as String?) ?? 'Teachings',
      language: language,
      collectionType: (row['collectionType'] as String?) ?? 'series',
      contentKinds: _decodeStringList(row['contentKindsJson']),
      languages: languages.isNotEmpty ? languages : [language],
      topics: _decodeStringList(row['topicsJson']),
      coverUrl: row['coverUrl'] as String?,
      latestPublishedAt: rawEpoch != null
          ? DateTime.fromMillisecondsSinceEpoch(rawEpoch, isUtc: true)
          : null,
      channelId: row['channelId'] as String?,
      channelName: row['channelName'] as String?,
      channelThumbnail: row['channelThumbnail'] as String?,
      tracks: tracks,
    );
  }

  AudioTrack _trackFromRow(
    Map<String, Object?> t, {
    String? fallbackSeriesTitle,
    String? fallbackChannelName,
  }) {
    final rawPub = t['publishedAt'] as int?;
    final scriptureBook = t['scriptureBook'] as String?;
    final scriptureChapter = t['scriptureChapter'] as int?;
    final scriptureVerse = t['scriptureVerse'] as int?;
    return AudioTrack(
      id: t['id'] as String,
      seriesId: (t['seriesId'] as String?) ?? '',
      seriesTitle: (t['seriesTitle'] as String?) ?? fallbackSeriesTitle ?? '',
      title: (t['title'] as String?) ?? '',
      sequence: t['sequence'] as int?,
      contentKind: t['contentKind'] as String?,
      teachingSubtype: t['teachingSubtype'] as String?,
      languages: _decodeStringList(t['languagesJson']),
      topics: _decodeStringList(t['topicsJson']),
      scriptureReferences: _decodeScriptureRefs(
        t['scriptureReferencesJson'],
        scriptureBook,
        scriptureChapter,
        scriptureVerse,
      ),
      downloadAllowed: (t['downloadAllowed'] as int? ?? 1) != 0,
      seekable: (t['seekable'] as int? ?? 1) != 0,
      alignmentOffsetSeconds: t['alignmentOffsetSeconds'] as int?,
      durationSeconds: (t['durationSeconds'] as int?) ?? 0,
      audioUrl: (t['audioUrl'] as String?) ?? '',
      streamUrl: t['streamUrl'] as String?,
      fallbackUrl: t['fallbackUrl'] as String?,
      coverUrl: t['coverUrl'] as String?,
      thumbnailUrl: t['thumbnailUrl'] as String?,
      youtubeVideoId: t['youtubeVideoId'] as String?,
      channelName: (t['channelName'] as String?) ?? fallbackChannelName,
      publishedAt: rawPub != null
          ? DateTime.fromMillisecondsSinceEpoch(rawPub, isUtc: true)
              .toIso8601String()
          : null,
      language: t['language'] as String?,
      secondaryLanguage: t['secondaryLanguage'] as String?,
      scriptureBook: scriptureBook,
      scriptureChapter: scriptureChapter,
      scriptureVerse: scriptureVerse,
    );
  }

  @override
  Future<AudioCatalog> fetchCatalog({bool forceRefresh = false}) async {
    final db = await _getDb();
    final results = await db.query('series', orderBy: 'title ASC');
    return AudioCatalog.fromSeries(results.map(_seriesFromRow).toList());
  }

  @override
  Future<AudioSeries?> fetchSeries(
    String seriesId, {
    bool forceRefresh = false,
  }) async {
    final db = await _getDb();

    final seriesRes =
        await db.query('series', where: 'id = ?', whereArgs: [seriesId]);
    if (seriesRes.isEmpty) return null;

    final row = seriesRes.first;
    final tracksRes = await db.query(
      'tracks',
      where: 'seriesId = ?',
      whereArgs: [seriesId],
      orderBy: 'COALESCE(sequence, 999999) ASC, rowid ASC',
    );
    final tracks = tracksRes
        .map(
          (t) => _trackFromRow(
            t,
            fallbackSeriesTitle: row['title'] as String?,
            fallbackChannelName: row['channelName'] as String?,
          ),
        )
        .toList();

    return _seriesFromRow(row, tracks: tracks);
  }

  /// Finds a single track by ID from the local mirror.
  Future<AudioTrack?> findTrackById(String trackId) async {
    if (kIsWeb || trackId.isEmpty) return null;
    try {
      final db = await _getDb();
      final res = await db.query(
        'tracks',
        where: 'id = ?',
        whereArgs: [trackId],
        limit: 1,
      );
      if (res.isEmpty) return null;
      return _trackFromRow(res.first);
    } catch (_) {
      return null;
    }
  }

  /// Finds a single track by associated YouTube video ID from the local mirror.
  Future<AudioTrack?> findTrackByYoutubeId(String videoId) async {
    if (kIsWeb) return null;
    try {
      if (!await isInitialized) return null;
      final db = await _getDb();
      final res = await db.query(
        'tracks',
        where: 'youtubeVideoId = ?',
        whereArgs: [videoId],
        limit: 1,
      );
      if (res.isEmpty) return null;
      return _trackFromRow(res.first);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<AudioSearchResult> search(
    String query, {
    AudioFilterDraft? filter,
    int limit = 50,
  }) async {
    final db = await _getDb();
    final cleanQuery = query.replaceAll('"', '""').trim();
    if (cleanQuery.isEmpty) {
      return AudioSearchResult(query: '');
    }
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

    return AudioSearchResult(
      query: cleanQuery,
      series: results.map(_seriesFromRow).toList(),
    );
  }

  @visibleForTesting
  Future<List<String>> tableColumnsForTesting(String tableName) async {
    final db = await _getDb();
    final rows = await db.rawQuery('PRAGMA table_info($tableName)');
    return rows.map((r) => r['name'].toString()).toList(growable: false);
  }

  Future<void> close() async {
    if (_db != null) {
      await _db!.close();
      _db = null;
    }
  }
}
