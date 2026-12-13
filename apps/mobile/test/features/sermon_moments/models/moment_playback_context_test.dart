import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_moments/models/moment_playback_context.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_moments/services/moment_ranker.dart';

RankedMoment _m(int i) => RankedMoment(
      moment: SermonMoment(
        chunkId: 'c$i',
        videoId: 'v$i',
        title: 'T$i',
        channelName: 'ch',
        quote: 'q$i',
        startSeconds: i * 10,
        endSeconds: i * 10 + 5,
        score: 0.9,
      ),
      rank: i,
      tier: MomentTier.best,
      relevance: 1,
    );

void main() {
  final ctx = MomentPlaybackContext(
      query: 'grace', moments: [_m(0), _m(1), _m(2)], index: 0);

  test('first index has next but no previous', () {
    expect(ctx.hasNext, isTrue);
    expect(ctx.hasPrevious, isFalse);
    expect(ctx.current.moment.chunkId, 'c0');
  });

  test('withIndex moves and clamps', () {
    expect(ctx.withIndex(2).hasNext, isFalse);
    expect(ctx.withIndex(2).hasPrevious, isTrue);
    expect(ctx.withIndex(9).index, 2);
    expect(ctx.withIndex(-3).index, 0);
    expect(ctx.withIndex(1).query, 'grace');
  });

  test('currentWatchRoute includes videoId and routeExtra carries startAt', () {
    final next = ctx.withIndex(2);
    expect(next.canSwitchWatch, isTrue);
    expect(next.currentWatchRoute, '/watch/v2');
    expect(next.routeExtra(), {
      'startAt': 20,
      'momentContext': next,
    });
  });
}
