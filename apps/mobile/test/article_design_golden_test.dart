import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/wftw_index_entry.dart';
import 'package:mobile/features/articles/screens/article_browser_screen.dart';
import 'package:mobile/features/articles/widgets/article_reader_actions.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _ArticleGoldenComparator extends LocalFileComparator {
  _ArticleGoldenComparator(super.testFile);

  @override
  Future<bool> compare(Uint8List imageBytes, Uri golden) async {
    final result = await GoldenFileComparator.compareLists(
      imageBytes,
      await getGoldenBytes(golden),
    );
    if (result.passed || result.diffPercent <= .02) return true;
    throw FlutterError(await generateFailureOutput(result, golden, basedir));
  }
}

String _goldenPlatformSuffix() => Platform.isLinux ? '_linux' : '';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    goldenFileComparator = _ArticleGoldenComparator(
      Uri.parse('test/article_design_golden_test.dart'),
    );
    final roboto = FontLoader('Roboto');
    for (final name in ['regular', 'medium', 'bold']) {
      roboto.addFont(
          File('test/features/search/fixtures/roboto/roboto-$name.ttf')
              .readAsBytes()
              .then(ByteData.sublistView));
    }
    await roboto.load();
    await (FontLoader('MaterialIcons')
          ..addFont(rootBundle.load('fonts/MaterialIcons-Regular.otf')))
        .load();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final entry in [
    ('light', AppTokens.light, Brightness.light),
    ('dark', AppTokens.dark, Brightness.dark),
  ]) {
    testWidgets('article layout ' + entry.$1 + ' golden', (tester) async {
      tester.view.physicalSize = const Size(390, 680);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(brightness: entry.$3, extensions: [entry.$2]),
        home: ArticleBrowserScreen(
            loader: () async => const [
                  WftwIndexEntry(
                      id: 'golden-1',
                      title: "God's Final Word",
                      date: '2026-12-20'),
                  WftwIndexEntry(
                      id: 'golden-2',
                      title: 'Financial Discipline for Believers',
                      date: '2026-12-13'),
                  WftwIndexEntry(
                      id: 'golden-3',
                      title: 'Walking in the Light',
                      date: '2025-11-22'),
                ]),
      ));
      await tester.pumpAndSettle();
      await expectLater(
          find.byType(Scaffold),
          matchesGoldenFile(
            'goldens/article_browser_' +
                entry.$1 +
                _goldenPlatformSuffix() +
                '.png',
          ));
    });
  }

  testWidgets('article reader action row golden', (tester) async {
    tester.view.physicalSize = const Size(390, 130);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: ThemeData(extensions: const [AppTokens.light]),
      home: Scaffold(
          body: Padding(
        padding: const EdgeInsets.all(16),
        child: ArticleReaderActions(
            articleKey: 'en:golden-reader', progress: .69, onAsk: () {}),
      )),
    ));
    await tester.pumpAndSettle();
    await expectLater(
        find.byType(Scaffold),
        matchesGoldenFile('goldens/article_reader_actions' +
            _goldenPlatformSuffix() +
            '.png'));
  });
}
