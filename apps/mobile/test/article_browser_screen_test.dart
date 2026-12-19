import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/wftw_index_entry.dart';
import 'package:mobile/features/articles/screens/article_browser_screen.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';
import 'package:mobile/shared/ui/pill_search_field.dart';
import 'package:mobile/shared/ui/app_choice_chip.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.dark],
    );

const List<WftwIndexEntry> sampleCombined = [
  WftwIndexEntry(
    id: '2026_09_06',
    title: 'Few Will Find the Narrow Way',
    date: '2026-09-06',
    year: 2026,
    bookNumber: 40,
    chapter: 7,
    startVerse: 13,
    endVerse: 14,
  ),
  WftwIndexEntry(
    id: '2001_01_07',
    title: 'Three Marks Of A Spiritual Man',
    date: '2001-01-07',
    year: 2001,
  ),
  WftwIndexEntry(
    id: '2025_01_05',
    title: 'Tamil old devotion',
    date: '2025-01-05',
    year: 2025,
    lang: 'ta',
  ),
];

const List<double> kBreakpoints = [320, 600, 840, 1400];

class _ArticleStub extends StatelessWidget {
  final String? expectedLang;
  const _ArticleStub({this.expectedLang});

  @override
  Widget build(BuildContext context) {
    if (expectedLang != null && expectedLang != 'ta') {
      throw StateError('unexpected lang $expectedLang');
    }
    return const Scaffold(body: Text('article-stub'));
  }
}

void main() {
  group('ArticleBrowserScreen', () {
    testWidgets('favourites and status filters remain independent', (tester) async {
      setSurfaceSize(tester, 600, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(loader: () async => sampleCombined),
      ));
      await tester.pumpAndSettle();
      final favourite = find.byKey(const ValueKey('article-favourites-filter'));
      final later = find.ancestor(of: find.text('Read later'), matching: find.byType(ChoiceChip));
      await tester.tap(favourite);
      await tester.pumpAndSettle();
      await tester.tap(later);
      await tester.pumpAndSettle();
      expect(tester.widget<AppChoiceChip>(favourite).selected, isTrue);
      expect(tester.widget<ChoiceChip>(later).selected, isTrue);
      await tester.tap(favourite);
      await tester.tap(later);
      await tester.pumpAndSettle();
      expect(tester.widget<AppChoiceChip>(favourite).selected, isFalse);
      expect(tester.widget<ChoiceChip>(later).selected, isFalse);
    });
    testWidgets(
        'status chips share the language size and distribute space evenly',
        (tester) async {
      setSurfaceSize(tester, 600, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(loader: () async => sampleCombined),
      ));
      await tester.pumpAndSettle();
      final rects = [
        for (final label in ['Read later', 'In progress', 'Completed'])
          tester.getRect(find.ancestor(
              of: find.text(label), matching: find.byType(ChoiceChip)))
      ];
      final language =
          tester.getRect(find.byKey(const ValueKey('library-language-en')));
      expect(rects.first.height, closeTo(language.height, 1));
      expect(rects[1].left - rects[0].right,
          closeTo(rects[2].left - rects[1].right, 1));
    });
    for (final width in kBreakpoints) {
      testWidgets('search precedes left-aligned languages at $width dp',
          (tester) async {
        setSurfaceSize(tester, width, 800);
        final languages = LibraryLanguagesController({'en', 'ta'});
        addTearDown(languages.dispose);
        await tester.pumpWidget(MaterialApp(
          theme: testTheme(),
          home: ArticleBrowserScreen(
            loader: () async => sampleCombined,
            langController: languages,
          ),
        ));
        await tester.pumpAndSettle();
        final search = tester.getRect(find.byType(PillSearchField));
        final firstChip = tester
            .getRect(find.byKey(const ValueKey('article-favourites-filter')));
        final language =
            tester.getRect(find.byKey(const ValueKey('library-language-en')));
        expect(firstChip.top, greaterThanOrEqualTo(search.bottom));
        expect(firstChip.left, closeTo(search.left, 0.01));
        expect(language.left, greaterThan(firstChip.right));
        expect(language.center.dy, closeTo(firstChip.center.dy, 1));
        expect(tester.takeException(), isNull);
      });
    }
    for (final width in kBreakpoints) {
      testWidgets('renders combined entries without overflow at ${width}px',
          (tester) async {
        setSurfaceSize(tester, width, 800);
        await tester.pumpWidget(MaterialApp(
          theme: testTheme(),
          home: ArticleBrowserScreen(loader: () async => sampleCombined),
        ));
        await tester.pumpAndSettle();

        expect(find.text('3 articles • All'), findsOneWidget);
        expect(find.text('Few Will Find the Narrow Way'), findsOneWidget);
        expect(find.text('Tamil old devotion'), findsOneWidget);
        expect(find.text('2026'), findsOneWidget);
        expect(find.text('2001'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('honors shared library language filter (Tamil only)',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      final lang = LibraryLanguagesController()..selectLanguages({'ta'});
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(
          loader: () async => sampleCombined,
          langController: lang,
        ),
      ));
      await tester.pumpAndSettle();

      expect(find.text('1 articles • Tamil'), findsOneWidget);
      expect(find.text('Tamil old devotion'), findsOneWidget);
      expect(find.text('Few Will Find the Narrow Way'), findsNothing);
    });

    testWidgets(
        'local article chips do not change external language preferences',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      setSurfaceSize(tester, 400, 800);
      final lang = LibraryLanguagesController({'en', 'ta'});
      addTearDown(lang.dispose);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(
          loader: () async => sampleCombined,
          langController: lang,
        ),
      ));
      await tester.pumpAndSettle();
      final tamilChip = find.byKey(const ValueKey('library-language-ta'));
      expect(find.descendant(of: tamilChip, matching: find.text('தமிழ்')),
          findsOneWidget);
      expect(find.byKey(const ValueKey('library-language-de')), findsNothing);
      await tester.tap(tamilChip);
      await tester.pumpAndSettle();
      expect(lang.state.selectedLanguages, {'en', 'ta'});
      final preferences = await tester.runAsync(SharedPreferences.getInstance);
      expect(preferences?.getStringList('library_languages'), isNull);
      expect(find.text('Tamil old devotion'), findsOneWidget);
      expect(find.text('Few Will Find the Narrow Way'), findsNothing);
      await tester.runAsync(() => lang.selectLanguages({'en'}));
      await tester.pumpAndSettle();
      expect(tamilChip, findsNothing);
      expect(find.text('Few Will Find the Narrow Way'), findsOneWidget);
    });

    testWidgets('search filters rows in the current language', (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(loader: () async => sampleCombined),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'spiritual');
      await tester.pumpAndSettle();

      expect(find.text('Three Marks Of A Spiritual Man'), findsOneWidget);
      expect(find.text('Few Will Find the Narrow Way'), findsNothing);
      expect(find.text('2001'), findsOneWidget);
    });

    testWidgets('shows retry on failure then loads on tap', (tester) async {
      setSurfaceSize(tester, 400, 800);
      var calls = 0;
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(loader: () async {
          calls++;
          if (calls == 1) throw Exception('network down');
          return sampleCombined;
        }),
      ));
      await tester.pumpAndSettle();

      expect(find.text('Could not load articles.'), findsOneWidget);

      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Few Will Find the Narrow Way'), findsOneWidget);
    });

    testWidgets(
        'tapping a non-English row routes to /article/:id with its lang',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      final router = GoRouter(
        initialLocation: '/articles',
        routes: [
          GoRoute(
            path: '/articles',
            builder: (_, __) =>
                ArticleBrowserScreen(loader: () async => sampleCombined),
          ),
          GoRoute(
            path: '/article/:id',
            builder: (_, state) {
              final extra = state.extra as Map<String, dynamic>?;
              return _ArticleStub(
                expectedLang: state.uri.queryParameters['lang'] ??
                    extra?['lang'] as String? ??
                    'en',
              );
            },
          ),
        ],
      );
      await tester.pumpWidget(
          MaterialApp.router(routerConfig: router, theme: testTheme()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Tamil old devotion'));
      await tester.pumpAndSettle();
      expect(find.byType(_ArticleStub), findsOneWidget);
    });

    testWidgets(
        'uses SliverGrid on medium+ and scales without overflow at 1.8x text scale',
        (tester) async {
      setSurfaceSize(tester, 840, 800);
      await tester.pumpWidget(MediaQuery(
        data: MediaQueryData.fromView(tester.view).copyWith(
          textScaler: const TextScaler.linear(1.8),
        ),
        child: MaterialApp(
          theme: testTheme(),
          home: ArticleBrowserScreen(loader: () async => sampleCombined),
        ),
      ));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(SliverGrid), findsWidgets);
    });

    testWidgets(
        'shows skeleton while loading and surfaces offline FTS5 content matches',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(
          loader: () async {
            await Future<void>.delayed(const Duration(milliseconds: 20));
            return sampleCombined;
          },
          offlineSearch: (query, {languages, limit = 100}) async {
            if (query.toLowerCase() == 'grace') {
              return {
                'en': {'2026_09_06'},
              };
            }
            return const {};
          },
        ),
      ));

      expect(find.byKey(const ValueKey('articles_skeleton')), findsOneWidget);
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'grace');
      await tester.pump(const Duration(milliseconds: 260));
      await tester.pumpAndSettle();

      expect(find.text('Few Will Find the Narrow Way'), findsOneWidget);
      expect(find.text('Content match'), findsOneWidget);
    });

    testWidgets(
        'shows empty state with Clear search button and preserves search bar',
        (tester) async {
      setSurfaceSize(tester, 400, 800);
      await tester.pumpWidget(MaterialApp(
        theme: testTheme(),
        home: ArticleBrowserScreen(
          loader: () async => sampleCombined,
          offlineSearch: (_, {languages, limit = 100}) async => const {},
        ),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'nonexistent_xyz');
      await tester.pump(const Duration(milliseconds: 260));
      await tester.pumpAndSettle();

      expect(find.byType(TextField), findsOneWidget);
      expect(find.text('Clear search'), findsOneWidget);

      await tester.tap(find.text('Clear search'));
      await tester.pumpAndSettle();
      expect(find.text('Few Will Find the Narrow Way'), findsOneWidget);
    });
  });
}
