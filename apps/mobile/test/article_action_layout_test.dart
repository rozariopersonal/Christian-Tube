import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/wftw_index_entry.dart';
import 'package:mobile/features/articles/services/article_collections.dart';
import 'package:mobile/features/articles/widgets/article_row.dart';
import 'package:mobile/features/articles/widgets/article_reader_actions.dart';
import 'package:mobile/features/articles/widgets/article_progress_avatar.dart';
import 'package:mobile/shared/ui/compact_action_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Widget host(Widget child, double scale) => MaterialApp(
        theme: ThemeData(extensions: const [AppTokens.light]),
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(scale)),
          child: Scaffold(body: SingleChildScrollView(child: child)),
        ),
      );

  for (final width in [320.0, 360.0, 600.0, 840.0, 1400.0]) {
    for (final scale in [1.0, 1.8]) {
      testWidgets('card and reader actions stay inline at $width / $scale',
          (tester) async {
        tester.view.physicalSize = Size(width, 800);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(host(
          ArticleRow(
            entry: const WftwIndexEntry(
                id: 'test', title: "God's Final Word", date: '2026-12-20'),
            onTap: () {},
          ),
          scale,
        ));
        await tester.pumpAndSettle();
        final date = tester.getCenter(find.text('Dec 20, 2026'));
        final pills = find.byType(CompactActionPill);
        expect(pills, findsNWidgets(2));
        for (var i = 0; i < 2; i++) {
          expect(tester.getCenter(pills.at(i)).dy, closeTo(date.dy, 2));
        }
        expect(tester.takeException(), isNull);

        await tester.pumpWidget(host(
          ArticleReaderActions(articleKey: 'en:test', onAsk: () {}),
          scale,
        ));
        await tester.pumpAndSettle();
        expect(find.byType(ArticleProgressAvatar), findsNothing);
        expect(pills, findsNWidgets(3));
        final first = tester.getCenter(pills.first);
        for (var i = 0; i < 3; i++) {
          final center = tester.getCenter(pills.at(i));
          if (width >= 600 && scale == 1) expect(center.dy, closeTo(first.dy, 2));
          expect(tester.getSize(pills.at(i)).height, greaterThanOrEqualTo(48));
        }
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('reader actions toggle their independent states and launch ask',
      (tester) async {
    var asked = false;
    const key = 'en:layout-test';
    await tester.pumpWidget(host(
      ArticleReaderActions(articleKey: key, onAsk: () => asked = true),
      1,
    ));
    final pills = find.byType(CompactActionPill);
    await tester.tap(pills.at(0));
    await tester.tap(pills.at(1));
    await tester.tap(pills.at(2));
    await tester.pumpAndSettle();
    expect(ArticleCollections.instance.state(key)['favourite'], isTrue);
    expect(ArticleCollections.instance.state(key)['later'], isTrue);
    expect(asked, isTrue);
  });

  testWidgets('card progress is vertically centered for a multiline title', (tester) async {
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(host(
      ArticleRow(
        entry: const WftwIndexEntry(id: 'long', date: '2026-12-20',
          title: 'When People Try to Mix God and Mammon in Their Daily Lives'),
        onTap: () {},
      ), 1,
    ));
    await tester.pumpAndSettle();
    expect(tester.getCenter(find.byType(ArticleProgressAvatar)).dy,
        closeTo(tester.getCenter(find.byType(ArticleRow)).dy, 1));
  });
}
