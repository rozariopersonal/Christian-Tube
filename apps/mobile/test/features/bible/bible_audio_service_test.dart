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

      expect(BibleAudioService.isVersionSupported('TAOBVSI'), isFalse);
      expect(BibleAudioService.isVersionSupported('WEB'), isFalse);
      expect(BibleAudioService.isVersionSupported('NASB'), isFalse);
      expect(BibleAudioService.isVersionSupported('NIV'), isFalse);
      expect(BibleAudioService.isVersionSupported(null), isFalse);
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

      final service = BibleAudioService(client: client);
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
      final service404 = BibleAudioService(client: client404);
      final res404 = await service404.fetchChapterAudio(
        versionId: 'BSB',
        bookNumber: 1,
        chapter: 1,
      );
      expect(res404?.hasAudio, isFalse);

      final client500 = MockClient((_) async => http.Response('Server err', 500));
      final service500 = BibleAudioService(client: client500);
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
