import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/bible/screens/bible_search_screen.dart';
import 'package:mobile/features/search/search_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const capture = ValueKey('search-polish-preview-surface');

  setUpAll(() async {
    // Flutter's headless test default is the blocky Ahem font. Use the hosted
    // Ubuntu font for readable widget previews; this is not an Android shot.
    final bytes = await File('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
        .readAsBytes();
    final loader = FontLoader('Preview Sans')
      ..addFont(Future.value(ByteData.sublistView(bytes)));
    await loader.load();
    final flutterRoot = Platform.environment['FLUTTER_ROOT']!;
    final iconBytes = await File(
      '$flutterRoot/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    ).readAsBytes();
    final icons = FontLoader('MaterialIcons')
      ..addFont(Future.value(ByteData.sublistView(iconBytes)));
    await icons.load();
  });

  Future<void> mount(WidgetTester tester, Widget screen) async {
    tester.view.physicalSize = const Size(400, 820);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      RepaintBoundary(
        key: capture,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: AppTokens.light.accent),
            extensions: const [AppTokens.light],
            fontFamily: 'Preview Sans',
          ),
          home: screen,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('render Bible idle search with the actual route', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await mount(tester, const BibleSearchScreen(
      versionId: 'KJV',
      currentBook: 'Genesis',
    ));
    expect(find.text('Search Bible'), findsOneWidget);
    expect(find.text('Translation: King James Version'), findsOneWidget);
    expect(find.textContaining('Type a phrase'), findsNothing);
    await expectLater(
      find.byKey(capture),
      matchesGoldenFile('goldens/mobile-search-polish/bible-search-idle.png'),
    );
  });

  testWidgets('render media idle search with sample recent queries', (tester) async {
    SharedPreferences.setMockInitialValues({
      'search_history_video': <String>['Faith', 'Forgiveness'],
    });
    await mount(tester, const SearchScreen());
    expect(find.text('Recent searches'), findsOneWidget);
    expect(find.text('Search videos & shorts'), findsNothing);
    expect(find.text('Faith'), findsOneWidget);
    await expectLater(
      find.byKey(capture),
      matchesGoldenFile('goldens/mobile-search-polish/media-search-history.png'),
    );
  });
}
