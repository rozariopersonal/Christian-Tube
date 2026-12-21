import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/link/deep_link_service.dart';
import 'package:mobile/features/articles/models/article_data.dart';
import 'package:mobile/features/articles/services/article_share_text.dart';

ArticleData article(List<ArticleLine> lines,
        {String title = 'Faith',
        String author = 'Author',
        String date = '2026-01-01'}) =>
    ArticleData(
        id: 'a', title: title, author: author, date: date, lines: lines);

void main() {
  const link = 'https://example.com/article/a?lang=ta';
  String format(ArticleData value, {String? selection}) =>
      formatArticleShareText(
        value,
        link: link,
        linkLabel: 'Read on App',
        selectedText: selection,
      );

  test('shares short articles with attribution and a working link', () {
    final text = format(article(const [
      ArticleLine(line: 1, text: 'Faith', isHeading: true),
      ArticleLine(line: 2, text: 'First paragraph.'),
      ArticleLine(line: 3, text: 'Second paragraph.'),
    ]));
    expect(text,
        'Faith\nAuthor • 2026-01-01\nRead on App: $link\n\nFirst paragraph.\nSecond paragraph.');
  });

  test('keeps the link before a bounded excerpt, even for one very long line',
      () {
    final text = format(article([ArticleLine(line: 1, text: 'x' * 900)]));
    expect(text, contains('Read on App: $link\n\n${'x' * 500}…'));
    expect(text, isNot(contains('x' * 501)));
  });

  test('only shortens beyond the limit and preserves grapheme clusters', () {
    final exact = '👩🏽‍💻' * 500;
    expect(format(article([]), selection: exact), endsWith(exact));
    expect(
        format(article([]), selection: '$exact👩🏽‍💻'), endsWith('$exact…'));
  });

  test('shares the selected text and prefers a nearby word boundary', () {
    final text = format(
        article(const [ArticleLine(line: 1, text: 'Full article')]),
        selection: '${'word ' * 100}extra');
    expect(text, isNot(contains('Full article')));
    expect(text, endsWith('word…'));
    expect(text.indexOf(link), lessThan(text.indexOf('word')));
  });

  test('empty content and metadata still produce a link', () {
    expect(format(article([], title: '', author: '', date: '')),
        'Read on App: $link');
  });

  test('article links encode ids and language and omit default English', () {
    final base = AppConfig.shareBaseUrl;
    expect(DeepLinkService.article('a/b', lang: ' EN '), '$base/article/a%2Fb');
    final uri = Uri.parse(DeepLinkService.article('a b', lang: ' TA '));
    expect(uri.pathSegments, ['article', 'a b']);
    expect(uri.queryParameters['lang'], 'ta');
    expect(DeepLinkService.toRouterLocation(uri.toString()),
        '/article/a%20b?lang=ta');
  });
}
