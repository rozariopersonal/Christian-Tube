import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/link/deep_link_service.dart';
import 'package:mobile/core/theme/app_tokens.dart';
import 'package:mobile/features/articles/models/article_data.dart';
import 'package:mobile/features/articles/screens/article_reader_screen.dart';
import 'package:mobile/features/articles/widgets/article_progress_avatar.dart';
import 'package:mobile/shared/ui/compact_action_pill.dart';
import 'package:mobile/features/articles/services/article_sync_service.dart';
import 'package:mobile/features/articles/models/article_notice_target.dart';
import 'package:mobile/l10n/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

void setSurfaceSize(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

ThemeData testTheme() => ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      extensions: const [AppTokens.light],
    );

class _OfflineSyncService implements ArticleSyncService {
  @override
  Future<ArticleData?> getArticle(String articleId,
      {String? lang, ArticleNoticeTarget? noticeTarget}) async {
    throw Exception('offline');
  }

  @override
  Future<void> clearCacheForLanguage(String lang) async {}

  @override
  Future<Map<String, Set<String>>> searchOfflineContent(
    String query, {
    Iterable<String>? languages,
    int limit = 100,
  }) async =>
      const {};
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  final offlineService = _OfflineSyncService();

  Widget subject(String articleId, {String? initialTitle}) {
    return MaterialApp(
      theme: testTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('en'),
      home: ArticleReaderScreen(
        articleId: articleId,
        initialTitle: initialTitle,
        syncService: offlineService,
      ),
    );
  }

  for (final width in [320.0, 600.0, 840.0, 1400.0]) {
    testWidgets(
        'offline error state renders without overflow at $width '
        'logical px', (tester) async {
      setSurfaceSize(tester, width, 800);
      await tester.pumpWidget(subject('2024_10_26'));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull,
          reason: 'overflow/exception at $width');
      expect(
        find.text('Connect to the internet to read this article.'),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsOneWidget);
    });
  }

  testWidgets('shows the passed-in title in the app bar while loading',
      (tester) async {
    setSurfaceSize(tester, 320, 640);
    await tester
        .pumpWidget(subject('2024_10_26', initialTitle: 'Faith in Trials'));
    await tester.pump();

    expect(find.text('Faith in Trials'), findsOneWidget);
  });

  testWidgets('tapping Retry re-attempts and stays in the offline error state',
      (tester) async {
    setSurfaceSize(tester, 320, 640);
    await tester.pumpWidget(subject('2024_10_26'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(
      find.text('Connect to the internet to read this article.'),
      findsOneWidget,
    );
  });

  testWidgets(
      'renders hero header, actions without progress and deduplicated lines',
      (tester) async {
    final fakeSync = _LoadedSyncService(
      const ArticleData(
        id: '2026_09_06',
        title: 'Walking in the Light',
        date: '2026-09-06',
        author: 'Zac Poonen',
        lines: [
          ArticleLine(
              line: 1,
              text: 'Walking in the Light',
              isHeading: true,
              headingLevel: 1),
          ArticleLine(
              line: 2,
              text:
                  'God is light and in Him there is no darkness at all (1 John 1:5).'),
          ArticleLine(
              line: 3,
              text: 'Subheading Section',
              isHeading: true,
              headingLevel: 2),
          ArticleLine(
              line: 4,
              text:
                  '"If we confess our sins, He is faithful and righteous to forgive us."'),
        ],
      ),
    );

    for (final width in [320.0, 600.0, 840.0, 1400.0]) {
      setSurfaceSize(tester, width, 800);
      await tester.pumpWidget(
        MaterialApp(
          theme: testTheme(),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: MediaQuery(
            data: const MediaQueryData(disableAnimations: true),
            child: ArticleReaderScreen(
              articleId: '2026_09_06',
              syncService: fakeSync,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull, reason: 'overflow at $width');
      expect(find.text('WORD FOR THE WEEK • EN'), findsNothing);
      expect(find.text('Walking in the Light'), findsAtLeastNWidgets(1));
      expect(find.text('Walking in the Light').evaluate().length,
          lessThanOrEqualTo(2));
      expect(find.text('Subheading Section'), findsOneWidget);
      expect(find.byType(ArticleProgressAvatar), findsNothing);
      expect(
        tester
            .widgetList<CompactActionPill>(find.byType(CompactActionPill))
            .map((pill) => pill.label),
        containsAll(['Favourite', 'Read later', 'Ask AI']),
      );
      expect(find.text('\u201C'), findsOneWidget);
      await tester.scrollUntilVisible(find.text('End of article'), 200);
      await tester.pumpAndSettle();
      expect(find.text('End of article'), findsOneWidget);
    }
  });

  testWidgets('shares a clipped article with its language-specific link',
      (tester) async {
    setSurfaceSize(tester, 840, 800);
    const channel = MethodChannel('dev.fluttercommunity.plus/share');
    MethodCall? shared;
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (call) async {
      shared = call;
      return 'success';
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final sync = _LoadedSyncService(ArticleData(
      id: 'share_1',
      title: 'Faith',
      author: 'Author',
      date: '2026-01-01',
      lines: [ArticleLine(line: 1, text: 'x' * 900)],
    ));
    await tester.pumpWidget(MaterialApp(
      theme: testTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: ArticleReaderScreen(
          articleId: 'share_1', lang: 'ta', syncService: sync),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Share'));
    await tester.pump();
    expect(shared?.method, 'share');
    final text = (shared?.arguments as Map)['text'] as String;
    final link = DeepLinkService.article('share_1', lang: 'ta');
    expect(text, contains(link));
    expect(text.indexOf(link), lessThan(text.indexOf('x' * 20)));
    expect(text, endsWith('${'x' * 500}…'));
  });

  testWidgets('renders empty-content fallback when article has no body lines',
      (tester) async {
    setSurfaceSize(tester, 400, 800);
    final emptySync = _LoadedSyncService(
      const ArticleData(
        id: 'empty_1',
        title: 'Empty Article',
        date: '2026-09-06',
        author: 'Zac Poonen',
        lines: [],
      ),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: testTheme(),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ArticleReaderScreen(
          articleId: 'empty_1',
          syncService: emptySync,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('No article content available.'), findsOneWidget);
  });
}

class _LoadedSyncService implements ArticleSyncService {
  final ArticleData article;
  _LoadedSyncService(this.article);

  @override
  Future<ArticleData?> getArticle(String articleId,
          {String? lang, ArticleNoticeTarget? noticeTarget}) async =>
      article;

  @override
  Future<void> clearCacheForLanguage(String lang) async {}

  @override
  Future<Map<String, Set<String>>> searchOfflineContent(
    String query, {
    Iterable<String>? languages,
    int limit = 100,
  }) async =>
      const {};
}
