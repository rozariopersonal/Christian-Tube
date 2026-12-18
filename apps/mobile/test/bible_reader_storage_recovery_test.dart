import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:mobile/features/engines/scripture/services/bible_recent_versions_service.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/engines/scripture/services/local_bible_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/engines/scripture/adapters/sqlite_bible_data_adapter.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _UnavailableChapterService extends Fake implements LocalBibleService {
  @override
  Future<List<Map<String, dynamic>>> getChapter(
    String versionId, String bookName, int chapter, {
    bool allowMissingChapterStream = false,
  }) async => [];
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfi;

  test('read online can fetch a chapter when the local Bible database cannot open', () async {
    final folder = await Directory.systemTemp.createTemp('bible_unavailable_db_');
    addTearDown(() => folder.delete(recursive: true));
    final requests = <Uri>[];
    final chapterClient = Dio();
    addTearDown(() => chapterClient.close(force: true));
    chapterClient.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      requests.add(options.uri);
      handler.resolve(Response<dynamic>(
        requestOptions: options,
        data: [{'verse': 1, 'text': 'This chapter came from the fixture.'}],
        statusCode: 200,
      ));
    }));

    // A directory cannot be opened as a SQLite database file.
    final adapter = SqliteBibleDataAdapter(
      overrideDbPath: folder.path,
      chapterClientForTesting: chapterClient,
    );
    addTearDown(adapter.close);
    await expectLater(adapter.getChapter('WEB', 'John', 3), throwsA(isA<DatabaseException>()));
    expect(requests, isEmpty);

    final chapter = await adapter.getChapter('WEB', 'John', 3, allowMissingChapterStream: true);
    expect(chapter.single['text'], 'This chapter came from the fixture.');
    expect(requests.single.path, endsWith('/bibles/web/43/3.json'));
  });

  for (final succeeds in [true, false]) {
  test('reader records only a loaded translation (success: $succeeds)', () async {
    SharedPreferences.setMockInitialValues({});
    final folder = await Directory.systemTemp.createTemp('bible_download_switch_');
    LocalBibleService.overrideDbPath = '${folder.path}/reader.db';
    addTearDown(() async {
      LocalBibleService.overrideDbPath = null;
      await LocalBibleService.resetForTest();
      await folder.delete(recursive: true);
    });

    await LocalBibleService.resetForTest();
    final service = LocalBibleService();
    await service.registerInstalledVersion(
      id: 'WEB', name: 'World English Bible', language: 'English',
      languageCode: 'en', sizeDisplay: '1 MB',
    );
    await service.insertVerses('WEB', [
      {'bookNumber': 43, 'bookName': 'John', 'chapter': 2, 'verse': 1, 'text': 'Original chapter'},
    ]);

    final requested = Completer<void>();
    final response = Completer<List<int>>();
    final downloads = BibleDownloadManager.forTesting(() {
      return Dio()..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) async {
        if (!requested.isCompleted) requested.complete();
        handler.resolve(Response<List<int>>(
          requestOptions: options, statusCode: 200, data: await response.future,
        ));
      }));
    });
    final reader = BibleController(
      initialVersionId: 'WEB', initialBook: 'John', initialChapter: 2,
      initialVerse: null, saveProgress: true, downloads: downloads,
      localBibleService: succeeds ? null : _UnavailableChapterService(),
    );
    addTearDown(reader.dispose);
    await reader.init();
    expect(reader.state.verses.single.text, 'Original chapter');
    await reader.selectVersion(reader.versions.firstWhere((v) => v.shortname == 'WEB'));
    expect(reader.state.verses.single.text, 'Original chapter');

    final switching = reader.selectVersion(reader.versions.firstWhere((v) => v.shortname == 'KJV'));
    await requested.future;
    expect(await BibleRecentVersionsService().getFrequencyMap(), isEmpty);
    expect(reader.state.selectedVersion?.shortname, 'WEB');
    expect(reader.state.verses.single.text, 'Original chapter');
    response.complete(utf8.encode('{"books":[{"b":43,"n":"John","ch":[[],["New translation"]]}]}'));
    await switching;
    if (!succeeds) {
      expect(reader.state.selectedVersion?.shortname, 'WEB');
      expect(reader.state.verses.single.text, 'Original chapter');
      expect(await BibleRecentVersionsService().getFrequencyMap(), isEmpty);
      return;
    }
    expect(reader.state.selectedVersion?.shortname, 'KJV');
    expect(reader.state.currentBook, 'John');
    expect(reader.state.currentChapter, 2);
    expect(reader.state.verses.single.text, 'New translation');
    final prefs = await SharedPreferences.getInstance();
    final selections = prefs.getKeys().where((key) => key.startsWith('bible_reader_selection_'));
    expect(selections.map(prefs.getString), contains('KJV'));
    expect(await BibleRecentVersionsService().getFrequencyMap(), {'KJV': 1});
  });
  }

}
