import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/user_preference.dart';
import 'package:mobile/features/bible/controllers/bible_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:mobile/features/engines/scripture/services/local_bible_service.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _Mirrors implements HttpClientAdapter {
  _Mirrors(this.respond);

  final Future<String> Function(int) respond;
  int calls = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final response = respond(++calls)
        .then((text) => ResponseBody.fromString(text, 200));
    if (cancelFuture == null) return response;
    return Future.any([
      response,
      cancelFuture.then<ResponseBody>((_) =>
          throw DioException(requestOptions: options, type: DioExceptionType.cancel)),
    ]);
  }

  @override
  void close({bool force = false}) {}
}

const _bible =
    '{"books":[{"b":1,"n":"Genesis","ch":[["First",null,"Third"]]}]}';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfi;
  late Directory dir;
  final web = BibleDownloadManager.getMeta('WEB');

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    dir = await Directory.systemTemp.createTemp('bible_download_test');
    LocalBibleService.overrideDbPath = '${dir.path}/bible.db';
    await LocalBibleService.resetForTest();
  });

  tearDown(() async {
    LocalBibleService.overrideDbPath = null;
    await LocalBibleService.resetForTest();
    await dir.delete(recursive: true);
  });

  test(
    'duplicate downloads wait for the same install and try a second mirror',
    () async {
      final response = Completer<String>();
      final fixture = _Mirrors(
        (call) async =>
            call == 1 ? '<html>not a Bible</html>' : await response.future,
      );
      final downloads = BibleDownloadManager.forTesting(
        () => Dio()..httpClientAdapter = fixture,
      );
      final first = downloads.downloadVersion(web);
      final second = downloads.downloadVersion(web);
      expect(identical(first, second), isTrue);
      expect(downloads.isInstalled('WEB'), isFalse);
      response.complete(_bible);
      expect(await first, isTrue);
      expect(await second, isTrue);
      expect(fixture.calls, 2);
      expect(downloads.isInstalled('WEB'), isTrue);
      final rows = await LocalBibleService().getChapter('WEB', 'Genesis', 1);
      expect(rows.map((row) => row['verse']), [1, 3]);
    },
  );

  test('sign-out deletes the open database and the same manager downloads again', () async {
    final fixture = _Mirrors((_) async => _bible);
    final downloads = BibleDownloadManager.forTesting(
      () => Dio()..httpClientAdapter = fixture,
    );
    final storage = LocalBibleService();
    expect(await downloads.downloadVersion(web), isTrue);
    expect(await storage.getInstalledVersionIds(), contains(web.id));

    await downloads.clearForSignOut();
    expect(File(LocalBibleService.overrideDbPath!).existsSync(), isFalse);
    expect(downloads.isInstalled(web.id), isFalse);
    // The storage API also lists online-only editions; they are not downloads.
    expect(await storage.getInstalledVersionIds(), isNot(contains(web.id)));
    expect(await storage.hasVerses(web.id), isFalse);

    expect(await downloads.downloadVersion(web), isTrue);
    expect(fixture.calls, 2);
    expect(await storage.getInstalledVersionIds(), contains(web.id));
    expect(await storage.getChapter(web.id, 'Genesis', 1), hasLength(2));
  });

  test('sign-out aborts an in-flight download before a fresh download', () async {
    final entered = Completer<void>();
    final stale = Completer<String>();
    final fixture = _Mirrors((call) async {
      if (call > 1) return _bible;
      entered.complete();
      return stale.future;
    });
    final downloads = BibleDownloadManager.forTesting(
      () => Dio()..httpClientAdapter = fixture,
    );
    final downloading = downloads.downloadVersion(web);
    await Future.any<void>([
      entered.future,
      downloading.then<void>((installed) {
        throw StateError('Download ended before requesting bytes: $installed');
      }),
    ]).timeout(const Duration(seconds: 5));

    await downloads.clearForSignOut().timeout(const Duration(seconds: 3));
    expect(await downloading, isFalse);
    stale.complete(_bible);
    expect(downloads.downloadingIds, isEmpty);
    expect(await LocalBibleService().getInstalledVersionIds(), isNot(contains(web.id)));
    expect(await LocalBibleService().hasVerses(web.id), isFalse);

    expect(await downloads.downloadVersion(web), isTrue);
    expect(fixture.calls, 2);
  });

  test('a broken replacement does not erase a readable copy', () async {
    var broken = false;
    final fixture = _Mirrors((_) async => broken ? '{"books":[]}' : _bible);
    final downloads = BibleDownloadManager.forTesting(
      () => Dio()..httpClientAdapter = fixture,
    );
    expect(await downloads.downloadVersion(web), isTrue);
    broken = true;
    expect(await downloads.downloadVersion(web, repair: true), isFalse);
    expect(downloads.isInstalled('WEB'), isTrue);
    expect(
      await LocalBibleService().getChapter('WEB', 'Genesis', 1),
      hasLength(2),
    );
  });

  test('reader waits for an explicitly selected translation before loading the chapter', () async {
    final requested = Completer<void>();
    final response = Completer<String>();
    final fixture = _Mirrors((_) {
      requested.complete();
      return response.future;
    });
    final downloads = BibleDownloadManager.forTesting(
      () => Dio()..httpClientAdapter = fixture,
    );
    final reader = BibleController(
      initialVersionId: 'WEB',
      initialBook: 'Genesis',
      initialChapter: 1,
      initialVerse: null,
      saveProgress: false,
      downloads: downloads,
    );
    addTearDown(reader.dispose);

    final openReader = reader.init();
    await requested.future.timeout(const Duration(seconds: 5));
    expect(reader.state.isLoading, isTrue);
    expect(reader.state.chapterEmpty, isFalse);
    expect(reader.state.verses, isEmpty);
    response.complete(_bible);
    await openReader;
    expect(reader.state.isLoading, isFalse);
    expect(reader.state.chapterEmpty, isFalse);
    expect(reader.state.verses.map((v) => v.text), ['First', 'Third']);
  });

  test(
    'a failed reader download can retry, and a removed copy stays removed',
    () async {
      var offline = true;
      final fixture = _Mirrors((_) async => offline ? '{"books":[]}' : _bible);
      final downloads = BibleDownloadManager.forTesting(
        () => Dio()..httpClientAdapter = fixture,
      );
      final reader = BibleController(
        initialVersionId: 'WEB',
        initialBook: 'Genesis',
        initialChapter: 1,
        initialVerse: null,
        saveProgress: false,
        downloads: downloads,
      );
      addTearDown(reader.dispose);
      await reader.init();
      expect(reader.downloadFailed, isTrue);
      expect(reader.state.isLoading, isFalse);

      offline = false;
      await reader.retryCurrentChapter();
      expect(reader.downloadFailed, isFalse);
      expect(reader.state.verses, hasLength(2));

      await downloads.removeVersion('WEB');
      await downloads.refreshInstalledList();
      expect(downloads.isInstalled('WEB'), isFalse);
    },
  );

  test(
    'read online skips a full download and can use cached chapter text',
    () async {
      final fixture = _Mirrors((_) async => _bible);
      final downloads = BibleDownloadManager.forTesting(
        () => Dio()..httpClientAdapter = fixture,
      );
      await LocalBibleService().insertVerses('WEB', [
        {
          'bookNumber': 1,
          'bookName': 'Genesis',
          'chapter': 1,
          'verse': 1,
          'text': 'Cached',
        },
      ]);
      await downloads.setReadOnline('WEB', true);
      final reader = BibleController(
        initialVersionId: 'WEB',
        initialBook: 'Genesis',
        initialChapter: 1,
        initialVerse: null,
        saveProgress: false,
        downloads: downloads,
      );
      addTearDown(reader.dispose);
      await reader.init();
      expect(reader.state.verses.single.text, 'Cached');
      expect(fixture.calls, 0);
      expect(downloads.isInstalled('WEB'), isFalse);
    },
  );

  test('missing remote editions are not offered but installed copies remain usable', () async {
    final bsb = BibleDownloadManager.getMeta('BSB');
    final service = LocalBibleService();
    await service.insertVerses(bsb.id, [
      {'bookNumber': 43, 'bookName': 'John', 'chapter': 1, 'verse': 1, 'text': 'Local copy'},
    ]);
    await service.registerInstalledVersion(id: bsb.id, name: bsb.name,
      language: bsb.language, languageCode: bsb.languageCode, sizeDisplay: bsb.sizeDisplay);
    final downloads = BibleDownloadManager.forTesting(
      () => throw StateError('Unavailable source must not go to the network'),
    );
    expect(await downloads.downloadVersion(bsb), isFalse);
    await downloads.refreshInstalledList();
    expect(downloads.isInstalled(bsb.id), isTrue);
    expect(BibleDownloadManager.availableVersions(), isNot(contains(bsb)));
    expect(BibleDownloadManager.availableVersions(installedIds: downloads.installedIds), contains(bsb));
    final reader = BibleController(initialVersionId: bsb.id, initialBook: null,
      initialChapter: null, initialVerse: null, saveProgress: false, downloads: downloads);
    addTearDown(reader.dispose);
    await reader.init();
    expect(reader.state.selectedVersion?.shortname, 'BSB');
    expect(reader.state.currentBook, 'John');
    expect(reader.state.verses.single.text, 'Local copy');
  });

  test('an intentionally empty Bible preference survives reload', () {
    const preference = UserPreference(
      languages: ['ro'],
      primaryBibleVersionId: '',
    );
    final restored = UserPreference.fromJson(preference.toJson());
    expect(restored.languages, ['ro']);
    expect(restored.primaryBibleVersionId, isEmpty);
  });
}
