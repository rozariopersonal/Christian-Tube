import 'dart:convert';
import 'package:dio/dio.dart';
import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart' as p;
import '../../../../core/api/github_data_service.dart';
import '../../../bible/models/bible_book.dart';
import '../../../bible/models/bible_highlight.dart';
import '../services/book_name_service.dart';
import '../services/bible_download_manager.dart';
import '../services/online_bible_service.dart';
import 'bible_data_adapter.dart';

class SqliteBibleDataAdapter implements BibleDataAdapter {
  static const databaseFileName = 'christian_tube_bibles.db';

  static Future<String> databasePath(String? overrideDbPath) async =>
      overrideDbPath ?? p.join(await getDatabasesPath(), databaseFileName);

  Database? _db;
  final String? overrideDbPath;
  final Map<String, List<Map<String, dynamic>>> _liveChapterCache = {};
  final Map<String, List<List<int>>> _liveCountsCache = {};
  final Map<String, String> _resolvedPassageCache = {};

  SqliteBibleDataAdapter({this.overrideDbPath, this.chapterClientForTesting});

  final Dio? chapterClientForTesting;

  @override
  Future<void> initialize() async {
    if (_db?.isOpen == true) return;
    if (_db != null) await close();
    final path = await databasePath(overrideDbPath);

    _db = await openDatabase(
      path,
      version: 6,
      onCreate: (db, version) async {
        await _createSchema(db);
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) {
          await db.execute('DROP TABLE IF EXISTS verses');
          await db.execute('DROP TABLE IF EXISTS installed_versions');
          await db.execute('DROP TABLE IF EXISTS bible_highlights');
          await _createSchema(db);
          return;
        }
        if (oldVersion < 3) {
          // cross_references table no longer used; skip migration.
        }
        if (oldVersion < 4) {
          // bible_backgrounds table no longer used; skip migration.
        }
        if (oldVersion < 5) {
          await db.execute('''
            CREATE TABLE IF NOT EXISTS bible_highlights (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              version_id TEXT NOT NULL,
              book TEXT NOT NULL,
              chapter INTEGER NOT NULL,
              color_index INTEGER NOT NULL,
              verses_json TEXT NOT NULL,
              text TEXT NOT NULL,
              saved_at TEXT NOT NULL
            );
          ''');
          await db.execute(
              'CREATE INDEX IF NOT EXISTS idx_bible_highlights_chapter ON bible_highlights (book, chapter);');
        }
        if (oldVersion < 6) {
          await _createOnlineChaptersCacheTable(db);
        }
      },
    );
    OnlineBibleService.addChapterListener(_onOnlineChapterPrefetched);
  }

  Future<void> _createOnlineChaptersCacheTable(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS online_chapters_cache (
        version_id TEXT NOT NULL,
        book_number INTEGER NOT NULL,
        chapter INTEGER NOT NULL,
        verses_json TEXT NOT NULL,
        cached_at TEXT NOT NULL
      );
    ''');
    await db.execute(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_online_chapters_cache_lookup ON online_chapters_cache (version_id, book_number, chapter);',
    );
  }

  void _onOnlineChapterPrefetched(
    String versionId,
    int bookNumber,
    int chapter,
    List<Map<String, dynamic>> verses,
  ) {
    final cacheKey = '${versionId.toLowerCase()}_${bookNumber}_$chapter';
    _liveChapterCache[cacheKey] = verses;
    _persistOnlineChapter(versionId, bookNumber, chapter, verses);
  }

  Future<bool> hasChapterLocally(String versionId, int bookNumber, int chapter) async {
    final cacheKey = '${versionId.toLowerCase()}_${bookNumber}_$chapter';
    if (_liveChapterCache.containsKey(cacheKey)) return true;
    if (_db == null || !_db!.isOpen) return false;
    try {
      if (OnlineBibleService.isOnlineVersion(versionId)) {
        final count = Sqflite.firstIntValue(
          await _db!.rawQuery(
            'SELECT COUNT(*) FROM online_chapters_cache WHERE version_id = ? AND book_number = ? AND chapter = ?',
            [versionId.toUpperCase(), bookNumber, chapter],
          ),
        );
        return (count ?? 0) > 0;
      }
      final count = Sqflite.firstIntValue(
        await _db!.rawQuery(
          'SELECT COUNT(*) FROM verses WHERE LOWER(version_id) = ? AND book_number = ? AND chapter = ?',
          [versionId.toLowerCase(), bookNumber, chapter],
        ),
      );
      return (count ?? 0) > 0;
    } catch (_) {
      return false;
    }
  }

  Future<void> _createSchema(Database db) async {
    await db.execute('''
      CREATE TABLE verses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version_id TEXT NOT NULL,
        book_number INTEGER NOT NULL,
        book_name TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        text TEXT NOT NULL
      );
    ''');
    await db.execute('CREATE UNIQUE INDEX idx_bible_lookup ON verses (version_id, book_number, chapter, verse);');

    await db.execute('''
      CREATE TABLE installed_versions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        language TEXT NOT NULL,
        language_code TEXT NOT NULL,
        size_display TEXT NOT NULL,
        installed_at TEXT NOT NULL
      );
    ''');

    await db.execute('''
      CREATE TABLE bible_highlights (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version_id TEXT NOT NULL,
        book TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        color_index INTEGER NOT NULL,
        verses_json TEXT NOT NULL,
        text TEXT NOT NULL,
        saved_at TEXT NOT NULL
      );
    ''');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_bible_highlights_chapter ON bible_highlights (book, chapter);');
    await _createOnlineChaptersCacheTable(db);
  }

  @override
  Future<void> close() async {
    OnlineBibleService.removeChapterListener(_onOnlineChapterPrefetched);
    _liveChapterCache.clear();
    _liveCountsCache.clear();
    _resolvedPassageCache.clear();
    final db = _db;
    _db = null;
    if (db?.isOpen == true) await db!.close();
  }

  @override
  Future<List<String>> getInstalledVersionIds() async {
    if (_db == null) await initialize();
    final dbIds = _db != null
        ? (await _db!.query('installed_versions', columns: ['id']))
            .map((r) => r['id'] as String)
            .toList()
        : <String>[];
    final allIds = dbIds.toSet()..addAll(OnlineBibleService.onlineVersionIds);
    return allIds.toList();
  }

  @override
  Future<List<Map<String, dynamic>>> getInstalledVersions() async {
    if (_db == null) await initialize();
    final list = _db != null
        ? await _db!.query('installed_versions')
        : <Map<String, dynamic>>[];
    final existingIds =
        list.map((m) => (m['id'] as String).toUpperCase()).toSet();
    final result = List<Map<String, dynamic>>.from(list);
    for (final v in BibleDownloadManager.catalog) {
      if (OnlineBibleService.isOnlineVersion(v.id) &&
          !existingIds.contains(v.id.toUpperCase())) {
        result.add({
          'id': v.id,
          'name': v.name,
          'language': v.language,
          'language_code': v.languageCode,
          'size_display': 'Online',
          'installed_at': DateTime.now().toIso8601String(),
        });
      }
    }
    return result;
  }

  Future<bool> _isVersionFullyInstalled(String versionId) async {
    if (_db == null || !_db!.isOpen) return false;
    final rows = await _db!.query(
      'installed_versions',
      columns: ['id'],
      where: 'LOWER(id) = ?',
      whereArgs: [versionId.toLowerCase()],
      limit: 1,
    );
    return rows.isNotEmpty;
  }

  @override
  Future<bool> hasVerses(String versionId) async {
    if (OnlineBibleService.isOnlineVersion(versionId)) return true;
    if (_db == null) await initialize();
    if (_db == null) return false;
    final count = Sqflite.firstIntValue(
      await _db!.rawQuery('SELECT COUNT(*) FROM verses WHERE LOWER(version_id) = ?', [versionId.toLowerCase()]),
    );
    return (count ?? 0) > 0;
  }

  @override
  Future<List<Map<String, dynamic>>> getChapter(String versionId, String bookName, int chapter, {bool allowMissingChapterStream = false}) async {
    final bookNum = BookNameService.englishBookNames.indexOf(bookName) + 1;
    final cacheKey = '${versionId.toLowerCase()}_${bookNum}_$chapter';
    if (_liveChapterCache.containsKey(cacheKey)) {
      return _liveChapterCache[cacheKey]!;
    }

    if (_db == null) {
      try {
        await initialize();
      } catch (_) {
        if (!allowMissingChapterStream && !OnlineBibleService.isOnlineVersion(versionId)) rethrow;
      }
    }

    if (OnlineBibleService.isOnlineVersion(versionId)) {
      if (bookNum <= 0) return const [];
      if (_db != null && _db!.isOpen) {
        final cached = await _loadOnlineChapter(versionId, bookNum, chapter);
        if (cached.isNotEmpty) {
          _liveChapterCache[cacheKey] = cached;
          OnlineBibleService.prefetchAdjacentChapters(
            versionId,
            bookNum,
            chapter,
            radius: 1,
            isCachedLocally: (b, c) => hasChapterLocally(versionId, b, c),
          );
          return cached;
        }
      }

      final liveResults = await OnlineBibleService.fetchLiveChapter(versionId, bookNum, chapter);
      if (liveResults.isNotEmpty) {
        _liveChapterCache[cacheKey] = liveResults;
        _persistOnlineChapter(versionId, bookNum, chapter, liveResults);
        OnlineBibleService.prefetchAdjacentChapters(
          versionId,
          bookNum,
          chapter,
          radius: 1,
          isCachedLocally: (b, c) => hasChapterLocally(versionId, b, c),
        );
        return liveResults;
      }
      return const [];
    }

    if (_db != null && _db!.isOpen) {
      final localRows = await _db!.query(
        'verses',
        where: 'LOWER(version_id) = ? AND (book_number = ? OR book_name = ?) AND chapter = ?',
        whereArgs: [versionId.toLowerCase(), bookNum, bookName, chapter],
        orderBy: 'verse ASC',
      );
      if (localRows.isNotEmpty) {
        return localRows;
      }
      if (!allowMissingChapterStream && await _isVersionFullyInstalled(versionId)) {
        return const [];
      }
    }

    // Fallback: Stream live from GitHub CDN (skip in unit tests with overrideDbPath)
    if (overrideDbPath != null && chapterClientForTesting == null) {
      return const [];
    }
    if (bookNum > 0) {
      final urls = GitHubDataService.bibleChapterUrls(
        versionId, bookNum, chapter,
      );

      final dio = chapterClientForTesting ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 5)));
      for (final url in urls) {
        try {
          final res = await dio.get<dynamic>(
            url,
            options: Options(
              responseType: ResponseType.json,
              receiveTimeout: const Duration(seconds: 10),
            ),
          );
          if (res.statusCode == 200 && res.data != null) {
            final dynamic rawData = res.data;
            final List<dynamic> list = rawData is String
                ? (jsonDecode(rawData) as List<dynamic>)
                : (rawData as List<dynamic>);
            final List<Map<String, dynamic>> results = [];
            for (final item in list) {
              if (item is Map) {
                final verseNum = (item['verse'] as num?)?.toInt() ?? 1;
                final text = (item['text'] as String?)?.trim() ?? '';
                results.add({
                  'version_id': versionId,
                  'book_name': bookName,
                  'book_number': bookNum,
                  'chapter': chapter,
                  'verse': verseNum,
                  'text': text,
                });
              }
            }
            if (results.isNotEmpty) {
              _liveChapterCache[cacheKey] = results;
              _persistChapterVerses(versionId, results);
              return results;
            }
          }
        } catch (_) {
          continue;
        }
      }
    }

    return const [];
  }

  Future<List<Map<String, dynamic>>> _loadOnlineChapter(
    String versionId,
    int bookNumber,
    int chapter,
  ) async {
    if (_db == null || !_db!.isOpen) return const [];
    try {
      final rows = await _db!.query(
        'online_chapters_cache',
        columns: ['verses_json'],
        where: 'version_id = ? AND book_number = ? AND chapter = ?',
        whereArgs: [versionId.toUpperCase(), bookNumber, chapter],
        limit: 1,
      );
      if (rows.isEmpty) return const [];
      final raw = rows.first['verses_json'] as String?;
      if (raw == null || raw.isEmpty) return const [];
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return decoded
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _persistOnlineChapter(
    String versionId,
    int bookNumber,
    int chapter,
    List<Map<String, dynamic>> verses,
  ) async {
    if (_db == null || !_db!.isOpen || verses.isEmpty) return;
    try {
      await _db!.insert(
        'online_chapters_cache',
        {
          'version_id': versionId.toUpperCase(),
          'book_number': bookNumber,
          'chapter': chapter,
          'verses_json': jsonEncode(verses),
          'cached_at': DateTime.now().toIso8601String(),
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    } catch (_) {}
  }

  Future<void> _persistChapterVerses(String versionId, List<Map<String, dynamic>> verses) async {
    if (_db == null || !_db!.isOpen) return;
    try {
      final batch = _db!.batch();
      for (final v in verses) {
        batch.insert('verses', {
          'version_id': versionId,
          'book_number': v['book_number'] ?? 0,
          'book_name': v['book_name'] ?? '',
          'chapter': v['chapter'] ?? 0,
          'verse': v['verse'] ?? 0,
          'text': v['text'] ?? '',
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      await batch.commit(noResult: true);
    } catch (_) {}
  }

  @override
  Future<List<List<int>>> getChapterVerseCounts(String versionId) async {
    final cacheKey = versionId.toLowerCase();
    if (_liveCountsCache.containsKey(cacheKey)) {
      return _liveCountsCache[cacheKey]!;
    }

    if (OnlineBibleService.isOnlineVersion(versionId)) {
      final webCounts = await getChapterVerseCounts('WEB');
      if (webCounts.isNotEmpty) {
        _liveCountsCache[cacheKey] = webCounts;
        return webCounts;
      }
      final fallback = bibleBooks.values.map((numChapters) => List<int>.filled(numChapters, 25)).toList();
      _liveCountsCache[cacheKey] = fallback;
      return fallback;
    }

    if (_db == null) await initialize();
    if (_db != null && _db!.isOpen) {
      final results = await _db!.rawQuery(
        'SELECT book_number, chapter, MAX(verse) AS row_count FROM verses '
        'WHERE LOWER(version_id) = ? GROUP BY book_number, chapter '
        'ORDER BY book_number, chapter',
        [versionId.toLowerCase()],
      );
      if (results.isNotEmpty) {
        final books = bibleBooks.keys.toList();
        final counts = <List<int>>[];
        for (var bookNumber = 1; bookNumber <= books.length; bookNumber++) {
          final chapters = <int>[];
          for (final r in results.where((r) => r['book_number'] == bookNumber)) {
            final chapter = r['chapter'] as int;
            while (chapters.length < chapter - 1) {
              chapters.add(0);
            }
            chapters.add((r['row_count'] as int?) ?? 0);
          }
          final maxChapters = bibleBooks[books[bookNumber - 1]] ?? 1;
          while (chapters.length < maxChapters) {
            chapters.add(0);
          }
          counts.add(List.unmodifiable(chapters));
        }
        _liveCountsCache[cacheKey] = counts;
        return counts;
      }
      if (!OnlineBibleService.isOnlineVersion(versionId) &&
          await _isVersionFullyInstalled(versionId)) {
        return const [];
      }
    }

    // Fallback: Stream live counts from GitHub CDN (skip in unit tests with overrideDbPath)
    if (overrideDbPath != null) {
      return const [];
    }
    final urls = GitHubDataService.bibleCountsUrls(versionId);
    final dio = Dio();
    for (final url in urls) {
      try {
        final res = await dio.get<dynamic>(
          url,
          options: Options(
            responseType: ResponseType.json,
            receiveTimeout: const Duration(seconds: 10),
          ),
        );
        if (res.statusCode == 200 && res.data != null) {
          final dynamic rawData = res.data;
          final List<dynamic> list = rawData is String
              ? (jsonDecode(rawData) as List<dynamic>)
              : (rawData as List<dynamic>);
          final counts = list
              .map((book) =>
                  (book as List).map((c) => (c as num).toInt()).toList())
              .toList();
          if (counts.isNotEmpty) {
            _liveCountsCache[cacheKey] = counts;
            return counts;
          }
        }
      } catch (_) {
        continue;
      }
    }

    if (OnlineBibleService.isOnlineVersion(versionId)) {
      return getChapterVerseCounts('WEB');
    }

    return const [];
  }

  @override
  String? resolvePassageSync({
    required String versionId,
    required int bookNumber,
    required int chapter,
    required int startVerse,
    int? endVerse,
  }) {
    final end = endVerse ?? startVerse;
    final passageKey = '${versionId.toLowerCase()}_${bookNumber}_${chapter}_${startVerse}_$end';
    final cachedPassage = _resolvedPassageCache[passageKey];
    if (cachedPassage != null) return cachedPassage;

    final cacheKey = '${versionId.toLowerCase()}_${bookNumber}_$chapter';
    final cached = _liveChapterCache[cacheKey];
    if (cached != null && cached.isNotEmpty) {
      final filtered = cached
          .where((v) => (v['verse'] as int) >= startVerse && (v['verse'] as int) <= end)
          .map((v) => (v['text'] as String?)?.trim() ?? '')
          .where((t) => t.isNotEmpty)
          .toList();
      if (filtered.isNotEmpty) {
        final text = filtered.join(' ');
        _resolvedPassageCache[passageKey] = text;
        return text;
      }
    }
    return null;
  }

  @override
  Future<String?> resolvePassage({
    required String versionId,
    required int bookNumber,
    required int chapter,
    required int startVerse,
    int? endVerse,
  }) async {
    final end = endVerse ?? startVerse;
    final passageKey = '${versionId.toLowerCase()}_${bookNumber}_${chapter}_${startVerse}_$end';
    final cachedPassage = _resolvedPassageCache[passageKey];
    if (cachedPassage != null) return cachedPassage;

    if (_db == null) await initialize();
    if (_db != null && _db!.isOpen) {
      final results = await _db!.query(
        'verses',
        columns: ['text'],
        where: 'LOWER(version_id) = ? AND book_number = ? AND chapter = ? AND verse >= ? AND verse <= ?',
        whereArgs: [versionId.toLowerCase(), bookNumber, chapter, startVerse, end],
        orderBy: 'verse ASC',
      );
      if (results.isNotEmpty) {
        final text = results.map((r) => r['text'] as String).join(' ');
        _resolvedPassageCache[passageKey] = text;
        return text;
      }
    }

    final bookName = BookNameService.englishBookNames.length >= bookNumber
        ? BookNameService.englishBookNames[bookNumber - 1]
        : '';
    if (bookName.isNotEmpty) {
      final chapterVerses = await getChapter(versionId, bookName, chapter);
      final filtered = chapterVerses
          .where((v) => (v['verse'] as int) >= startVerse && (v['verse'] as int) <= end)
          .map((v) => (v['text'] as String?)?.trim() ?? '')
          .where((t) => t.isNotEmpty)
          .toList();
      if (filtered.isNotEmpty) {
        final text = filtered.join(' ');
        _resolvedPassageCache[passageKey] = text;
        return text;
      }
    }
    return null;
  }

  @override
  Future<Map<String, String>> resolvePassages({
    required String versionId,
    required List<(int bookNumber, int chapter, int verse, int? endVerse)> passages,
  }) async {
    final result = <String, String>{};
    if (passages.isEmpty || _db == null) return result;

    final byGroup = <(int, int), List<(int verse, int end)>>{};
    for (final (book, chapter, verse, end) in passages) {
      byGroup.putIfAbsent((book, chapter), () => []).add((verse, end ?? verse));
    }

    for (final entry in byGroup.entries) {
      final (book, chapter) = entry.key;
      int minVerse = entry.value.first.$1;
      int maxEnd = entry.value.first.$2;
      for (final (v, e) in entry.value) {
        if (v < minVerse) minVerse = v;
        if (e > maxEnd) maxEnd = e;
      }
      final rows = await _db!.query(
        'verses',
        columns: ['book_number', 'chapter', 'verse', 'text'],
        where: 'LOWER(version_id) = ? AND book_number = ? AND chapter = ? AND verse >= ? AND verse <= ?',
        whereArgs: [versionId.toLowerCase(), book, chapter, minVerse, maxEnd],
        orderBy: 'verse ASC',
      );
      final textsByVerse = <int, String>{};
      for (final r in rows) {
        textsByVerse[r['verse'] as int] = r['text'] as String;
      }
      for (final (v, e) in entry.value) {
        final key = '${book}_${chapter}_$v';
        final parts = <String>[];
        for (int x = v; x <= e; x++) {
          final t = textsByVerse[x];
          if (t != null && t.isNotEmpty) parts.add(t);
        }
        if (parts.isNotEmpty) result[key] = parts.join(' ');
      }
    }
    return result;
  }

  @override
  Future<List<Map<String, dynamic>>> search(String versionId, String query, {int limit = 100}) async {
    final term = query.trim();
    if (term.isEmpty) return [];
    if (_db == null) await initialize();
    if (_db == null) return [];
    
    final like = '%$term%';
    return _db!.query(
      'verses',
      columns: ['book_name', 'chapter', 'verse', 'text'],
      where: 'LOWER(version_id) = ? AND text LIKE ?',
      whereArgs: [versionId.toLowerCase(), like],
      orderBy: 'book_number ASC, chapter ASC, verse ASC',
      limit: limit,
    );
  }

  @override
  Future<void> insertVerses(String versionId, List<Map<String, dynamic>> verses) async {
    final db = _db;
    if (db == null) throw StateError('Bible storage is not available');
    await db.transaction((txn) async {
      final batch = txn.batch();
      batch.delete('verses', where: 'LOWER(version_id) = ?', whereArgs: [versionId.toLowerCase()]);
      for (final v in verses) {
        batch.insert('verses', {
          'version_id': versionId,
          'book_number': v['bookNumber'] ?? v['book_number'] ?? 0,
          'book_name': v['bookName'] ?? v['book_name'] ?? '',
          'chapter': v['chapter'] ?? 0,
          'verse': v['verse'] ?? 0,
          'text': v['text'] ?? '',
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      await batch.commit(noResult: true);
    });
    _liveChapterCache.removeWhere((key, _) => key.startsWith('${versionId.toLowerCase()}_'));
    _liveCountsCache.remove(versionId.toLowerCase());
  }

  @override
  Future<void> registerInstalledVersion({
    required String id,
    required String name,
    required String language,
    required String languageCode,
    required String sizeDisplay,
  }) async {
    if (_db == null) return;
    await _db!.insert('installed_versions', {
      'id': id,
      'name': name,
      'language': language,
      'language_code': languageCode,
      'size_display': sizeDisplay,
      'installed_at': DateTime.now().toIso8601String(),
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  @override
  Future<void> deleteVersion(String versionId) async {
    if (_db == null) await initialize();
    if (_db == null) return;
    await _db!.delete('verses', where: 'LOWER(version_id) = ?', whereArgs: [versionId.toLowerCase()]);
    await _db!.delete('installed_versions', where: 'LOWER(id) = ?', whereArgs: [versionId.toLowerCase()]);
    await _db!.delete('online_chapters_cache', where: 'version_id = ?', whereArgs: [versionId.toUpperCase()]);
  }

  @override
  Future<List<BibleHighlight>> loadHighlights() async {
    if (_db == null) await initialize();
    if (_db == null) return [];
    final rows = await _db!.query('bible_highlights', orderBy: 'id ASC');
    final highlights = <BibleHighlight>[];
    for (final r in rows) {
      try {
        highlights.add(BibleHighlight.fromJson({
          'versionId': r['version_id'],
          'book': r['book'],
          'chapter': r['chapter'],
          'verses': (jsonDecode(r['verses_json'] as String) as List<dynamic>)
              .cast<int>(),
          'colorIndex': r['color_index'],
          'text': r['text'],
          'savedAt': r['saved_at'],
        }));
      } catch (_) {
        // Tolerate a corrupt row so a single bad entry cannot break reading.
      }
    }
    return highlights;
  }

  @override
  Future<void> saveHighlights(List<BibleHighlight> highlights) async {
    if (_db == null) await initialize();
    if (_db == null) return;
    final batch = _db!.batch();
    batch.delete('bible_highlights');
    for (final h in highlights) {
      batch.insert('bible_highlights', {
        'version_id': h.versionId,
        'book': h.book,
        'chapter': h.chapter,
        'color_index': h.colorIndex,
        'verses_json': jsonEncode(h.verses),
        'text': h.text,
        'saved_at': h.savedAt.toIso8601String(),
      });
    }
    await batch.commit(noResult: true);
  }

  @override
  Future<void> clearHighlights() async {
    if (_db == null) await initialize();
    if (_db == null) return;
    await _db!.delete('bible_highlights');
  }
}
