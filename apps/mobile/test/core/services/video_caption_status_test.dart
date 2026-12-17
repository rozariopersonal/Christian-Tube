import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/video.dart';

void main() {
  test('preserves boolean caption metadata and leaves unknown values unset', () {
    const id = 'aaaaaaaaaaa';
    final positive = Video.fromJson({'videoId': id, 'hasCaptions': true});
    final negative = Video.fromJson({'videoId': id, 'hasCaptions': false});
    final unknown = Video.fromJson({'videoId': id});
    final malformed = Video.fromJson({'videoId': id, 'hasCaptions': 'true'});

    expect(positive.toJson()['hasCaptions'], isTrue);
    expect(negative.toJson()['hasCaptions'], isFalse);
    expect(unknown.toJson().containsKey('hasCaptions'), isFalse);
    expect(malformed.toJson().containsKey('hasCaptions'), isFalse);
  });
}
