import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/features/audio/models/audio_track.dart';

void main() {
  group('AudioTrack stream URL resolution', () {
    test('resolveAudioComStreamUrl resolves numeric audio.com URLs to backend stream endpoint', () {
      final resolved = AudioTrack.resolveAudioComStreamUrl(
        'https://audio.com/1882088492190135',
      );
      expect(
        resolved,
        '${AppConfig.apiBaseUrl}/audio/stream/1882088492190135',
      );
    });

    test('resolveAudioComStreamUrl returns null for non-audio.com URLs', () {
      expect(
        AudioTrack.resolveAudioComStreamUrl(
          'https://www.cfcindia.org/resources/en/sermon-series/01.mp3',
        ),
        isNull,
      );
    });

    test('effectiveStreamUrl resolves audio.com even when streamUrl is null (SQLite/sync path)', () {
      const track = AudioTrack(
        id: '8nyCw_djd9g',
        title: 'Test Track',
        seriesId: 'chennai_cfc',
        seriesTitle: 'CHENNAI CFC',
        speaker: 'Zac Poonen',
        durationSeconds: 2934,
        audioUrl: 'https://audio.com/1882088492190135',
        streamUrl: null,
      );
      expect(
        track.effectiveStreamUrl,
        '${AppConfig.apiBaseUrl}/audio/stream/1882088492190135',
      );
    });

    test('effectiveStreamUrl overrides stale S3 streamUrl on audio.com tracks', () {
      const track = AudioTrack(
        id: 'lHdjyw5AEXs',
        title: 'Test Track',
        seriesId: 'chennai_cfc',
        seriesTitle: 'CHENNAI CFC',
        speaker: 'Michael',
        durationSeconds: 2901,
        audioUrl: 'https://audio.com/1876808470940729',
        streamUrl: 'https://s3.ustatik.com/audio.com.audio/transcoding/expired.mp3',
      );
      expect(
        track.effectiveStreamUrl,
        '${AppConfig.apiBaseUrl}/audio/stream/1876808470940729',
      );
    });

    test('effectiveStreamUrl preserves direct MP3 audioUrl and explicit streamUrl for non-audio.com tracks', () {
      const directTrack = AudioTrack(
        id: 't1',
        title: 'Direct MP3',
        seriesId: 's1',
        seriesTitle: 'S1',
        speaker: 'Zac Poonen',
        durationSeconds: 100,
        audioUrl: 'https://www.cfcindia.org/01.mp3',
      );
      expect(directTrack.effectiveStreamUrl, 'https://www.cfcindia.org/01.mp3');

      const explicitStreamTrack = AudioTrack(
        id: 't2',
        title: 'Explicit Stream',
        seriesId: 's1',
        seriesTitle: 'S1',
        speaker: 'Zac Poonen',
        durationSeconds: 100,
        audioUrl: 'https://example.com/page',
        streamUrl: 'https://cdn.example.com/audio.mp3',
      );
      expect(
        explicitStreamTrack.effectiveStreamUrl,
        'https://cdn.example.com/audio.mp3',
      );
    });
  });
}
