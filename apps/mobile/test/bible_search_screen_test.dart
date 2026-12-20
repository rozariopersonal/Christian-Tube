import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show debugDefaultTargetPlatformOverride;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/shared/ui/bible_version_pill.dart';
import 'package:mobile/features/bible/controllers/bible_search_controller.dart';
import 'package:mobile/features/bible/models/bible_search_hit.dart';
import 'package:mobile/features/bible/models/bible_reference.dart';
import 'package:mobile/features/bible/screens/bible_search_screen.dart';
import 'package:mobile/features/bible/services/bible_search_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeBibleSearchService extends BibleSearchService {
  final List<BibleSearchHit> stubHits;
  int searchCalls = 0;
  String? lastQuery;
  String? lastLocalizedVersion;

  _FakeBibleSearchService(this.stubHits) : super(dio: Dio());

  @override
  Future<List<BibleSearchHit>> search(
    String query, {
    String? versionId,
    int limit = 30,
  }) async {
    searchCalls++;
    lastQuery = query;
    return stubHits;
  }

  @override
  Future<List<BibleSearchHit>> localizeHits(
    List<BibleSearchHit> hits, {
    required String versionId,
  }) async {
    lastLocalizedVersion = versionId;
    return hits.map((h) => h.copyWith(text: '[$versionId] ${h.text}')).toList();
  }
}

// CheckedPopupMenuItem wraps its visual label in IgnorePointer. Test the
// actual interactive row, not the non-interactive paragraph nested within it.
Widget _wrapWithSize(Widget child, double width, {double textScale = 1}) {
  return MaterialApp(
    theme: ThemeData.dark().copyWith(extensions: const [AppTokens.dark]),
    builder: (context, screen) => MediaQuery(
      data: MediaQuery.of(context).copyWith(
        size: Size(width, 800),
        textScaler: TextScaler.linear(textScale),
      ),
      child: screen!,
    ),
    home: child,
  );
}

void main() {
  setUpAll(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('BibleSearchService', () {
    test(
        'parses fuzzy misspelled book citations without false positives on prose',
        () {
      final service = BibleSearchService(dio: Dio());
      final mat = service.parseDirectReference('mathew 6:33');
      expect(mat?.bookNumber, 40);
      expect(mat?.bookName, 'Matthew');
      expect(mat?.chapter, 6);
      expect(mat?.startVerse, 33);

      final cor = service.parseDirectReference('1 corintians 13:4');
      expect(cor?.bookNumber, 46);
      expect(cor?.chapter, 13);
      expect(cor?.startVerse, 4);

      final pslam = service.parseDirectReference('pslam 23');
      expect(pslam?.bookNumber, 19);
      expect(pslam?.chapter, 23);

      final luke = service.parseDirectReference('Luke 17');
      expect(luke?.bookNumber, 42);
      expect(luke?.chapter, 17);

      expect(service.parseDirectReference('join 5'), isNull);
    });
  });

  group('BibleSearchHit', () {
    test('formats passage ranges and resolves canonical book key', () {
      final hit = BibleSearchHit.fromJson({
        'id': 'w:10:11:1-5',
        'score': 0.92,
        'kind': 'passage',
        'bookNumber': 10,
        'bookName': '2 Samuel',
        'chapter': 11,
        'verse': 1,
        'endVerse': 5,
        'reference': '2 Samuel 11:1-5',
        'text': '1. At the return of the year...',
      });

      expect(hit.isPassage, isTrue);
      expect(hit.displayReference, '2 Samuel 11:1-5');
      expect(hit.canonicalBookKey, '2 Samuel');
    });
  });

  group('BibleSearchController', () {
    test(
        'filters scopes and switches result versions without re-querying backend',
        () async {
      final hits = [
        const BibleSearchHit(
          id: '26:37:1-5',
          score: 0.9,
          kind: 'passage',
          bookNumber: 26,
          bookName: 'Ezekiel',
          chapter: 37,
          verse: 1,
          endVerse: 5,
          reference: 'Ezekiel 37:1-5',
          text: 'The hand of Yahweh was on me...',
        ),
        const BibleSearchHit(
          id: '43:11:35',
          score: 0.85,
          kind: 'verse',
          bookNumber: 43,
          bookName: 'John',
          chapter: 11,
          verse: 35,
          reference: 'John 11:35',
          text: 'Jesus wept.',
        ),
      ];
      final service = _FakeBibleSearchService(hits);
      final controller = BibleSearchController(
        service: service,
        versionId: 'WEB',
        currentBook: 'John',
      );

      await controller.search('John 11:35');
      expect(service.searchCalls, 1);
      expect(service.lastQuery, 'John 11:35');
      expect(service.lastLocalizedVersion, 'WEB');
      expect(controller.state.directRef?.bookNumber, 43);
      expect(controller.state.filteredResults.length, 2);
      expect(controller.state.filteredResults.last.text, '[WEB] Jesus wept.');

      await controller.setVersion('KJV');
      expect(service.searchCalls, 1);
      expect(controller.state.versionId, 'KJV');
      expect(controller.state.filteredResults.last.text, '[KJV] Jesus wept.');

      controller.setScope(BibleSearchScope.ot);
      expect(
          controller.state.filteredResults.map((e) => e.bookName), ['Ezekiel']);

      controller.setScope(BibleSearchScope.nt);
      expect(controller.state.filteredResults.map((e) => e.bookName), ['John']);

      controller.setScope(BibleSearchScope.book);
      expect(controller.state.filteredResults.map((e) => e.bookName), ['John']);
    });
  });

  group('BibleSearchScreen interaction & responsive layout', () {
    testWidgets('first direct passage row returns the selected reference',
        (tester) async {
      BibleReference? result;
      final controller = BibleSearchController(
        service: _FakeBibleSearchService(const [
          BibleSearchHit(
            id: '43:3:16',
            score: 1,
            kind: 'verse',
            bookNumber: 43,
            bookName: 'John',
            chapter: 3,
            verse: 16,
            reference: 'John 3:16',
            text: 'For God so loved the world.',
          ),
        ]),
        versionId: 'KJV',
      );
      addTearDown(controller.dispose);
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData.light().copyWith(extensions: const [AppTokens.light]),
        home: Builder(
            builder: (context) => TextButton(
                  onPressed: () async {
                    result = await Navigator.of(context).push<BibleReference>(
                      MaterialPageRoute(
                          builder: (_) => BibleSearchScreen(
                                controller: controller,
                                initialQuery: 'John 3:16',
                                popWithResult: true,
                              )),
                    );
                  },
                  child: const Text('Open search'),
                )),
      ));
      await tester.tap(find.text('Open search'));
      await tester.pumpAndSettle();
      expect(find.text('Go to John 3:16'), findsOneWidget);
      expect(find.text('Search Bible'), findsOneWidget);
      expect(find.text('KJV'), findsOneWidget);
      expect(find.text('King James Version'), findsNothing);
      expect(
        tester.getTopLeft(find.text('Go to John 3:16')).dy,
        lessThan(tester
            .getTopLeft(
              find.descendant(
                of: find.byType(CustomScrollView),
                matching: find.text('John 3:16'),
              ),
            )
            .dy),
      );
      await tester.tap(find.text('Go to John 3:16'));
      await tester.pumpAndSettle();
      expect(result?.bookNumber, 43);
      expect(result?.chapter, 3);
      expect(result?.verse, 16);
      expect(result?.versionId, 'KJV');
    });

    testWidgets('does not trigger search on keystrokes until explicit submit',
        (tester) async {
      final service = _FakeBibleSearchService(const [
        BibleSearchHit(
          id: '43:11:35',
          score: 0.90,
          kind: 'verse',
          bookNumber: 43,
          bookName: 'John',
          chapter: 11,
          verse: 35,
          reference: 'John 11:35',
          text: 'Jesus wept.',
        ),
      ]);
      final controller = BibleSearchController(
        service: service,
        versionId: 'WEB',
        currentBook: 'John',
      );

      await tester.pumpWidget(
        _wrapWithSize(
          BibleSearchScreen(
            versionId: 'WEB',
            currentBook: 'John',
            controller: controller,
          ),
          400,
        ),
      );

      final field = find.byKey(const ValueKey('bible-search-field'));
      await tester.pumpAndSettle();
      final idleTop = tester.getTopLeft(field).dy;
      expect(idleTop, lessThan(100));
      expect(find.textContaining('Type a phrase'), findsNothing);
      expect(find.text('Search Bible'), findsOneWidget);
      expect(
          tester.widget<TextField>(find.byType(TextField)).focusNode!.hasFocus,
          isTrue);

      await tester.enterText(find.byType(TextField), 'jesus cried');
      await tester.pump(const Duration(milliseconds: 600));
      expect(service.searchCalls, 0);

      expect(tester.getTopLeft(field).dy, idleTop);
      await tester.tap(find.byKey(const ValueKey('inline-search-submit')));
      await tester.pumpAndSettle();
      expect(service.searchCalls, 1);
      expect(service.lastQuery, 'jesus cried');
      expect(tester.getTopLeft(field).dy, idleTop);
      expect(
          tester.widget<TextField>(find.byType(TextField)).focusNode!.hasFocus,
          isFalse);
      expect(find.text('John 11:35'), findsOneWidget);
      expect(find.text('Ask AI about these verses'), findsOneWidget);
      expect(find.text('[WEB] Jesus wept.'), findsOneWidget);
      expect(find.text('1 result for “jesus cried”'), findsOneWidget);

      SharedPreferences.setMockInitialValues({'ask_ai_language_v1': 'source'});
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      const channel = MethodChannel('org.rozario.christiantube/custom_tabs');
      String? launchedUrl;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
        launchedUrl = (call.arguments as Map)['url'] as String;
        return true;
      });
      addTearDown(() {
        debugDefaultTargetPlatformOverride = null;
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null);
      });
      await tester.tap(find.text('Ask AI about these verses'));
      await tester.pumpAndSettle();
      debugDefaultTargetPlatformOverride = null;
      final uri = Uri.parse(launchedUrl!);
      expect(uri.host, 'www.google.com');
      expect(uri.queryParameters['udm'], '50');
      expect(uri.queryParameters['q'], contains('jesus cried'));
      expect(uri.queryParameters['q'], contains('John 11:35'));

      await tester.tap(find.byTooltip('Clear text'));
      await tester.pumpAndSettle();
      expect(service.searchCalls, 1);
      expect(find.text('[WEB] Jesus wept.'), findsNothing);
      expect(tester.getTopLeft(field).dy, idleTop);
    });

    testWidgets('Bible recents filter during edits and return on clear',
        (tester) async {
      SharedPreferences.setMockInitialValues({
        'search_history_bible': <String>['Faith', 'Prayer'],
        'search_history_video': <String>['Different media query'],
      });
      final service = _FakeBibleSearchService(const []);
      final controller = BibleSearchController(
        service: service,
        versionId: 'KJV',
        currentBook: 'Genesis',
      );
      addTearDown(controller.dispose);
      await tester.pumpWidget(_wrapWithSize(
        BibleSearchScreen(controller: controller),
        400,
      ));
      await tester.pumpAndSettle();
      expect(find.text('Recent searches'), findsOneWidget);
      expect(find.text('Faith'), findsOneWidget);
      expect(find.text('Prayer'), findsOneWidget);
      expect(find.text('Different media query'), findsNothing);
      expect(find.text('Entire Bible'), findsNothing);
      expect(find.text('King James Version'), findsNothing);

      await tester.enterText(find.byType(TextField), 'fa');
      await tester.pumpAndSettle();
      expect(find.text('Faith', findRichText: true), findsOneWidget);
      expect(find.text('Prayer'), findsNothing);
      expect(service.searchCalls, 0);
      await tester.tap(find.text('Faith', findRichText: true));
      await tester.pumpAndSettle();
      expect(service.lastQuery, 'Faith');
      expect(find.text('Recent searches'), findsNothing);
      expect(find.text('Entire Bible'), findsNothing);
      expect(find.text('KJV'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'pray');
      await tester.pumpAndSettle();
      expect(find.text('Prayer', findRichText: true), findsOneWidget);
      expect(find.text('Entire Bible'), findsNothing);
      expect(service.searchCalls, 1);

      await tester.tap(find.byTooltip('Clear text'));
      await tester.pumpAndSettle();
      expect(find.text('Recent searches'), findsOneWidget);
      expect(find.text('Prayer'), findsOneWidget);
      expect(find.text('Faith'), findsOneWidget);
      expect(service.searchCalls, 1);

      await tester.tap(find.text('Clear all'));
      await tester.pumpAndSettle();
      expect(find.text('Recent searches'), findsNothing);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('search_history_bible'), isNull);
      expect(prefs.getStringList('search_history_video'),
          ['Different media query']);
    });

    testWidgets(
        'translation is tappable without scope chips at 320dp and 2× text',
        (tester) async {
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final service = _FakeBibleSearchService(const []);
      final controller = BibleSearchController(
        service: service,
        versionId: 'KJV',
        currentBook: 'Book 1',
      );
      addTearDown(controller.dispose);
      await tester.pumpWidget(_wrapWithSize(
        BibleSearchScreen(
          controller: controller,
          versionId: 'KJV',
          currentBook: 'Book 1',
          initialQuery: 'grace',
        ),
        320,
        textScale: 2,
      ));
      await tester.pumpAndSettle();

      expect(find.text('Book 1'), findsNothing);
      expect(find.text('Reader'), findsNothing);
      expect(find.text('King James Version'), findsNothing);
      expect(find.text('KJV'), findsOneWidget);
      expect(find.byTooltip('Bible Translation: KJV'), findsOneWidget);
      final translation = find.byType(BibleVersionPill);
      await tester.ensureVisible(translation);
      await tester.pumpAndSettle();
      expect(translation.hitTestable(), findsOneWidget);
      expect(find.text('Entire Bible'), findsNothing);
      expect(find.text('Old Testament'), findsNothing);
      expect(find.text('New Testament'), findsNothing);
      expect(controller.state.scope, BibleSearchScope.all);
      expect(service.searchCalls, 1);
      expect(tester.takeException(), isNull);
    });

    testWidgets('prefilled legacy book opens docked without silently filtering',
        (tester) async {
      final service = _FakeBibleSearchService(const [
        BibleSearchHit(
          id: '1:1:1',
          score: 1,
          kind: 'verse',
          bookNumber: 1,
          bookName: 'Genesis',
          chapter: 1,
          verse: 1,
          reference: 'Genesis 1:1',
          text: 'Beginning',
        ),
        BibleSearchHit(
          id: '43:1:1',
          score: .9,
          kind: 'verse',
          bookNumber: 43,
          bookName: 'John',
          chapter: 1,
          verse: 1,
          reference: 'John 1:1',
          text: 'The Word',
        ),
      ]);
      final controller = BibleSearchController(
        service: service,
        versionId: 'WEB',
        currentBook: '1',
      );
      addTearDown(controller.dispose);
      await tester.pumpWidget(_wrapWithSize(
        BibleSearchScreen(controller: controller, initialQuery: 'beginning'),
        400,
      ));
      await tester.pumpAndSettle();
      expect(service.lastQuery, 'beginning');
      expect(
          tester.widget<TextField>(find.byType(TextField)).focusNode!.hasFocus,
          isFalse);
      expect(service.lastLocalizedVersion, 'WEB');
      expect(controller.state.scope, BibleSearchScope.all);
      expect(find.text('[WEB] Beginning'), findsOneWidget);
      expect(find.text('[WEB] The Word'), findsOneWidget);
      expect(
          tester
              .getTopLeft(find.byKey(const ValueKey('bible-search-field')))
              .dy,
          lessThan(100));

      expect(find.text('Genesis'), findsNothing);
      expect(controller.state.scope, BibleSearchScope.all);
      expect(service.searchCalls, 1);
      expect(find.text('[WEB] Beginning'), findsOneWidget);
      expect(find.text('[WEB] The Word'), findsOneWidget);
    });

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      testWidgets('renders results without overflow at ${width.toInt()}px', (
        tester,
      ) async {
        tester.view.physicalSize = Size(width, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(() {
          tester.view.resetPhysicalSize();
          tester.view.resetDevicePixelRatio();
        });

        final service = _FakeBibleSearchService(const [
          BibleSearchHit(
            id: '43:11:35',
            score: 0.90,
            kind: 'verse',
            bookNumber: 43,
            bookName: 'John',
            chapter: 11,
            verse: 35,
            reference: 'John 11:35',
            text: 'Jesus wept.',
          ),
          BibleSearchHit(
            id: 'w:43:11:34-38',
            score: 0.85,
            kind: 'passage',
            bookNumber: 43,
            bookName: 'John',
            chapter: 11,
            verse: 34,
            endVerse: 38,
            reference: 'John 11:34-38',
            text: '34. Where have you laid him? 35. Jesus wept.',
          ),
        ]);
        final controller = BibleSearchController(
          service: service,
          versionId: 'KJV',
          currentBook: 'John',
        );

        await tester.pumpWidget(
          _wrapWithSize(
            BibleSearchScreen(
              initialQuery: 'jesus wept',
              versionId: 'KJV',
              currentBook: 'John',
              controller: controller,
            ),
            width,
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('John 11:35'), findsOneWidget);
        expect(find.text('John 11:34-38'), findsOneWidget);
        expect(find.text('Passage'), findsOneWidget);
        expect(
          tester.getTopRight(find.byType(BibleVersionPill)).dx,
          closeTo(
            tester
                .getTopRight(find.byKey(const ValueKey('bible-search-field')))
                .dx,
            0.5,
          ),
        );
        expect(tester.takeException(), isNull);
      });
    }
  });
}
