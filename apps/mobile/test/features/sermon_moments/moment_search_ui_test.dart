import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/sermon_moments/controllers/moment_search_controller.dart';
import 'package:mobile/features/sermon_moments/models/sermon_rag_models.dart';
import 'package:mobile/features/sermon_moments/services/moment_highlighter.dart';
import 'package:mobile/features/sermon_moments/services/moment_prompt_sources.dart';
import 'package:mobile/features/sermon_moments/services/moment_ranker.dart';
import 'package:mobile/features/sermon_moments/widgets/moment_result_card.dart';
import 'package:mobile/features/sermon_moments/widgets/moment_results_view.dart';
import 'package:mobile/features/sermon_moments/widgets/moment_search_body.dart';
import 'package:mobile/features/sermon_moments/widgets/search_history_list.dart';

SermonMoment _m(String id, int start, double score) => SermonMoment(
      chunkId: '$id-$start',
      videoId: id,
      title: 'Forgiveness: Letting Go of Bitterness $id',
      channelName: 'Zac Poonen · CFC Bangalore',
      quote:
          'When you refuse to forgive someone, you are the one locked in prison.',
      startSeconds: start,
      endSeconds: start + 30,
      score: score,
    );

Widget _wrap(Widget child, double width, {bool dark = false}) => MediaQuery(
      data: MediaQueryData(
        size: Size(width, 900),
        textScaler: const TextScaler.linear(2.0),
      ),
      child: MaterialApp(
        theme: (dark ? ThemeData.dark() : ThemeData.light())
            .copyWith(extensions: [dark ? AppTokens.dark : AppTokens.light]),
        home: Scaffold(body: child),
      ),
    );

void main() {
  test('one caption batch keeps the next captioned moments in rank order', () async {
    const no = 'aaaaaaaaaaa';
    const unknown = 'bbbbbbbbbbb';
    const yes = 'ccccccccccc';
    const other = 'ddddddddddd';
    final raw = [
      _m(no, 15, 0.99),
      _m(unknown, 30, 0.9),
      _m(yes, 40, 0.8),
      _m(yes, 140, 0.75),
      _m(other, 80, 0.5),
    ];
    final ranked = const MomentRanker().rank(raw);
    final dio = Dio();
    addTearDown(dio.close);
    var calls = 0;
    dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
      calls++;
      expect(options.path, '/api/videos/caption-status');
      expect(options.data, {'videoIds': [no, unknown, yes, other]});
      handler.resolve(Response<Map<String, dynamic>>(
        requestOptions: options,
        data: {'captionsById': {no: false, unknown: null, yes: true, other: true}},
      ));
    }));

    expect(await fetchCaptionedMomentSources(ranked, dio: dio), [
      (videoId: yes, startSeconds: 40),
      (videoId: yes, startSeconds: 140),
      (videoId: other, startSeconds: 80),
    ]);
    expect(calls, 1);
  });

  testWidgets('background checking leaves cards visible and ignores prior search', (tester) async {
    final first = Completer<List<MomentPromptSource>>();
    final second = Completer<List<MomentPromptSource>>();
    final old = const MomentRanker().rank([_m('aaaaaaaaaaa', 30, 0.8)]);
    final current = const MomentRanker().rank([_m('bbbbbbbbbbb', 50, 0.8)]);
    final recorded = <(String, List<MomentPromptSource>)>[];
    var requests = 0;
    Widget view(String query, List<RankedMoment> moments) => _wrap(
      MomentResultsView(
        query: query,
        moments: moments,
        summary: const MomentSummary(1, 1),
        onPlay: (_) {},
        lookupSources: (_) => requests++ == 0 ? first.future : second.future,
        launchSummary: (context, {required userQuery, required moments}) async {
          recorded.add((userQuery, moments));
        },
      ),
      600,
    );
    await tester.pumpWidget(view('old', old));
    expect(find.byType(MomentResultCard), findsOneWidget);
    expect(find.text('Checking captions for Ask AI…'), findsOneWidget);
    expect(find.text('Ask AI'), findsNothing);

    await tester.pumpWidget(view('current', current));
    first.complete([(videoId: 'aaaaaaaaaaa', startSeconds: 30)]);
    await tester.pump();
    expect(find.text('Ask AI'), findsNothing);

    second.complete([(videoId: 'bbbbbbbbbbb', startSeconds: 50)]);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ask AI'));
    expect(requests, 2);
    expect(recorded, hasLength(1));
    expect(recorded.single.$1, 'current');
    expect(recorded.single.$2, [(videoId: 'bbbbbbbbbbb', startSeconds: 50)]);
  });

  for (final fails in [false, true]) {
    testWidgets('caption check does not enable Ask AI when fails=$fails', (tester) async {
      await tester.pumpWidget(_wrap(
        MomentResultsView(
          query: 'hope',
          moments: const MomentRanker().rank([_m('aaaaaaaaaaa', 30, 0.8)]),
          summary: const MomentSummary(1, 1),
          onPlay: (_) {},
          lookupSources: (_) async {
            if (fails) throw StateError('network');
            return [];
          },
        ),
        600,
      ));
      await tester.pumpAndSettle();
      expect(find.text('Ask AI'), findsNothing);
      expect(find.text(fails ? 'Could not check captions for Ask AI.'
          : 'No captioned matches for Ask AI.'), findsOneWidget);
    });
  }

  group('highlighter', () {
    test('marks stem matches', () {
      final s = splitHighlights('God has forgiven us. Grace.', 'forgiveness');
      expect(s.where((e) => e.isMatch).map((e) => e.text), ['forgiven']);
      expect(s.map((e) => e.text).join(), 'God has forgiven us. Grace.');
    });
    test('formats time', () {
      expect(formatMomentTime(83), '1:23');
      expect(formatMomentTime(3725), '1:02:05');
    });
  });

  group('MomentSearchController', () {
    test('results, empty and error', () async {
      var mode = 0;
      final c = MomentSearchController(searcher: (q) async {
        if (mode == 2) throw Exception('x');
        return mode == 1 ? [] : [_m('a', 10, 0.9), _m('b', 20, 0.6)];
      });
      await c.search('forgiveness');
      expect(c.state.status, MomentSearchStatus.results);
      expect(c.state.summary.momentCount, 2);
      expect(c.state.summary.videoCount, 2);
      mode = 1;
      await c.search('zzz');
      expect(c.state.status, MomentSearchStatus.empty);
      mode = 2;
      await c.search('boom');
      expect(c.state.status, MomentSearchStatus.error);
      mode = 0;
      await c.retry();
      expect(c.state.status, MomentSearchStatus.results);
      c.dispose();
    });
  });

  for (final width in const [320.0, 600.0, 840.0, 1400.0]) {
    group('moment widgets at ${width.toInt()}dp, 2.0x text', () {
      testWidgets('results view has no overflow', (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final ranked = const MomentRanker()
            .rank([for (var i = 0; i < 5; i++) _m('v$i', i * 60, 0.95 - i * 0.1)]);
        await tester.pumpWidget(_wrap(
          MomentSearchBody(
            state: MomentSearchState(
              status: MomentSearchStatus.results,
              query: 'forgiveness',
              moments: ranked,
              summary: MomentRanker.summarize(ranked),
            ),
            onPlay: (_) {},
            onRetry: () {},
            onSearchVideos: () {},
          ),
          width,
          dark: width != 600,
        ));
        await tester.pump();
        expect(tester.takeException(), isNull);
        expect(find.byType(MomentResultCard), findsWidgets);
        expect(find.text('Best match'), findsNothing);
        expect(find.text('Strong match'), findsNothing);
        expect(find.text('Related'), findsNothing);
        expect(find.byType(LinearProgressIndicator), findsNothing);
        expect(find.text('5 moments · 5 sermons · ranked by relevance'),
            findsOneWidget);
        expect(find.byIcon(Icons.arrow_back), findsNothing);
      });

      testWidgets('tapping moment card fires onResultClick and onPlay',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final ranked = const MomentRanker()
            .rank([_m('v1', 60, 0.95), _m('v2', 120, 0.82)]);
        RankedMoment? clicked;
        int? playedIdx;
        await tester.pumpWidget(_wrap(
          MomentSearchBody(
            state: MomentSearchState(
              status: MomentSearchStatus.results,
              query: 'forgiveness',
              moments: ranked,
              summary: MomentRanker.summarize(ranked),
            ),
            onPlay: (i) => playedIdx = i,
            onResultClick: (r) => clicked = r,
            onRetry: () {},
            onSearchVideos: () {},
          ),
          width,
        ));
        await tester.pump();
        await tester.tap(find.text('Play from 1:00'));
        await tester.pump();
        expect(clicked?.rank, 1);
        expect(clicked?.moment.videoId, 'v1');
        expect(clicked?.moment.score, 0.95);
        expect(playedIdx, 0);
      });

      for (final status in [
        MomentSearchStatus.loading,
        MomentSearchStatus.empty,
        MomentSearchStatus.error,
      ]) {
        testWidgets('${status.name} state has no overflow', (tester) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          await tester.pumpWidget(_wrap(
            MomentSearchBody(
              state: MomentSearchState(status: status, query: 'q'),
              onPlay: (_) {},
              onRetry: () {},
              onSearchVideos: () {},
            ),
            width,
          ));
          await tester.pump();
          expect(tester.takeException(), isNull);
          if (status == MomentSearchStatus.empty) {
            expect(find.text('No matching moments'), findsOneWidget);
            expect(find.text('Search videos instead'), findsOneWidget);
          }
          if (status == MomentSearchStatus.error) {
            expect(find.text('Retry'), findsOneWidget);
          }
        });
      }

      testWidgets('history list has no overflow and fires callbacks',
          (tester) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        var cleared = false;
        String? removed;
        await tester.pumpWidget(_wrap(
          SearchHistoryList(
            title: 'Recent moment searches',
            items: const ['forgiveness', 'how to overcome anxiety'],
            prefix: '',
            tryAsking: const ['Fear of death'],
            onSelect: (_) {},
            onFill: (_) {},
            onRemove: (v) => removed = v,
            onClearAll: () => cleared = true,
          ),
          width,
        ));
        await tester.pump();
        expect(tester.takeException(), isNull);
        await tester.tap(find.text('Clear all'));
        expect(cleared, isTrue);
        await tester.tap(find.byTooltip('Remove from history').first);
        expect(removed, 'forgiveness');
      });
    });
  }
}
