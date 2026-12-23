import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/features/audio/adapters/remote_audio_catalog_adapter.dart';

void main() {
  test('distinguishes confirmed missing tracks from failed responses',
      () async {
    final responses = [
      http.Response('{"data":null}', 200),
      http.Response('unavailable', 500),
      http.Response('{}', 200),
      http.Response('{"data":{"id":"t1","title":"Title"}}', 200),
    ];
    final client = MockClient((request) async => responses.removeAt(0));
    final adapter = RemoteAudioCatalogAdapter(client: client);
    expect(await adapter.fetchTrackByYoutubeId('v1'), isNull);
    await expectLater(adapter.fetchTrackByYoutubeId('v1'), throwsStateError);
    await expectLater(
        adapter.fetchTrackByYoutubeId('v1'), throwsFormatException);
    expect((await adapter.fetchTrackByYoutubeId('v1'))?.id, 't1');
    client.close();
  });
}
