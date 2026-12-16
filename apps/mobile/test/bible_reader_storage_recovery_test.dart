import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/engines/scripture/adapters/sqlite_bible_data_adapter.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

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
}
