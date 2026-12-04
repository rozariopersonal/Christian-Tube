import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/models/bible_book.dart';
import 'package:mobile/features/engines/scripture/adapters/web_bible_data_adapter.dart';
import 'package:mobile/features/engines/scripture/services/online_bible_service.dart';
import 'package:mobile/features/engines/scripture/widgets/compare_version_picker_sheet.dart';
import 'package:mobile/shared/ui/bible_version_picker_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _AllowAllHttpOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    return super.createHttpClient(context)
      ..badCertificateCallback = (cert, host, port) => true;
  }
}

class _ApiBibleFixtureAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final content = <Map<String, dynamic>>[];
    for (var verse = 1; verse <= 6; verse++) {
      content.add({'name': 'verse', 'attrs': {'number': verse == 1 ? '1-2' : '$verse'}});
      content.add({'type': 'text', 'text': 'Verse $verse'});
    }
    return ResponseBody.fromString(jsonEncode({'data': {'content': content}}), 200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]});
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

class _SequenceHttpAdapter implements HttpClientAdapter {
  final ResponseBody Function(RequestOptions options) handler;

  _SequenceHttpAdapter(this.handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => handler(options);

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = _AllowAllHttpOverrides();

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

    test('NASB, NLT, and MSG configs have valid API configurations', () {
      final nasb = OnlineBibleService.getConfig('NASB');
      expect(nasb, isNotNull);
      expect(nasb!.provider, equals(OnlineProvider.apiBible));
      expect(nasb.apiBibleId, equals('b8ee27bcd1cae43a-01'));
      expect(nasb.youVersionId, equals(100));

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
    }, timeout: const Timeout(Duration(seconds: 25)));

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
      expect(OnlineBibleService.unavailableLabel('NLT'), 'API limit reached');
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
      expect(OnlineBibleService.unavailableLabel('MSG'), 'API limit reached');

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

    test('preserves primary 429 over fallback 503 and clears on fallback success', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(
        _SequenceHttpAdapter((options) {
          if (options.uri.host.contains('api.bible')) {
            return ResponseBody.fromString('Too many requests', 429, headers: {
              Headers.contentTypeHeader: ['text/plain'],
            });
          }
          return ResponseBody.fromString('Service unavailable', 503, headers: {
            Headers.contentTypeHeader: ['text/plain'],
          });
        }),
      );
      addTearDown(() {
        OnlineBibleService.swapHttpClientAdapter(previous);
        OnlineBibleService.clearRateLimitStateForTest();
      });

      final failed = await OnlineBibleService.fetchLiveChapter('NASB', 1, 4);
      expect(failed, isEmpty);
      expect(OnlineBibleService.isRateLimited('NASB'), isTrue);
      expect(OnlineBibleService.unavailableLabel('NASB'), 'API limit reached');

      OnlineBibleService.clearRateLimitStateForTest();
      OnlineBibleService.swapHttpClientAdapter(
        _SequenceHttpAdapter((options) {
          if (options.uri.host.contains('api.bible')) {
            return ResponseBody.fromString('Too many requests', 429, headers: {
              Headers.contentTypeHeader: ['text/plain'],
            });
          }
          return ResponseBody.fromString(
            jsonEncode({
              'content': '<span class="yv-v" v="1"></span>In the beginning',
            }),
            200,
            headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
          );
        }),
      );

      final recovered = await OnlineBibleService.fetchLiveChapter('NASB', 1, 5);
      expect(recovered, isNotEmpty);
      expect(OnlineBibleService.isUnavailable('NASB'), isFalse);
    });

    test('memory cache hit does not clear active rate limit state', () async {
      OnlineBibleService.clearRateLimitStateForTest();
      final previous = OnlineBibleService.swapHttpClientAdapter(_ApiBibleFixtureAdapter());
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
      final previous = OnlineBibleService.swapHttpClientAdapter(_ApiBibleFixtureAdapter());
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

      expect(find.text('API limit reached'), findsWidgets);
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
        expect(find.text('API limit reached'), findsOneWidget);
        await tester.tap(find.text('NASB').first);
        await tester.pumpAndSettle();
        expect(selectedComparison, isNull);
      }
    });
  });
}
