import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/models/channel.dart';
import 'package:mobile/core/models/video.dart';
import 'package:mobile/features/channels/channel_ranking.dart';

Video watched(String id, String channel) =>
    Video.fromJson({'id': id, 'channelId': channel});

void main() {
  const catalog = [
    Channel(id: 'a', title: 'Alpha', avatarUrl: '', language: 'en'),
    Channel(id: 'e', title: 'Excel', avatarUrl: '', language: 'ta-IN'),
    Channel(id: 'b', title: 'Beta', avatarUrl: '', language: 'Tamil'),
    Channel(id: 'z', title: 'Zebra', avatarUrl: ''),
  ];

  List<String> order(List<Video> history, List<String> preferences) =>
      ChannelRanking(history: history, preferredLanguages: preferences)
          .channels(catalog)
          .map((c) => c.id)
          .toList();

  test('usage precedes language and repeated videos count only once', () {
    expect(
      order([
        watched('v1', 'z'),
        watched('v2', 'z'),
        watched('v3', 'a'),
        watched('v3', 'a'),
        watched('v4', 'b'),
      ], [' தமிழ் ']),
      ['z', 'b', 'a', 'e'],
    );
  });

  test('preferred names and regional tags normalize; All and unset are neutral', () {
    expect(order([], ['ta']), ['b', 'e', 'a', 'z']);
    expect(order([], ['ALL', 'ta']), ['a', 'b', 'e', 'z']);
    expect(order([], []), ['a', 'b', 'e', 'z']);
  });

  test('history is bounded and ranking does not mutate the input', () {
    expect(
      order(
        [...List.generate(100, (i) => watched('v$i', 'a')), watched('late', 'z')],
        ['ta'],
      ),
      ['a', 'b', 'e', 'z'],
    );
    expect(catalog.map((c) => c.id), ['a', 'e', 'b', 'z']);
  });
}
