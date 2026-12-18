import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/features/notifications/services/content_notice.dart';

const revision = '0123456789abcdef0123456789abcdef01234567';
const payload = <String, dynamic>{
  'schemaVersion': '1',
  'noticeId': 'audio-1',
  'kind': 'audio_added',
  'title': 'New audio',
  'body': 'A Tamil sermon',
  'publishedAt': '2026-12-18T00:00:00Z',
  'seriesId': 'tamil_sermons',
  'trackId': 'track_2',
  'revision': revision,
  'route': 'https://example.test/ignored',
};

class _TrackedClient extends MockClient {
  _TrackedClient(super.handler);

  bool closed = false;

  @override
  void close() {
    closed = true;
    super.close();
  }
}

void main() {
  test(
    'tray payload survives persistence and restores the exact series route',
    () {
      final opened = ContentNotice.parse(
        ContentNotice.parse(payload)!.toJson(),
      );
      expect(
        opened!.audio!.seriesUri.toString(),
        '/audio/series/tamil_sermons',
      );
      expect(opened.audio!.trackId, 'track_2');
      expect(opened.audio!.revision, revision);
      expect(
        ContentNotice.parse({...payload, 'seriesId': '../other'})!.audio,
        isNull,
      );
      expect(
        ContentNotice.parse({...payload, 'revision': 'main'})!.audio,
        isNull,
      );
    },
  );

  test(
    'opens the exact published track using an immutable fallback origin',
    () async {
      final target = ContentNotice.parse(payload)!.audio!;
      var calls = 0;
      final client = MockClient((request) async {
        expect(request.url.toString(), contains(revision));
        expect(request.url.path, endsWith('/audio/series/tamil_sermons.json'));
        if (++calls == 1) return http.Response('Unavailable', 503);
        return http.Response(
          jsonEncode({
            'id': 'tamil_sermons',
            'tracks': [
              {'id': 'track_1', 'seriesId': 'tamil_sermons'},
              {
                'id': 'track_2',
                'seriesId': 'tamil_sermons',
                'title': 'A Tamil sermon',
                'audioUrl': 'https://www.cfcindia.org/sermon.mp3',
              },
            ],
          }),
          200,
        );
      });
      addTearDown(client.close);
      expect((await target.loadTrack(client: client))?.id, 'track_2');
      expect(calls, 2);
    },
  );

  test(
    'missing immutable asset returns no track for the series fallback',
    () async {
      final target = ContentNotice.parse(payload)!.audio!;
      final client = MockClient((_) async => http.Response('Missing', 404));
      addTearDown(client.close);
      expect(await target.loadTrack(client: client), isNull);
    },
  );

  test('default transport closes after both immutable origins fail', () async {
    final target = ContentNotice.parse(payload)!.audio!;
    final origins = <String>[];
    final client = _TrackedClient((request) async {
      origins.add(request.url.host);
      if (origins.length == 1) {
        throw http.ClientException('Temporary error', request.url);
      }
      return http.Response('Not a track list', 200);
    });

    final track = await http.runWithClient(target.loadTrack, () => client);

    expect(track, isNull);
    expect(origins, ['cdn.jsdelivr.net', 'raw.githubusercontent.com']);
    expect(client.closed, isTrue);
  });
}
