import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_rag/models/sermon_rag_models.dart';

void main() {
  group('SermonMoment', () {
    test('maps the transcript chunk metadata returned by the Upstash index',
        () {
      final moment = SermonMoment.fromJson({
        'id': 'video-123_chunk-4',
        'score': 0.83,
        'data': 'embedding text',
        'metadata': {
          'videoId': 'video-123',
          'videoTitle': 'Faith and Prayer',
          'speakerName': 'Pastor Example',
          'channelId': 'channel-abc',
          'displayText': 'A timestamped transcript quote.',
          'startSeconds': 125.2,
          'endSeconds': 180.8,
        },
      });

      expect(moment.videoId, 'video-123');
      expect(moment.title, 'Faith and Prayer');
      expect(moment.channelName, 'Pastor Example');
      expect(moment.quote, 'A timestamped transcript quote.');
      expect(moment.startSeconds, 125);
      expect(moment.endSeconds, 181);
      expect(moment.timestamp, '2:05');
    });

    test('accepts snake case metadata and numeric strings', () {
      final moment = SermonMoment.fromJson({
        'id': 'chunk-1',
        'score': 0.5,
        'metadata': {
          'video_id': 'video-456',
          'video_title': 'Hope',
          'channel_name': 'CFC India',
          'display_text': 'Transcript quote.',
          'start_seconds': '61',
          'end_seconds': '90',
        },
      });

      expect(moment.videoId, 'video-456');
      expect(moment.channelName, 'CFC India');
      expect(moment.startSeconds, 61);
      expect(moment.timestamp, '1:01');
    });

    test('uses title fallback when video title is absent', () {
      final moment = SermonMoment.fromJson({
        'id': 'chunk-2',
        'score': 0.4,
        'metadata': {'title': 'Fallback sermon title', 'video_id': 'video-2'},
      });

      expect(moment.title, 'Fallback sermon title');
    });
  });

  test('chat message round-trips its source citations', () {
    final original = SermonChatMessage(
      id: 'message-1',
      role: 'assistant',
      text: 'The sermon describes faith [S1].',
      sources: const [
        SermonMoment(
          chunkId: 'chunk-1',
          videoId: 'video-123',
          title: 'Faith and Prayer',
          channelName: 'Pastor Example',
          quote: 'A timestamped transcript quote.',
          startSeconds: 125,
          endSeconds: 180,
          score: 0.83,
        ),
      ],
      createdAt: DateTime.utc(2026, 12, 10),
    );

    final restored = SermonChatMessage.fromJson(original.toJson());
    expect(restored.text, original.text);
    expect(restored.sources.single.videoId, 'video-123');
    expect(restored.sources.single.startSeconds, 125);
    expect(restored.createdAt, original.createdAt);
  });

  test('chat message defaults an invalid creation time to now', () {
    final before = DateTime.now();
    final message = SermonChatMessage.fromJson({
      'id': 'message-2',
      'role': 'assistant',
      'text': 'Answer',
      'createdAt': 'invalid',
    });

    expect(message.createdAt.isBefore(before), isFalse);
    expect(message.createdAt.isAfter(DateTime.now()), isFalse);
  });
}

