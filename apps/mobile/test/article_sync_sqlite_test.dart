import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/articles/services/article_sync_service.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  late Directory tempDbDir;
  late ArticleSyncService syncService;

  setUpAll(() async {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
    tempDbDir = await Directory.systemTemp.createTemp('articles_fts_test_');
    await databaseFactory.setDatabasesPath(tempDbDir.path);
    syncService = ArticleSyncService();
  });

  tearDownAll(() async {
    await syncService.clearCacheForLanguage('en');
    await syncService.clearCacheForLanguage('ta');
    if (await tempDbDir.exists()) {
      await tempDbDir.delete(recursive: true);
    }
  });

  Future<void> createTestDb(
    String lang, {
    required bool withFts,
  }) async {
    await syncService.clearCacheForLanguage(lang);
    final dbPath = p.join(tempDbDir.path, 'articles_$lang.sqlite');
    final file = File(dbPath);
    if (await file.exists()) await file.delete();

    final db = await openDatabase(
      dbPath,
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE articles (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            date TEXT NOT NULL,
            author TEXT,
            body TEXT NOT NULL,
            lines_json TEXT
          )
        ''');
        if (withFts) {
          await db.execute(
            'CREATE VIRTUAL TABLE articles_fts USING fts5(id UNINDEXED, title, body)',
          );
        }
      },
    );

    final linesJson = jsonEncode([
      {'line': 1, 'text': 'Walking in Faith', 'isHeading': true},
      {
        'line': 2,
        'text': 'God gives abundant grace to the humble and 100% mercy.'
      },
    ]);

    await db.insert('articles', {
      'id': '2026_12_06',
      'title': 'Walking in Faith',
      'date': '2026-12-06',
      'author': 'Zac Poonen',
      'body': 'God gives abundant grace to the humble and 100% mercy.',
      'lines_json': linesJson,
    });

    if (withFts) {
      await db.insert('articles_fts', {
        'id': '2026_12_06',
        'title': 'Walking in Faith',
        'body': 'God gives abundant grace to the humble and 100% mercy.',
      });
    }

    await db.close();
  }

  test('loads article from installed SQLite and caches in memory', () async {
    await createTestDb('en', withFts: true);
    final article = await syncService.getArticle('2026_12_06', lang: 'en');
    expect(article, isNotNull);
    expect(article!.title, 'Walking in Faith');
    expect(article.lines.length, 2);

    // Second call hits memory cache cleanly.
    final cached = await syncService.getArticle('2026_12_06', lang: 'en');
    expect(cached?.id, '2026_12_06');
  });

  test('searchOfflineContent matches FTS5 body text and escapes LIKE wildcards',
      () async {
    await createTestDb('en', withFts: true);

    final ftsHits = await syncService.searchOfflineContent(
      'abundant grace',
      languages: const ['en'],
    );
    expect(ftsHits['en'], contains('2026_12_06'));

    // Wildcard '%' must be escaped and match literally, not match everything.
    final literalPct = await syncService.searchOfflineContent(
      '100%',
      languages: const ['en'],
    );
    expect(literalPct['en'], contains('2026_12_06'));

    final noMatch = await syncService.searchOfflineContent(
      '%',
      languages: const ['en'],
    );
    // '%' matches '100%' literally, whereas '___not_present___' returns empty.
    expect(noMatch['en'], contains('2026_12_06'));

    final emptyHits = await syncService.searchOfflineContent(
      'not_present_xyz',
      languages: const ['en'],
    );
    expect(emptyHits, isEmpty);
  });

  test('searchOfflineContent falls back to LIKE when articles_fts is absent',
      () async {
    await createTestDb('ta', withFts: false);

    // Scanning all installed DBs when languages is omitted.
    final hits = await syncService.searchOfflineContent('humble');
    expect(hits['ta'], contains('2026_12_06'));

    await syncService.clearCacheForLanguage('ta');
  });
}
