import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/sermon_moments/models/moment_playback_context.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_moments/services/moment_ranker.dart';
import 'package:mobile/features/sermon_moments/widgets/moment_banner.dart';
import 'package:mobile/features/sermon_moments/widgets/moment_list_section.dart';

RankedMoment _m(int i) => RankedMoment(
      moment: SermonMoment(
        chunkId: 'c$i',
        videoId: 'v$i',
        title: 'A fairly long sermon title number $i about grace',
        channelName: 'ch',
        quote: 'A long quote about grace and mercy that goes on $i',
        startSeconds: i * 60,
        endSeconds: i * 60 + 30,
        score: 0.9,
      ),
      rank: i,
      tier: MomentTier.best,
      relevance: 1,
    );

void main() {
  final ctx = MomentPlaybackContext(
      query: 'grace', moments: [_m(0), _m(1), _m(2)], index: 1);

  for (final w in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets('banner + list render without overflow at $w, scale 2', (t) async {
      var selected = -1;
      var replayed = false;
      await t.pumpWidget(MaterialApp(
        theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
        home: MediaQuery(
          data: MediaQueryData(
              size: Size(w, 900), textScaler: const TextScaler.linear(2.0)),
          child: Scaffold(
            body: SingleChildScrollView(
              child: Column(children: [
                MomentBanner(
                  momentContext: ctx,
                  onPrevious: () {},
                  onReplay: () => replayed = true,
                  onNext: null,
                ),
                MomentListSection(
                    momentContext: ctx, onSelect: (i) => selected = i),
              ]),
            ),
          ),
        ),
      ));
      expect(t.takeException(), isNull);
      expect(find.textContaining('Moment 2 of 3'), findsOneWidget);
      expect(find.textContaining('Now playing'), findsOneWidget);
      await t.ensureVisible(find.text('Replay'));
      await t.tap(find.text('Replay'));
      expect(replayed, isTrue);
      await t.ensureVisible(find.byKey(const ValueKey('moment-row-2')));
      await t.tap(find.byKey(const ValueKey('moment-row-2')));
      expect(selected, 2);
    });
  }
}
