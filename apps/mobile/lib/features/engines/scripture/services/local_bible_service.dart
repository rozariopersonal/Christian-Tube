import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:sqflite/sqflite.dart';
import 'package:mobile/features/bible/models/bible_highlight.dart';
import 'package:mobile/features/engines/scripture/adapters/bible_data_adapter.dart';
import 'package:mobile/features/engines/scripture/adapters/sqlite_bible_data_adapter.dart';
import 'package:mobile/features/engines/scripture/adapters/web_bible_data_adapter.dart';

class LocalBibleService {
  static final LocalBibleService _instance = LocalBibleService._internal();
  factory LocalBibleService() => _instance;
  LocalBibleService._internal();

  BibleDataAdapter? _adapterInstance;
  Future<void>? _initializing;
  Future<void>? _resetting;

  static const databaseFileName = SqliteBibleDataAdapter.databaseFileName;

  @visibleForTesting
  static String? overrideDbPath;

  Future<BibleDataAdapter> _getAdapter() async {
    final reset = _resetting;
    if (reset != null) {
      await reset;
      return _getAdapter();
    }
    final opening = _initializing;
    if (opening != null) await opening;
    final adapter = _adapterInstance;
    if (adapter != null && _resetting == null) return adapter;
    await initialize();
    return _getAdapter();
  }

  @visibleForTesting
  static Future<void> resetForTest() async {
    final adapter = _instance._adapterInstance;
    _instance._adapterInstance = null;
    _instance._initializing = null;
    await adapter?.close();
    // Do not open the production database from a test teardown.
    if (overrideDbPath != null) await _instance.initialize();
  }

  Future<void> initialize() {
    final reset = _resetting;
    if (reset != null) return reset.then((_) => initialize());
    final pending = _initializing;
    if (pending != null) return pending;
    final adapter = _adapterInstance ??= kIsWeb
        ? WebBibleDataAdapter()
        : SqliteBibleDataAdapter(overrideDbPath: overrideDbPath);
    final operation = adapter.initialize();
    _initializing = operation;
    return operation.whenComplete(() {
      if (identical(_initializing, operation)) _initializing = null;
    });
  }

  /// Close the live connection before deleting its database. The next reader
  /// or download opens a fresh database, even without restarting the app.
  Future<void> clearForSignOut() {
    final pending = _resetting;
    if (pending != null) return pending;
    final reset = Completer<void>();
    _resetting = reset.future;
    unawaited(_wipeLocalStore(reset));
    return reset.future;
  }

  Future<void> _wipeLocalStore(Completer<void> reset) async {
    try {
      try {
        await _initializing;
      } catch (_) {
        // A failed open should not prevent removing the database.
      }
      final adapter = _adapterInstance;
      _adapterInstance = null;
      await adapter?.close();
      if (!kIsWeb) {
        await deleteDatabase(
          await SqliteBibleDataAdapter.databasePath(overrideDbPath),
        );
      }
      reset.complete();
    } catch (error, stack) {
      reset.completeError(error, stack);
    } finally {
      _resetting = null;
    }
  }

  Future<bool> hasVerses(String versionId) async {
    final adapter = await _getAdapter();
    return adapter.hasVerses(versionId);
  }

  Future<String?> resolvePassage({
    required String versionId,
    required int bookNumber,
    required int chapter,
    required int startVerse,
    int? endVerse,
  }) async {
    final adapter = await _getAdapter();
    return adapter.resolvePassage(
      versionId: versionId,
      bookNumber: bookNumber,
      chapter: chapter,
      startVerse: startVerse,
      endVerse: endVerse,
    );
  }

  String? resolvePassageSync({
    required String versionId,
    required int bookNumber,
    required int chapter,
    required int startVerse,
    int? endVerse,
  }) {
    if (_resetting != null) return null;
    return _adapterInstance?.resolvePassageSync(
      versionId: versionId,
      bookNumber: bookNumber,
      chapter: chapter,
      startVerse: startVerse,
      endVerse: endVerse,
    );
  }

  Future<Map<String, String>> resolvePassages({
    required String versionId,
    required List<(int bookNumber, int chapter, int verse, int? endVerse)> passages,
  }) async {
    final adapter = await _getAdapter();
    return adapter.resolvePassages(versionId: versionId, passages: passages);
  }

  Future<List<String>> getInstalledVersionIds() async {
    final adapter = await _getAdapter();
    return adapter.getInstalledVersionIds();
  }

  Future<List<Map<String, dynamic>>> getInstalledVersions() async {
    final adapter = await _getAdapter();
    return adapter.getInstalledVersions();
  }

  Future<void> registerInstalledVersion({
    required String id,
    required String name,
    required String language,
    required String languageCode,
    required String sizeDisplay,
  }) async {
    final adapter = await _getAdapter();
    return adapter.registerInstalledVersion(
      id: id,
      name: name,
      language: language,
      languageCode: languageCode,
      sizeDisplay: sizeDisplay,
    );
  }

  Future<void> insertVerses(String versionId, List<Map<String, dynamic>> verses) async {
    final adapter = await _getAdapter();
    return adapter.insertVerses(versionId, verses);
  }

  Future<void> deleteVersion(String versionId) async {
    final adapter = await _getAdapter();
    return adapter.deleteVersion(versionId);
  }

  Future<List<Map<String, dynamic>>> search(String versionId, String query, {int limit = 100}) async {
    final adapter = await _getAdapter();
    return adapter.search(versionId, query, limit: limit);
  }

  Future<List<Map<String, dynamic>>> getChapter(String versionId, String bookName, int chapter, {bool allowMissingChapterStream = false}) async {
    final adapter = await _getAdapter();
    if (allowMissingChapterStream && adapter is SqliteBibleDataAdapter) {
      return adapter.getChapter(versionId, bookName, chapter, allowMissingChapterStream: true);
    }
    return adapter.getChapter(versionId, bookName, chapter);
  }

  Future<List<List<int>>> getChapterVerseCounts(String versionId) async {
    final adapter = await _getAdapter();
    return adapter.getChapterVerseCounts(versionId);
  }

  Future<List<BibleHighlight>> loadHighlights() async {
    final adapter = await _getAdapter();
    return adapter.loadHighlights();
  }

  Future<void> saveHighlights(List<BibleHighlight> highlights) async {
    final adapter = await _getAdapter();
    return adapter.saveHighlights(highlights);
  }

  Future<void> clearHighlights() async {
    final adapter = await _getAdapter();
    return adapter.clearHighlights();
  }
}
