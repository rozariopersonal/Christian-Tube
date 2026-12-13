import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/services/admin_audio_extractor_io.dart';
import 'package:youtube_explode_dart/youtube_explode_dart.dart';

void main() {
  test('audio extraction tries multiple YouTube player clients', () {
    expect(
      audioClients(),
      containsAllInOrder([
        YoutubeApiClient.androidSdkless,
        YoutubeApiClient.ios,
        YoutubeApiClient.androidVr,
        YoutubeApiClient.mediaConnect,
        YoutubeApiClient.tv,
      ]),
    );
  });

  group('downloadFirstAvailableAudioStream', () {
    test('continues to the next candidate after an extraction failure',
        () async {
      final attempts = <String>[];

      await downloadFirstAvailableAudioStream<String>(
        ['highest bitrate', 'fallback'],
        (candidate) async {
          attempts.add(candidate);
          if (candidate == 'highest bitrate') {
            throw StateError('YouTube returned 403');
          }
        },
      );

      expect(attempts, ['highest bitrate', 'fallback']);
    });

    test('rethrows the last extraction failure when every candidate fails',
        () async {
      final error = StateError('All YouTube streams returned 403');

      await expectLater(
        downloadFirstAvailableAudioStream<String>(
          ['stream one', 'stream two'],
          (_) async => throw error,
        ),
        throwsA(same(error)),
      );
    });

    test('fails clearly when there are no candidates', () async {
      await expectLater(
        downloadFirstAvailableAudioStream<String>(
          const [],
          (_) async {},
        ),
        throwsA(isA<StateError>()),
      );
    });

    test('truncates a partial file before trying the fallback stream',
        () async {
      final directory = await Directory.systemTemp.createTemp('audio-fallback');
      final destination =
          File('${directory.path}${Platform.pathSeparator}audio.m4a');

      try {
        await downloadAudio<String>(
          ['blocked', 'working'],
          destination,
          (candidate) async* {
            if (candidate == 'blocked') {
              yield 'partial'.codeUnits;
              throw StateError('YouTube returned 403');
            }
            yield 'complete'.codeUnits;
          },
        );

        expect(await destination.readAsString(), 'complete');
      } finally {
        await directory.delete(recursive: true);
      }
    });
  });
}
