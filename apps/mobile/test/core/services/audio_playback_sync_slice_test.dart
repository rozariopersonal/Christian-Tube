import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/audio/models/audio_track.dart';
import 'package:mobile/features/audio/services/audio_sync_service.dart';

void main() {
  test('decodes the user state audio slice without a separate track ID', () {
    const track = AudioTrack(
      id: 't1',
      title: 'Title',
      seriesId: 's1',
      seriesTitle: 'Series',
      speaker: 'Speaker',
      durationSeconds: 120,
      audioUrl: 'https://example.test/a.mp3',
    );
    final record = AudioSyncService.parsePlayback({
      'payloadJson': jsonEncode(track.toJson()),
      'positionSeconds': 32,
      'durationSeconds': 120,
      'updatedAt': 1700000000000,
    });
    expect(record!.track.id, 't1');
    expect(record.positionSeconds, 32);
    expect(record.updatedAt.millisecondsSinceEpoch, 1700000000000);
  });

  test('handles legacy playback and absent or invalid slices', () {
    final record = AudioSyncService.parsePlayback({
      'trackId': 'legacy',
      'audioUrl': 'https://example.test/a.mp3',
      'updatedAt': '2024-01-01T00:00:00Z',
    });
    expect(record!.track.id, 'legacy');
    expect(record.updatedAt, DateTime.utc(2024));
    expect(AudioSyncService.parsePlayback(null), isNull);
    expect(AudioSyncService.parsePlayback({'payloadJson': 'bad'}), isNull);
  });
}
