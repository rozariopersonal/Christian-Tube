import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/api/release_assets.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';
import '../../../shared/ui/language_meta.dart';
import '../models/article_data.dart';
import '../models/article_notice_target.dart';

class ArticleSyncService {
  static final ArticleSyncService _instance = ArticleSyncService._internal();
  factory ArticleSyncService() => _instance;
  ArticleSyncService._internal({Dio? dio}) : _dio = dio ?? Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 15),
    ),
  );

  @visibleForTesting
  factory ArticleSyncService.withClient(Dio dio) =>
      ArticleSyncService._internal(dio: dio);

  final Map<String, ArticleData> _memoryCache = {};
  final Map<String, Database> _openDbs = {};
  final Map<String, Future<Database?>> _openingDbs = {};
  final Dio _dio;

  Future<String> _getCacheDirectory() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory(p.join(docs.path, 'articles_cache'));
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir.path;
  }

  Future<Database?> _getReadOnlyDb(String code) async {
    if (kIsWeb) return null;
    final norm = LanguageMeta.canonicalCode(code).toLowerCase();
    final existing = _openDbs[norm];
    if (existing != null && existing.isOpen) return existing;
    final inFlight = _openingDbs[norm];
    if (inFlight != null) return inFlight;

    final future = () async {
      try {
        final dbPath = p.join(await getDatabasesPath(), 'articles_$norm.sqlite');
        final dbFile = File(dbPath);
        if (!await dbFile.exists()) return null;
        final db = await openReadOnlyDatabase(dbPath);
        _openDbs[norm] = db;
        return db;
      } catch (e) {
        debugPrint('Failed to open articles SQLite ($norm): $e');
        return null;
      } finally {
        _openingDbs.remove(norm);
      }
    }();
    _openingDbs[norm] = future;
    return future;
  }

  /// Closes any cached read-only DB handle and evicts in-memory cached
  /// articles for [lang] (called before/after offline DB install or delete).
  Future<void> clearCacheForLanguage(String lang) async {
    final norm = LanguageMeta.canonicalCode(lang).toLowerCase();
    final prefix = '$norm/';
    _memoryCache.removeWhere((k, _) => k.startsWith(prefix));

    final pending = _openingDbs.remove(norm);
    if (pending != null) {
      try {
        final db = await pending;
        if (db != null && db.isOpen) await db.close();
      } catch (_) {}
    }
    final db = _openDbs.remove(norm);
    if (db != null && db.isOpen) {
      try {
        await db.close();
      } catch (_) {}
    }
  }

  Future<ArticleData?> _loadFromInstalledSqlite(String code, String articleId) async {
    if (kIsWeb) return null;
    try {
      final db = await _getReadOnlyDb(code);
      if (db == null) return null;
      final rows = await db.query(
        'articles',
        where: 'id = ?',
        whereArgs: [articleId],
        limit: 1,
      );
      if (rows.isNotEmpty) {
        final row = rows.first;
        final linesJson = row['lines_json'] as String?;
        List<dynamic> lines = [];
        if (linesJson != null && linesJson.isNotEmpty) {
          try {
            lines = jsonDecode(linesJson) as List<dynamic>;
          } catch (_) {}
        }
        final map = {
          'id': row['id'],
          'title': row['title'],
          'date': row['date'],
          'author': row['author'] ?? 'Zac Poonen',
          'lines': lines,
        };
        return ArticleData.fromJson(map);
      }
    } catch (e) {
      debugPrint('Failed to load article from installed SQLite ($code): $e');
    }
    return null;
  }

  /// Searches installed offline `articles_<lang>.sqlite` databases using
  /// FTS5 (`articles_fts`) with a `LIKE` substring fallback. Returns a map of
  /// normalized language code -> matching article IDs.
  Future<Map<String, Set<String>>> searchOfflineContent(
    String query, {
    Iterable<String>? languages,
    int limit = 100,
  }) async {
    final term = query.trim();
    if (kIsWeb || term.isEmpty) return const {};

    final codes = <String>{};
    if (languages != null && languages.isNotEmpty) {
      for (final l in languages) {
        final c = LanguageMeta.canonicalCode(l).toLowerCase();
        if (c.isNotEmpty && c != 'all') codes.add(c);
      }
    }
    if (codes.isEmpty) {
      try {
        final dir = Directory(await getDatabasesPath());
        if (await dir.exists()) {
          await for (final entity in dir.list()) {
            if (entity is! File) continue;
            final name = p.basename(entity.path);
            if (name.startsWith('articles_') && name.endsWith('.sqlite')) {
              final c = name
                  .replaceFirst('articles_', '')
                  .replaceFirst('.sqlite', '')
                  .toLowerCase();
              if (c.isNotEmpty) codes.add(c);
            }
          }
        }
      } catch (_) {}
    }

    if (codes.isEmpty) return const {};

    final results = <String, Set<String>>{};
    final ftsTerm = _quoteFtsPhrase(term);
    final likeTerm = '%${_escapeLike(term)}%';

    for (final code in codes) {
      final db = await _getReadOnlyDb(code);
      if (db == null) continue;
      final matched = <String>{};

      if (ftsTerm.isNotEmpty) {
        try {
          final rows = await db.rawQuery(
            'SELECT id FROM articles_fts WHERE articles_fts MATCH ? ORDER BY rank LIMIT ?',
            [ftsTerm, limit],
          );
          for (final r in rows) {
            final id = r['id'] as String?;
            if (id != null && id.isNotEmpty) matched.add(id);
          }
        } catch (e) {
          debugPrint('ArticleSyncService: FTS5 search failed ($code): $e');
        }
      }

      if (matched.length < limit) {
        try {
          final rows = await db.rawQuery(
            "SELECT id FROM articles WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' LIMIT ?",
            [likeTerm, likeTerm, limit - matched.length],
          );
          for (final r in rows) {
            final id = r['id'] as String?;
            if (id != null && id.isNotEmpty) matched.add(id);
          }
        } catch (e) {
          debugPrint('ArticleSyncService: LIKE search failed ($code): $e');
        }
      }

      if (matched.isNotEmpty) {
        results[code] = matched;
      }
    }
    return results;
  }

  static String _quoteFtsPhrase(String term) =>
      '"${term.replaceAll('"', '""')}"';

  static String _escapeLike(String term) => term
      .replaceAll('\\', '\\\\')
      .replaceAll('%', '\\%')
      .replaceAll('_', '\\_');

  Future<ArticleData?> getArticle(
    String articleId, {
    String? lang,
    ArticleNoticeTarget? noticeTarget,
  }) async {
    if (noticeTarget != null) {
      return _loadAnnouncedArticle(noticeTarget);
    }
    final code = (lang == null || lang.trim().isEmpty)
        ? 'en'
        : lang.trim().toLowerCase();

    // Key the cache (memory + disk) by the dataset revision so a data push
    // with a bumped `manifest.json` revision refetches article bodies instead
    // of serving stale text for the rest of the session/installs.
    final revision = ReleaseAssets.revision.trim();
    final revisionTag = revision.isEmpty
        ? ''
        : '_${revision.replaceAll(RegExp(r'[^\w]'), '_')}';
    final cacheKey = '$code/$articleId$revisionTag';
    final fileName = '${code}_$articleId$revisionTag.json';

    // 1. Check memory cache (instant)
    if (_memoryCache.containsKey(cacheKey)) {
      return _memoryCache[cacheKey];
    }

    // 2. Check installed per-language SQLite database
    final sqliteArticle = await _loadFromInstalledSqlite(code, articleId);
    if (sqliteArticle != null) {
      _memoryCache[cacheKey] = sqliteArticle;
      return sqliteArticle;
    }

    String? cacheDir;
    File? localFile;
    if (!kIsWeb) {
      try {
        cacheDir = await _getCacheDirectory();
        localFile = File(p.join(cacheDir, fileName));
      } catch (e) {
        debugPrint('ArticleSyncService: disk cache unavailable: $e');
      }
    }

    // 3. Check disk cache
    if (localFile != null && await localFile.exists()) {
      try {
        final content = await localFile.readAsString();
        final json = jsonDecode(content) as Map<String, dynamic>;
        final article = ArticleData.fromJson(json);
        _memoryCache[cacheKey] = article;
        return article;
      } catch (e) {
        debugPrint('Failed to read cached article $cacheKey: $e');
      }
    }

    // 4. Fetch from remote CDN
    final urls = GitHubDataService.languageArticleUrls(code, articleId);
    for (final url in urls) {
      try {
        final response = await _dio.get<String>(
          url,
          options: Options(responseType: ResponseType.plain),
        );

        if (response.statusCode == 200 && response.data != null) {
          final json = jsonDecode(response.data!) as Map<String, dynamic>;
          final article = ArticleData.fromJson(json);

          // Save to memory cache
          _memoryCache[cacheKey] = article;

          // Save to disk cache asynchronously when filesystem is available
          if (localFile != null && cacheDir != null) {
            final fileRef = localFile;
            fileRef
                .writeAsString(response.data!)
                .catchError((_) => fileRef);
            // Drop cache files for the same article from older revisions.
            _pruneStaleFiles(cacheDir, code, articleId, fileName);
          }

          return article;
        }
      } catch (e) {
        debugPrint('Error fetching article from $url: $e');
      }
    }

    throw Exception('Failed to load article. Please check your internet connection.');
  }

  Future<ArticleData> _loadAnnouncedArticle(ArticleNoticeTarget target) async {
    final code = target.language;
    final id = target.id;
    final revision = target.revision;
    final key = '$code/notice/$id/${revision ?? ReleaseAssets.revision}';
    bool usable(ArticleData? article) =>
        article != null &&
        article.id == id &&
        article.lines.any((line) => line.text.trim().isNotEmpty);

    final cached = _memoryCache[key];
    if (usable(cached)) return cached!;

    File? file;
    if (!kIsWeb) {
      try {
        final cache = await _getCacheDirectory();
        final dataset = (revision ?? ReleaseAssets.revision)
            .replaceAll(RegExp(r'[^\w]'), '_');
        file = File(p.join(cache, 'notices', code, id, '$dataset.json'));
        final disk = await _readAnnouncementCache(file);
        if (usable(disk)) return _memoryCache[key] = disk!;
      } catch (e) {
        debugPrint('Article announcement cache unavailable: $e');
      }
    }

    final fallback = await _loadFromInstalledSqlite(code, id);
    if (revision == null && usable(fallback)) return fallback!;

    // Use only the configured repository and validated identity segments. A
    // pinned lookup never substitutes content from the moving main branch.
    final urls = GitHubDataService.languageArticleUrls(
      code, id, releaseCommit: revision,
    );
    // Without a pin the CDN's main pointer can lag the source repository.
    for (final url in revision == null ? urls.reversed : urls) {
      try {
        final response = await _dio.get<String>(
          url,
          options: Options(responseType: ResponseType.plain),
        );
        if (response.statusCode != 200 || response.data == null) continue;
        final article = ArticleData.fromJson(
          jsonDecode(response.data!) as Map<String, dynamic>,
        );
        if (!usable(article)) continue;
        if (file != null) {
          try {
            await file.parent.create(recursive: true);
            await file.writeAsString(response.data!, flush: true);
          } catch (e) {
            debugPrint('Could not cache article announcement: $e');
          }
        }
        return _memoryCache[key] = article;
      } catch (e) {
        debugPrint('Article announcement body unavailable: $e');
      }
    }
    if (usable(fallback)) return fallback!;

    // An existing non-announcement download for the same edition/article is
    // still readable offline, but isn't put into the pinned revision cache.
    final dataset = ReleaseAssets.revision.trim().replaceAll(RegExp(r'[^\w]'), '_');
    final suffix = dataset.isEmpty ? '' : '_$dataset';
    final previous = _memoryCache['$code/$id$suffix'];
    if (usable(previous)) return previous!;
    if (!kIsWeb) {
      try {
        final disk = await _readAnnouncementCache(
          File(p.join(await _getCacheDirectory(), '${code}_$id$suffix.json')),
        );
        if (usable(disk)) return disk!;
      } catch (_) {
        // Cache is best effort; the reader exposes a retry.
      }
    }
    throw Exception('Article unavailable. Check your connection and retry.');
  }

  Future<ArticleData?> _readAnnouncementCache(File file) async {
    if (!await file.exists()) return null;
    return ArticleData.fromJson(
      jsonDecode(await file.readAsString()) as Map<String, dynamic>,
    );
  }

  /// Deletes disk-cache files for [articleId] under [code] that belong to a
  /// different dataset revision, keeping only [keepFileName]. Best effort.
  Future<void> _pruneStaleFiles(
    String cacheDir,
    String code,
    String articleId,
    String keepFileName,
  ) async {
    try {
      final directory = Directory(cacheDir);
      if (!await directory.exists()) return;
      final prefix = '${code}_$articleId';
      final keepPath = p.join(cacheDir, keepFileName);
      await for (final entity in directory.list()) {
        if (entity is! File) continue;
        try {
          final name = p.basename(entity.path);
          if (name.startsWith(prefix) &&
              name.endsWith('.json') &&
              entity.path != keepPath) {
            await entity.delete();
          }
        } catch (e) {
          debugPrint('Failed to delete stale article cache file: $e');
        }
      }
    } catch (e) {
      debugPrint('Failed to prune stale article cache files: $e');
    }
  }
}
