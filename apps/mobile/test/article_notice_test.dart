import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/api/release_assets.dart';
import 'package:mobile/features/articles/models/article_notice_target.dart';
import 'package:mobile/features/articles/services/article_sync_service.dart';
import 'package:mobile/features/notifications/services/content_notice.dart';

const revision = '0123456789abcdef0123456789abcdef01234567';
const articleId = '2026_12_17';
const rawNotice = <String, dynamic>{
  'schemaVersion': '1',
  'noticeId': 'article-ta-2026_12_17',
  'kind': 'article_added',
  'title': 'New article',
  'body': 'Read the Tamil edition',
  'publishedAt': '2026-12-17T00:00:00Z',
  'articleId': articleId,
  'language': 'ta',
  'revision': revision,
  'route': 'https://example.test/ignored',
};

String responseBody({String id = articleId, String text = 'Tamil text'}) =>
    jsonEncode({
      'id': id,
      'title': 'Title',
      'lines': [
        {'line': 1, 'text': text},
      ],
    });

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Dio dio;
  late ArticleSyncService service;
  late List<Uri> requests;
  late String? Function(Uri) respond;

  setUp(() {
    ReleaseAssets.revision = 'old-catalog';
    dio = Dio();
    requests = [];
    respond = (_) => responseBody();
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          requests.add(options.uri);
          final body = respond(options.uri);
          handler.resolve(
            Response(
              requestOptions: options,
              data: body,
              statusCode: body == null ? 404 : 200,
            ),
          );
        },
      ),
    );
    service = ArticleSyncService.withClient(dio);
  });

  tearDown(() {
    dio.close(force: true);
    ReleaseAssets.revision = '';
  });

  test('notice contract survives inbox and tray payload round trips', () {
    final notice = ContentNotice.parse(rawNotice)!;
    final roundTrip = ContentNotice.parse(
      jsonDecode(jsonEncode(notice.toJson())) as Map<String, dynamic>,
    )!;
    expect(
      roundTrip.article!.readerUri.toString(),
      '/article/$articleId?lang=ta',
    );
    expect(roundTrip.article!.revision, revision);
    expect(roundTrip.toJson(), isNot(contains('route')));
  });

  test('invalid identity and unknown kind keep readable generic notices', () {
    for (final malformed in [
      {'articleId': '../index'},
      {'articleId': '%2f'},
      {'language': 'ta/..'},
      {'revision': 'main?rv=unsafe'},
      {'kind': 'future_kind'},
    ]) {
      final notice = ContentNotice.parse({...rawNotice, ...malformed})!;
      expect(notice.article, isNull);
      expect(notice.title, rawNotice['title']);
    }
    expect(
      ContentNotice.parse({...rawNotice, 'revision': null})!.article!.revision,
      isNull,
    );
    expect(
      () => ReleaseAssets.urlsFor('articles/test', releaseCommit: 'main'),
      throwsArgumentError,
    );
  });

  test(
    'exact English and localized paths pin a published commit, not latest',
    () {
      final english = GitHubDataService.languageArticleUrls(
        'en',
        articleId,
        releaseCommit: revision,
      );
      final tamil = GitHubDataService.languageArticleUrls(
        'ta',
        articleId,
        releaseCommit: revision,
      );
      expect(
        english.first,
        endsWith('@$revision/articles/wftw/$articleId.json'),
      );
      expect(
        english.last,
        endsWith('/$revision/articles/wftw/$articleId.json'),
      );
      expect(tamil.first, endsWith('@$revision/articles/ta/$articleId.json'));
      expect(tamil.last, endsWith('/$revision/articles/ta/$articleId.json'));
    },
  );

  test('direct stale-catalog lookup rejects wrong ID, then uses cached body offline', () async {
    final target = ContentNotice.parse(rawNotice)!.article!;
    respond = (uri) => uri.host == 'cdn.jsdelivr.net'
        ? responseBody(id: 'other')
        : responseBody();
    final article = await service.getArticle(
      target.id,
      lang: 'ta',
      noticeTarget: target,
    );
    expect(article!.lines.single.text, 'Tamil text');
    expect(requests.map((uri) => uri.host), [
      'cdn.jsdelivr.net',
      'raw.githubusercontent.com',
    ]);
    expect(requests.every((uri) => uri.path.contains(revision)), isTrue);
    expect(requests.every((uri) => uri.query.isEmpty), isTrue);

    requests.clear();
    respond = (_) => null;
    expect(
      await service.getArticle(target.id, noticeTarget: target),
      same(article),
    );
    expect(requests, isEmpty);
  });

  test('offline or missing body allows retry without falling back to another edition', () async {
    final target = ArticleNoticeTarget.parse({...rawNotice, 'revision': null})!;
    respond = (uri) => uri.host == 'raw.githubusercontent.com'
        ? null
        : responseBody(text: '  ');
    await expectLater(
      service.getArticle(target.id, noticeTarget: target),
      throwsException,
    );
    expect(requests.first.host, 'raw.githubusercontent.com');
    expect(
      requests.every(
        (uri) => uri.path.endsWith('/articles/ta/$articleId.json'),
      ),
      isTrue,
    );
    respond = (_) => responseBody();
    final result = await service.getArticle(target.id, noticeTarget: target);
    expect(result!.id, articleId);
  });
}
