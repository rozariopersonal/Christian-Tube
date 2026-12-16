import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/core/services/video_caption_status.dart';

const first = 'aaaaaaaaaaa';
const second = 'bbbbbbbbbbb';

void main() {
  test('only the currently loaded video with verified captions is eligible', () {
    final stored = Video.fromJson({'videoId': first, 'hasCaptions': true});
    final unknown = Video.fromJson({'videoId': second});
    final malformed = Video.fromJson({'videoId': first, 'hasCaptions': 'true'});
    final negative = Video.fromJson({'videoId': second, 'hasCaptions': false});

    expect(stored.toJson()['hasCaptions'], isTrue);
    expect(negative.toJson()['hasCaptions'], isFalse);
    expect(unknown.toJson().containsKey('hasCaptions'), isFalse);
    expect(canAskAiAboutVideo(first, stored, null), isTrue);
    expect(canAskAiAboutVideo(first, malformed, null), isFalse);
    expect(canAskAiAboutVideo(second, unknown, first), isFalse);
    expect(canAskAiAboutVideo(second, unknown, second), isTrue);
    expect(canAskAiAboutVideo(second, negative, null), isFalse);
    expect(canAskAiAboutVideo(second, stored, first), isFalse);
    expect(canAskAiAboutVideo(second, null, second), isFalse);
  });

  test('requires a true for the exact video and stays hidden on failure', () async {
    Map<String, dynamic> result = {'captionsById': {first: true}};
    var requests = 0;
    var fail = false;
    final dio = Dio(BaseOptions(baseUrl: 'https://example.invalid'));
    addTearDown(dio.close);
    dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      requests++;
      expect(options.path, '/api/videos/caption-status');
      if (fail) {
        handler.reject(DioException(requestOptions: options));
      } else {
        handler.resolve(Response(requestOptions: options, data: result));
      }
    }));
    expect(await fetchVideoCaptionStatus(first, client: dio), isTrue);
    expect(await fetchVideoCaptionStatus(second, client: dio), isFalse);
    result = {'captionsById': {first: false, second: null}};
    expect(await fetchVideoCaptionStatus(first, client: dio), isFalse);
    expect(await fetchVideoCaptionStatus(second, client: dio), isFalse);
    fail = true;
    expect(await fetchVideoCaptionStatus(first, client: dio), isFalse);
    expect(await fetchVideoCaptionStatus('invalid', client: dio), isFalse);
    expect(requests, 5);
  });
}
