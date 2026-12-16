import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/models/bible_book.dart';
import 'package:mobile/features/engines/scripture/adapters/sqlite_bible_data_adapter.dart';
import 'package:mobile/features/engines/scripture/adapters/web_bible_data_adapter.dart';
import 'package:mobile/features/engines/scripture/services/online_bible_service.dart';
import 'package:mobile/features/engines/scripture/widgets/compare_version_picker_sheet.dart';
import 'package:mobile/shared/ui/bible_version_picker_sheet.dart';
import 'package:path/path.dart' as p;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _AllowAllHttpOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    return super.createHttpClient(context)
      ..badCertificateCallback = (cert, host, port) => true;
  }
}

class _BackendProxyFixtureAdapter implements HttpClientAdapter {
  int requestCount = 0;
  final Map<int, int> requestCountsByChapter = {};

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requestCount++;
    final segments = options.uri.pathSegments;
    final versionId = segments.length >= 4 ? segments[segments.length - 3] : 'MSG';
    final bookNum = int.tryParse(segments.length >= 2 ? segments[segments.length - 2] : '1') ?? 1;
    final chapter = int.tryParse(segments.isNotEmpty ? segments.last : '1') ?? 1;
    requestCountsByChapter.update(
      chapter,
      (count) => count + 1,
      ifAbsent: () => 1,
    );

    final verses = <Map<String, dynamic>>[
      {
        'version_id': versionId,
        'book_name': 'Genesis',
        'book_number': bookNum,
        'chapter': chapter,
        'verse': 1,
        'verse_end': 2,
        'verse_span': '1-2',
        'text': 'Verse 1',
      },
      for (var verse = 2; verse <= 6; verse++)
        {
          'version_id': versionId,
          'book_name': 'Genesis',
          'book_number': bookNum,
          'chapter': chapter,
          'verse': verse,
          'text': 'Verse $verse',
        },
    ];
    return ResponseBody.fromString(
      jsonEncode({
        'versionId': versionId,
        'bookNumber': bookNum,
        'chapter': chapter,
        'provider': 'youversion',
        'verses': verses,
      }),
      200,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    );
  }

  @override
  void close({bool force = false}) {}
}

class _HttpStatusFixtureAdapter implements HttpClientAdapter {
  final int statusCode;
  final String body;
  final Map<String, List<String>> headers;

  _HttpStatusFixtureAdapter(
    this.statusCode, {
    this.body = 'Rate limit exceeded.',
    this.headers = const {Headers.contentTypeHeader: ['text/plain']},
  });

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
        body,
        statusCode,
        headers: headers,
      );

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = _AllowAllHttpOverrides();
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfi;

  group('OnlineBibleService Registry & Config Tests', () {
    test('isOnlineVersion detects all target English and Indian versions', () {
      final expectedOnline = [
        'NASB', 'NLT', 'MSG', 'NIV', 'AMP',
        'HIN_HCV', 'TAM_TCV', 'TEL_TCV', 'MAL_MCV', 'KAN_KCV',
        'BEN_BCV', 'MAR_MCV', 'PAN_PCV', 'URD_UCV', 'GUJ_IRV', 'ASM_IRV'
      ];

      for (final id in expectedOnline) {
        expect(OnlineBibleService.isOnlineVersion(id), isTrue,
            reason: '$id should be recognized as an online version');
        expect(OnlineBibleService.isOnlineVersion(id.toLowerCase()), isTrue,
            reason: '${id.toLowerCase()} should be case-insensitively recognized');
      }

      expect(OnlineBibleService.isOnlineVersion('KJV'), isFalse);
      expect(OnlineBibleService.isOnlineVersion('WEB'), isFalse);
      expect(OnlineBibleService.isOnlineVersion('UNKNOWN_VERSION'), isFalse);
    });

    test('onlineVersionIds includes NASB, NLT, MSG, NIV, AMP', () {
      final ids = OnlineBibleService.onlineVersionIds;
      expect(ids.contains('NASB'), isTrue);
      expect(ids.contains('NLT'), isTrue);
      expect(ids.contains('MSG'), isTrue);
      expect(ids.contains('NIV'), isTrue);
      expect(ids.contains('AMP'), isTrue);
      expect(ids.contains('TAM_TCV'), isTrue);
      expect(ids.contains('HIN_HCV'), isTrue);
    });

    test('NASB and Indian YouVersion configs have valid provider configurations', () {
      final nasb = OnlineBibleService.getConfig('NASB');
      expect(nasb, isNotNull);
      expect(nasb!.provider, equals(OnlineProvider.youVersion));
      expect(nasb.apiBibleId, equals('b8ee27bcd1cae43a-01'));
      expect(nasb.youVersionId, equals(100));
      expect(nasb.fallbackProvider, equals(OnlineProvider.apiBible));

      for (final yvId in ['HIN_HCV', 'TAM_TCV', 'MAL_MCV', 'BEN_BCV', 'GUJ_IRV', 'ASM_IRV']) {
        final cfg = OnlineBibleService.getConfig(yvId);
        expect(cfg, isNotNull, reason: '$yvId should exist');
        expect(cfg!.provider, equals(OnlineProvider.youVersion));
        expect(cfg.youVersionId, greaterThan(0));
      }

      final nlt = OnlineBibleService.getConfig('NLT');
      expect(nlt, isNotNull);
      expect(nlt!.apiBibleId, equals('d6e14a625393b4da-01'));

      final msg = OnlineBibleService.getConfig('MSG');
      expect(msg, isNotNull);
      expect(msg!.apiBibleId, equals('6f11a7de016f942e-01'));

      final niv = OnlineBibleService.getConfig('NIV');
      expect(niv, isNotNull);
      expect(niv!.provider, equals(OnlineProvider.youVersion));
      expect(niv.youVersionId, equals(111));
    });
  });

  group('WebBibleDataAdapter Online Integration Tests', () {
    late WebBibleDataAdapter adapter;

    setUp(() async {
      adapter = WebBibleDataAdapter();
      await adapter.initialize();
    });

    tearDown(() async {
      await adapter.close();
    });

    test('getInstalledVersionIds includes online versions', () async {
      final ids = await adapter.getInstalledVersionIds();
      expect(ids.contains('NASB'), isTrue);
      expect(ids.contains('NLT'), isTrue);
      expect(ids.contains('MSG'), isTrue);
      expect(ids.contains('TAM_TCV'), isTrue);
      expect(ids.contains('HIN_HCV'), isTrue);
    });

    test('hasVerses returns true for online versions', () async {
      expect(await adapter.hasVerses('NASB'), isTrue);
      expect(await adapter.hasVerses('nlt'), isTrue);
      expect(await adapter.hasVerses('MSG'), isTrue);
      expect(await adapter.hasVerses('HIN_HCV'), isTrue);
    });

    test('getChapterVerseCounts provides fallback counts for online versions', () async {
      final counts = await adapter.getChapterVerseCounts('NASB');
      expect(counts, isNotEmpty);
      expect(counts.length, equals(66)); // 66 books of canon
    });
  });

  group('OnlineBibleService Live Chapter Fetching', () {
    test('fetches John 3 (book 43, ch 3) for NASB from API.Bible', () async {
      final verses = await OnlineBibleService.fetchLiveChapter('NASB', 43, 3);
      if (verses.isEmpty && OnlineBibleService.isRateLimited('NASB')) {
        markTestSkipped('NASB API rate limit reached (403/429)');
        return;
      }
      expect(verses, isNotEmpty);
      final v16 = verses.where((v) => v['verse'] == 16).firstOrNull;
      expect(v16, isNotNull);
      expect((v16!['text'] as String).toLowerCase(), contains('begotten son'));
    }, timeout: const Timeout(Duration(seconds: 25)),
        skip: 'Live Bible APIs currently return HTTP 403 and 429.');

    test('fetches Genesis 1 (book 1, ch 1) for MSG with clubbed verse spans', () async {
      final verses = await OnlineBibleService.fetchLiveChapter('MSG', 1, 1);
      if (verses.isEmpty && OnlineBibleService.isUnavailable('MSG')) {
        markTestSkipped(
          'MSG API.Bible request is unavailable (access denied or rate limited).',
        );
        return;
      }
      expect(verses, isNotEmpty);
      expect(verses.length, greaterThan(5));
      final v1 = verses.where((v) => v['verse'] == 1).firstOrNull;
      expect(v1, isNotNull);
      expect((v1!['text'] as String).isNotEmpty, isTrue);
      expect(v1['verse_span'], isNotNull);
    }, timeout: const Timeout(Duration(seconds: 25)),
        skip: 'Live Bible APIs currently return HTTP 403 and 429.');

    test('tracks rate limit state and clears cleanly', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      expect(OnlineBibleService.isRateLimited('MSG'), isFalse);

      OnlineBibleService.markRateLimitedForTest('MSG');
      expect(OnlineBibleService.isRateLimited('msg'), isTrue);

      OnlineBibleService.markRateLimitedForTest(
        'NASB',
        const Duration(milliseconds: -1),
      );
      expect(OnlineBibleService.isRateLimited('NASB'), isFalse);

      OnlineBibleService.clearRateLimitStateForTest();
      expect(OnlineBibleService.isRateLimited('MSG'), isFalse);

      OnlineBibleService.markRateLimitedForTest('NLT');
      final skipped = await OnlineBibleService.fetchLiveChapter('NLT', 1, 1);
      expect(skipped, isEmpty);
      OnlineBibleService.clearRateLimitStateForTest();
    });

    test('marks a version unavailable after a provider 429 response', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(429),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final verses = await OnlineBibleService.fetchLiveChapter('NLT', 42, 6);

      expect(verses, isEmpty);
      expect(OnlineBibleService.isUnavailable('nlt'), isTrue);
      expect(OnlineBibleService.isRateLimited('NLT'), isTrue);
      expect(OnlineBibleService.unavailableLabel('NLT'), 'Unavailable');
    });

    test('honors Retry-After header and deterministic clock expiry', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      var fakeNow = DateTime.utc(2026, 12, 1, 12, 0, 0);
      OnlineBibleService.nowProvider = () => fakeNow;
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          429,
          headers: {
            Headers.contentTypeHeader: ['text/plain'],
            'retry-after': ['45'],
          },
        ),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      await OnlineBibleService.fetchLiveChapter('NLT', 1, 2);
      expect(OnlineBibleService.isRateLimited('NLT'), isTrue);

      fakeNow = fakeNow.add(const Duration(seconds: 44));
      expect(OnlineBibleService.isRateLimited('NLT'), isTrue);

      fakeNow = fakeNow.add(const Duration(seconds: 1));
      expect(OnlineBibleService.isRateLimited('NLT'), isFalse);
      expect(OnlineBibleService.unavailableLabel('NLT'), isNull);
    });

    test('classifies 403 quota body as rateLimited and 403 permission body as accessUnavailable',
        () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          403,
          body: jsonEncode({'message': 'API rate limit exceeded'}),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      await OnlineBibleService.fetchLiveChapter('MSG', 1, 2);
      expect(OnlineBibleService.isRateLimited('MSG'), isTrue);
      expect(OnlineBibleService.unavailableLabel('MSG'), 'Unavailable');

      OnlineBibleService.clearRateLimitStateForTest();
      OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          403,
          body: jsonEncode({'message': 'Not authorized for this translation'}),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );

      await OnlineBibleService.fetchLiveChapter('MSG', 1, 3);
      expect(OnlineBibleService.isRateLimited('MSG'), isFalse);
      expect(OnlineBibleService.unavailableLabel('MSG'), 'Access unavailable');
    });

    test('marks NASB rateLimited on backend 429 and clears on subsequent 200 recovery', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          429,
          body: jsonEncode({'message': 'Too many requests'}),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final failed = await OnlineBibleService.fetchLiveChapter('NASB', 1, 4);
      expect(failed, isEmpty);
      expect(OnlineBibleService.isRateLimited('NASB'), isTrue);
      expect(OnlineBibleService.unavailableLabel('NASB'), 'Unavailable');

      OnlineBibleService.clearRateLimitStateForTest();
      OnlineBibleService.swapHttpClientAdapter(_BackendProxyFixtureAdapter());

      final recovered = await OnlineBibleService.fetchLiveChapter('NASB', 1, 5);
      expect(recovered, isNotEmpty);
      expect(OnlineBibleService.isUnavailable('NASB'), isFalse);
    });

    test('memory cache hit does not clear active rate limit state', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(_BackendProxyFixtureAdapter());
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final cached = await OnlineBibleService.fetchLiveChapter('NLT', 1, 6);
      expect(cached, isNotEmpty);

      OnlineBibleService.markRateLimitedForTest('NLT');
      final fromCache = await OnlineBibleService.fetchLiveChapter('NLT', 1, 6);
      expect(fromCache, isNotEmpty);
      expect(OnlineBibleService.isRateLimited('NLT'), isTrue);
    });

    test('parses MSG chapter responses with clubbed verse spans', () async {
      final previous = OnlineBibleService.swapHttpClientAdapter(_BackendProxyFixtureAdapter());
      try {
        final verses = await OnlineBibleService.fetchLiveChapter('MSG', 1, 1);
        expect(verses, hasLength(6));
        expect(verses.first['text'], 'Verse 1');
        expect(verses.first['verse_span'], '1-2');
        expect(verses.first['verse_end'], 2);
      } finally {
        OnlineBibleService.swapHttpClientAdapter(previous);
      }
    });

    test('WebBibleDataAdapter persists online chapters in SharedPreferences LRU cache across restarts', () async {
      SharedPreferences.setMockInitialValues({});
      OnlineBibleService.clearRateLimitStateForTest();
      final fixture = _BackendProxyFixtureAdapter();
      final previous = OnlineBibleService.swapHttpClientAdapter(fixture);
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final adapter1 = WebBibleDataAdapter();
      await adapter1.initialize();
      final firstRead = await adapter1.getChapter('NIV', 'Genesis', 9);
      expect(firstRead, hasLength(6));
      expect(firstRead.first['verse_span'], '1-2');
      await adapter1.close();

      final callsAfterFirstRead = fixture.requestCount;
      expect(callsAfterFirstRead, greaterThanOrEqualTo(1));

      // New adapter instance (simulating page reload) reads from SharedPreferences without hitting backend
      final adapter2 = WebBibleDataAdapter();
      await adapter2.initialize();
      final secondRead = await adapter2.getChapter('NIV', 'Genesis', 9);
      expect(secondRead, hasLength(6));
      expect(secondRead.first['verse_span'], '1-2');
      expect(fixture.requestCount, equals(callsAfterFirstRead));
      await adapter2.close();
    });
  });

  group('Canonical Bible Chapter Navigation Helpers', () {
    test('nextBibleChapter navigates within same book and across book boundaries', () {
      // Normal progression
      expect(nextBibleChapter(1, 1), equals((1, 2))); // Gen 1 -> Gen 2
      expect(nextBibleChapter(43, 14), equals((43, 15))); // John 14 -> John 15

      // Book boundary transition
      expect(nextBibleChapter(1, 50), equals((2, 1))); // Gen 50 -> Ex 1
      expect(nextBibleChapter(43, 21), equals((44, 1))); // John 21 -> Acts 1

      // Canon boundary
      expect(nextBibleChapter(66, 22), isNull); // End of Revelation
    });

    test('prevBibleChapter navigates backwards within same book and across book boundaries', () {
      // Normal progression
      expect(prevBibleChapter(1, 2), equals((1, 1))); // Gen 2 -> Gen 1
      expect(prevBibleChapter(43, 15), equals((43, 14))); // John 15 -> John 14

      // Book boundary transition
      expect(prevBibleChapter(2, 1), equals((1, 50))); // Ex 1 -> Gen 50 (50 chs in Genesis)
      expect(prevBibleChapter(44, 1), equals((43, 21))); // Acts 1 -> John 21 (21 chs in John)

      // Canon boundary
      expect(prevBibleChapter(1, 1), isNull); // Start of Genesis
    });
  });

  group('OnlineBibleService Adjacent Prefetching', () {
    test('prefetchAdjacentChapters dispatches background fetch and populates listener', () async {
      final loaded = <(int, int)>[];
      void listener(String versionId, int bookNumber, int chapter, List<Map<String, dynamic>> verses) {
        if (versionId == 'NASB') {
          loaded.add((bookNumber, chapter));
        }
      }

      OnlineBibleService.addChapterListener(listener);

      // Trigger prefetch around John 14 (book 43, ch 14)
      OnlineBibleService.prefetchAdjacentChapters('NASB', 43, 14, radius: 1);

      // Wait a moment for background queue to drain
      await Future<void>.delayed(const Duration(seconds: 4));

      OnlineBibleService.removeChapterListener(listener);

      // At least John 15 or John 13 should have loaded through the queue
      expect(loaded, isNotEmpty);
      expect(loaded.any((item) => item.$1 == 43 && (item.$2 == 13 || item.$2 == 15)), isTrue);
    }, timeout: const Timeout(Duration(seconds: 25)),
        skip: 'Live Bible APIs currently return HTTP 403 and 429.');
  });

  group('BibleVersionPickerSheet Rate Limit UI', () {
    testWidgets('disables rate-limited online version and shows API limit reached',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'bible_recent_versions': ['NASB', 'BSB'],
      });
      OnlineBibleService.clearRateLimitStateForTest();
      OnlineBibleService.markRateLimitedForTest('NASB');
      addTearDown(OnlineBibleService.clearRateLimitStateForTest);

      String? selected;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.light]),
          home: Scaffold(
            body: BibleVersionPickerSheet(
              activeVersionId: 'BSB',
              installedIdsOverride: const {'BSB', 'NASB'},
              onSelectVersion: (id) => selected = id,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Unavailable'), findsWidgets);
      await tester.tap(find.text('NASB').last);
      await tester.pumpAndSettle();
      expect(selected, isNull);
    });

    testWidgets('disables a temporarily unavailable version after status changes',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'bible_recent_versions': const ['MSG', 'BSB'],
      });
      OnlineBibleService.clearRateLimitStateForTest();
      addTearDown(OnlineBibleService.clearRateLimitStateForTest);

      String? selected;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.light]),
          home: Scaffold(
            body: BibleVersionPickerSheet(
              activeVersionId: 'BSB',
              installedIdsOverride: const {'BSB', 'MSG'},
              onSelectVersion: (id) => selected = id,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      OnlineBibleService.markUnavailableForTest('MSG');
      await tester.pump();
      expect(find.text('Temporarily unavailable'), findsOneWidget);

      await tester.tap(find.text('MSG').last);
      await tester.pumpAndSettle();
      expect(selected, isNull);
    });

    testWidgets('CompareVersionPickerSheet disables unavailable versions and updates reactively',
        (tester) async {
      OnlineBibleService.clearRateLimitStateForTest();
      addTearDown(OnlineBibleService.clearRateLimitStateForTest);

      String? selectedComparison;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(extensions: const [AppTokens.light]),
          home: Scaffold(
            body: CompareVersionPickerSheet(
              activeVersionId: 'BSB',
              currentComparisonId: null,
              onSelectComparison: (id) => selectedComparison = id,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      OnlineBibleService.markRateLimitedForTest('NASB');
      await tester.pump();

      if (find.text('NASB').evaluate().isNotEmpty) {
        expect(find.text('Unavailable'), findsOneWidget);
        await tester.tap(find.text('NASB').first);
        await tester.pumpAndSettle();
        expect(selectedComparison, isNull);
      }
    });

    test('ensureAvailabilityChecked disables all rate-limited provider versions from backend status',
        () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          200,
          body: jsonEncode({
            'providers': {
              'apibible': {
                'configured': true,
                'inCooldown': true,
                'reason': 'rateLimited',
                'retryAfterSec': 300,
              },
              'youversion': {
                'configured': true,
                'inCooldown': false,
                'reason': null,
                'retryAfterSec': 0,
              },
            },
          }),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      await OnlineBibleService.ensureAvailabilityChecked(force: true);

      expect(OnlineBibleService.isUnavailable('MSG'), isTrue);
      expect(OnlineBibleService.unavailableLabel('MSG'), 'Unavailable');
      expect(OnlineBibleService.isUnavailable('TEL_TCV'), isTrue);
      expect(OnlineBibleService.unavailableLabel('TEL_TCV'), 'Unavailable');
      expect(OnlineBibleService.isUnavailable('NLT'), isTrue);
      expect(OnlineBibleService.isUnavailable('TAM_TCV'), isFalse);
      expect(OnlineBibleService.isUnavailable('NIV'), isFalse);
      expect(OnlineBibleService.isUnavailable('NASB'), isFalse);

      // Recovery: backend reports apibible recovered & youversion unconfigured
      OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          200,
          body: jsonEncode({
            'providers': {
              'apibible': {
                'configured': true,
                'inCooldown': false,
                'reason': null,
                'retryAfterSec': 0,
              },
              'youversion': {
                'configured': false,
                'inCooldown': false,
                'reason': null,
                'retryAfterSec': 0,
              },
            },
          }),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );
      await OnlineBibleService.ensureAvailabilityChecked(force: true);
      expect(OnlineBibleService.isUnavailable('MSG'), isFalse);
      expect(OnlineBibleService.unavailableLabel('NIV'), 'Access unavailable');
    });
  });

  group('On-device SQLite & Web LRU Cache Tests', () {
    test('parseRetryAfter parses RFC 1123 HTTP-date headers', () {
      final now = DateTime.utc(2026, 12, 7, 12, 0, 0);
      final parsed = OnlineBibleService.parseRetryAfter(
        'Mon, 07 Dec 2026 12:02:30 GMT',
        now,
      );
      expect(parsed, equals(const Duration(seconds: 150)));
    });

    test('extracts faultstring on 403 and marks 503 as temporarilyUnavailable', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _HttpStatusFixtureAdapter(
          403,
          body: jsonEncode({'fault': {'faultstring': 'Invalid API key'}}),
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        ),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      await OnlineBibleService.fetchLiveChapter('AMP', 1, 2);
      expect(OnlineBibleService.unavailableLabel('AMP'), 'Access unavailable');

      OnlineBibleService.swapHttpClientAdapter(_HttpStatusFixtureAdapter(503, body: 'Down'));
      await OnlineBibleService.fetchLiveChapter('NIV', 1, 3);
      expect(OnlineBibleService.unavailableLabel('NIV'), 'Temporarily unavailable');
    });

    test('SqliteBibleDataAdapter persists online chapters with verse_span and cleans on deleteVersion',
        () async {
      final tempDir = await Directory.systemTemp.createTemp('online_sqlite_test_');
      final dbPath = p.join(tempDir.path, 'test.db');
      final fixture = _BackendProxyFixtureAdapter();
      final previous = OnlineBibleService.swapHttpClientAdapter(fixture);
      OnlineBibleService.clearRateLimitStateForTest();
      addTearDown(() async {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
        if (await tempDir.exists()) {
          await tempDir.delete(recursive: true);
        }
      });

      final adapter1 = SqliteBibleDataAdapter(overrideDbPath: dbPath);
      await adapter1.initialize();
      final ch1 = await adapter1.getChapter('NIV', 'Genesis', 12);
      expect(ch1, hasLength(6));
      expect(ch1.first['verse_span'], '1-2');
      expect(ch1.first['verse_end'], 2);
      expect(await adapter1.hasChapterLocally('NIV', 1, 12), isTrue);
      await adapter1.close();

      final callsAfterFirst = fixture.requestCountsByChapter[12] ?? 0;
      expect(callsAfterFirst, greaterThan(0));

      // Fresh adapter reads from SQLite online_chapters_cache without calling backend
      final adapter2 = SqliteBibleDataAdapter(overrideDbPath: dbPath);
      await adapter2.initialize();
      final ch2 = await adapter2.getChapter('NIV', 'Genesis', 12);
      expect(ch2, hasLength(6));
      expect(ch2.first['verse_span'], '1-2');
      expect(ch2.first['verse_end'], 2);
      expect(fixture.requestCountsByChapter[12], equals(callsAfterFirst));

      await adapter2.deleteVersion('NIV');
      await adapter2.close();

      // After deleteVersion, online_chapters_cache is cleared
      final adapter3 = SqliteBibleDataAdapter(overrideDbPath: dbPath);
      await adapter3.initialize();
      expect(await adapter3.hasChapterLocally('NIV', 1, 12), isFalse);
      await adapter3.close();
    });

    test('WebBibleDataAdapter evicts oldest chapters when exceeding 60-chapter LRU cap', () async {
      SharedPreferences.setMockInitialValues({});
      OnlineBibleService.clearRateLimitStateForTest();
      final fixture = _BackendProxyFixtureAdapter();
      final previous = OnlineBibleService.swapHttpClientAdapter(fixture);
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final adapter = WebBibleDataAdapter();
      await adapter.initialize();
      for (var ch = 1; ch <= 50; ch++) {
        await adapter.getChapter('TAM_TCV', 'Psalms', ch);
      }
      for (var ch = 1; ch <= 12; ch++) {
        await adapter.getChapter('TAM_TCV', 'Genesis', ch);
      }
      await adapter.close();

      final prefs = await SharedPreferences.getInstance();
      final index = prefs.getStringList('online_bible_lru_index') ?? const [];
      expect(index.length, equals(60));
      expect(prefs.containsKey('online_bible_ch_TAM_TCV_19_1'), isFalse);
      expect(prefs.containsKey('online_bible_ch_TAM_TCV_1_12'), isTrue);
    });

    test('WebBibleDataAdapter resolvePassage reads seeded verses', () async {
      final adapter = WebBibleDataAdapter();
      await adapter.initialize();
      final resolved = await adapter.resolvePassage(
        versionId: 'WEB',
        bookNumber: 43,
        chapter: 14,
        startVerse: 27,
      );
      expect(resolved, contains('Peace I leave with you'));
      await adapter.close();
    });
  });
}
