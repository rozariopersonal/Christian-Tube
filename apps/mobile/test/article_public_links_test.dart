import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/api/github_data_service.dart';
import 'package:mobile/core/api/release_assets.dart';
import 'package:mobile/core/config/app_config.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';

void main() {
  test(
      'public article links follow the configured repository and language paths',
      () {
    final previous = AppConfig.releasesRepo;
    final revision = ReleaseAssets.revision;
    addTearDown(() {
      AppConfig.releasesRepo = previous;
      ReleaseAssets.revision = revision;
    });
    AppConfig.releasesRepo = 'example/public-releases';
    ReleaseAssets.revision = 'rev-123';
    expect(
        GitHubDataService.languageArticlePublicUrl(' EN ', '2026_12_20')
            .toString(),
        'https://github.com/example/public-releases/blob/main/articles/wftw/2026_12_20.json');
    expect(
        GitHubDataService.languageArticlePublicUrl('ta', '2026_12_20')
            .toString(),
        'https://github.com/example/public-releases/blob/main/articles/ta/2026_12_20.json');
    expect(GitHubDataService.languageArticleUrls('ta', '2026_12_20').last,
        contains('/articles/ta/2026_12_20.json'));
  });

  test('article prompts include complete links and keep the search question',
      () {
    final links = List.generate(
        20,
        (i) => Uri.https(
            'github.com', '/example/repo/blob/main/articles/ta/$i.json'));
    final uri = AiSearchLauncher.buildArticlesUrl(
      query: 'faith',
      articleUrls: links,
      explain: false,
    );
    final prompt = uri.queryParameters['q']!;
    expect(uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength));
    expect(prompt, contains('faith'));
    expect(prompt, contains(links.first.toString()));
    for (final line
        in prompt.split('\n').where((line) => line.startsWith('https://'))) {
      expect(links.map((link) => link.toString()), contains(line));
    }
  });
}
