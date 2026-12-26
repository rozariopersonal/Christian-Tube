import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/features/bible/services/bible_audio_service.dart';

void main() {
  group('BibleAudioService', () {
    test('maps only exact supported translations and rejects unsupported ones', () {
      expect(BibleAudioService.helloAoIdForVersion('BSB'), 'BSB');
      expect(BibleAudioService.helloAoIdForVersion('bsb'), 'BSB');
      expect(BibleAudioService.helloAoIdForVersion('KJV'), 'eng_kjv');
      expect(BibleAudioService.helloAoIdForVersion('TAM_IRV'), 'tam_irv');
      expect(BibleAudioService.helloAoIdForVersion('VIETNAMESE'), 'vie_1934');
      expect(BibleAudioService.helloAoIdForVersion('HIN_IRV'), 'HINIRV');
      expect(BibleAudioService.helloAoIdForVersion('MAL1910'), 'mal_fbf');
      expect(BibleAudioService.helloAoIdForVersion('KOREAN'), 'kor_old');
      expect(BibleAudioService.helloAoIdForVersion('JAPKOUGO'), 'jpn_kou');
      expect(BibleAudioService.helloAoIdForVersion('CUT'), 'cmn_cuv');
      expect(BibleAudioService.helloAoIdForVersion('RIVEDUTA'), 'ita_riv');
      expect(BibleAudioService.helloAoIdForVersion('KAROLI'), 'hun_wp');
      expect(BibleAudioService.helloAoIdForVersion('BKR'), 'ces_bkr');

      expect(BibleAudioService.isVersionSupported('TAOBVSI'), isFalse);
      expect(BibleAudioService.isVersionSupported('WEB'), isFalse);
      expect(BibleAudioService.isVersionSupported('NASB'), isFalse);
      expect(BibleAudioService.isVersionSupported('NIV'), isFalse);
      expect(BibleAudioService.isVersionSupported(null), isFalse);
    });

    test('fetches backend Bible Brain audio and inline verse timings when configured', () async {
      final client = MockClient((request) async {
        final url = request.url.toString();
        if (url == 'https://api.example.com/bible/audio/status') {
          return http.Response(
            jsonEncode({
              'bibleBrainConfigured': true,
              'supportedVersionIds': ['TAOBVSI', 'WEB'],
            }),
            200,
          );
        }
        if (url == 'https://api.example.com/bible/audio/TAOBVSI/1/1') {
          return http.Response(
            jsonEncode({
              'versionId': 'TAOBVSI',
              'bookNumber': 1,
              'chapter': 1,
              'provider': 'biblebrain',
              'audioLinks': {
                'dramatized': 'https://cdn.example/tamov_gen1.mp3',
              },
              'timings': {
                'dramatized': [0.0, 5.2, 11.4],
              },
            }),
            200,
          );
        }
        return http.Response('Not found', 404);
      });

      final service = BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => 'https://api.example.com',
      );
      final results = await Future.wait([
        service.refreshBackendSupportedVersions(),
        service.refreshBackendSupportedVersions(),
      ]);
      expect(results, [true, true]);
      expect(service.isSupported('TAOBVSI'), isTrue);
      expect(BibleAudioService.formatNarratorName('dramatized'), 'Dramatized');
      expect(BibleAudioService.formatNarratorName('standard'), 'Standard');

      final chapter = await service.fetchChapterAudio(
        versionId: 'TAOBVSI',
        bookNumber: 1,
        chapter: 1,
      );
      final cachedChapter = await service.fetchChapterAudio(
        versionId: 'TAOBVSI',
        bookNumber: 1,
        chapter: 1,
      );
      expect(chapter, isNotNull);
      expect(cachedChapter, same(chapter));
      expect(chapter!.providerId, 'biblebrain');
      expect(chapter.isExpired, isFalse);
      expect(chapter.audioLinks['dramatized'], 'https://cdn.example/tamov_gen1.mp3');

      final expired = BibleChapterAudio(
        versionId: 'TAOBVSI',
        providerId: 'biblebrain',
        bookNumber: 1,
        chapter: 1,
        audioLinks: const {'dramatized': 'https://cdn.example/tamov_gen1.mp3'},
        expiresAt: DateTime.now().subtract(const Duration(seconds: 5)),
      );
      expect(expired.isExpired, isTrue);

      service.setBackendSupportedVersionsForTesting(['WEB']);
      expect(service.isSupported('WEB'), isTrue);

      final timingsKey = chapter.timingLinks['dramatized']!;
      final timings = await service.fetchVerseTimings(timingsKey);
      expect(timings, [0.0, 5.2, 11.4]);

      // Non-inline missing key returns null cleanly
      expect(await service.fetchVerseTimings('inline:missing'), isNull);

      // Network failure during status refresh is non-fatal
      final failingSvc = BibleAudioService(
        client: MockClient((_) async => throw Exception('offline')),
        apiBaseUrlProvider: () => 'https://api.example.com',
      );
      expect(await failingSvc.refreshBackendSupportedVersions(), isFalse);
    });

    test('falls back to HelloAO when backend Bible Brain returns error or empty', () async {
      final client = MockClient((request) async {
        final url = request.url.toString();
        if (url == 'https://api.example.com/bible/audio/status') {
          return http.Response(
            jsonEncode({
              'bibleBrainConfigured': true,
              'supportedVersionIds': ['BSB', 'TAOBVSI'],
            }),
            200,
          );
        }
        if (url.startsWith('https://api.example.com/bible/audio/')) {
          return http.Response('Upstream unavailable', 503);
        }
        if (url == 'https://bible.helloao.org/api/BSB/GEN/1.json') {
          return http.Response(
            jsonEncode({
              'thisChapterAudioLinks': {
                'david': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.mp3',
              },
            }),
            200,
          );
        }
        return http.Response('Not found', 404);
      });

      final service = BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => 'https://api.example.com',
      );
      expect(BibleAudioService.formatNarratorName('wordproject'), 'WordProject');
      expect(BibleAudioService.formatNarratorName('wordproject_mandarin'), 'Mandarin');
      expect(BibleAudioService.formatNarratorName('wordproject_cantonese'), 'Cantonese');
      expect(BibleAudioService.formatNarratorName(''), 'Narrator');

      final bsb = await service.fetchChapterAudio(
        versionId: 'BSB',
        bookNumber: 1,
        chapter: 1,
      );
      expect(bsb, isNotNull);
      expect(bsb!.providerId, 'BSB');

      expect(
        () => service.fetchChapterAudio(
          versionId: 'TAOBVSI',
          bookNumber: 1,
          chapter: 1,
          throwOnNetworkError: true,
        ),
        throwsA(isA<BibleAudioFetchException>()),
      );
    });

    test('fetches chapter audio links, caches response, and builds track', () async {
      var hits = 0;
      final client = MockClient((request) async {
        hits++;
        expect(
          request.url.toString(),
          'https://bible.helloao.org/api/BSB/GEN/1.json',
        );
        return http.Response(
          jsonEncode({
            'thisChapterAudioLinks': {
              'david': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/david.mp3',
              'hays': 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/hays.mp3',
            },
            'thisChapterAudioTimings': {},
          }),
          200,
        );
      });

      final service = BibleAudioService(
        client: client,
        apiBaseUrlProvider: () => '',
      );
      final first = await service.fetchChapterAudio(
        versionId: 'BSB',
        bookNumber: 1,
        chapter: 1,
      );
      final second = await service.fetchChapterAudio(
        versionId: 'BSB',
        bookNumber: 1,
        chapter: 1,
      );

      expect(hits, 1);
      expect(first, isNotNull);
      expect(second, same(first));
      expect(first!.hasAudio, isTrue);
      expect(first.narrators, ['david', 'hays']);

      final track = service.buildTrack(
        chapterAudio: first,
        narrator: 'hays',
        bookName: 'Genesis',
        versionName: 'Berean Standard Bible',
        languageCode: 'en',
      );
      expect(BibleAudioService.isBibleAudioTrack(track), isTrue);
      expect(track.title, 'Genesis 1');
      expect(track.speaker, 'Hays');
      expect(track.audioUrl, 'https://audio.bible.helloao.org/api/BSB/GEN/1/audio/hays.mp3');

      final parsed = BibleAudioService.parseTrackId(track.id);
      expect(parsed, isNotNull);
      expect(parsed!.versionId, 'BSB');
      expect(parsed.bookNumber, 1);
      expect(parsed.chapter, 1);
      expect(parsed.narrator, 'hays');
    });

    test('handles 404 and HTTP errors gracefully', () async {
      final client404 = MockClient((_) async => http.Response('Not found', 404));
      final service404 = BibleAudioService(
        client: client404,
        apiBaseUrlProvider: () => '',
      );
      final res404 = await service404.fetchChapterAudio(
        versionId: 'BSB',
        bookNumber: 1,
        chapter: 1,
      );
      expect(res404?.hasAudio, isFalse);

      final client500 = MockClient((_) async => http.Response('Server err', 500));
      final service500 = BibleAudioService(
        client: client500,
        apiBaseUrlProvider: () => '',
      );
      expect(
        await service500.fetchChapterAudio(
          versionId: 'BSB',
          bookNumber: 1,
          chapter: 1,
          throwOnNetworkError: false,
        ),
        isNull,
      );
      expect(
        () => service500.fetchChapterAudio(
          versionId: 'BSB',
          bookNumber: 1,
          chapter: 1,
          throwOnNetworkError: true,
        ),
        throwsA(isA<BibleAudioFetchException>()),
      );
    });

    test('parses optional verse timings in list or map shape and computes active verse', () {
      final fromList = BibleAudioService.parseVerseTimings([0.0, 5.5, 12.2]);
      expect(fromList, [0.0, 5.5, 12.2]);

      final fromMap = BibleAudioService.parseVerseTimings({
        'verses': [0, 4.0, 9.5],
      });
      expect(fromMap, [0.0, 4.0, 9.5]);

      expect(BibleAudioService.parseVerseTimings({'verses': []}), isNull);
      expect(BibleAudioService.parseVerseTimings({}), isNull);

      expect(
        BibleAudioService.activeVerseForPosition(fromList!, const Duration(seconds: 0)),
        1,
      );
      expect(
        BibleAudioService.activeVerseForPosition(fromList, const Duration(seconds: 6)),
        2,
      );
      expect(
        BibleAudioService.activeVerseForPosition(fromList, const Duration(seconds: 15)),
        3,
      );
    });
  });
}
