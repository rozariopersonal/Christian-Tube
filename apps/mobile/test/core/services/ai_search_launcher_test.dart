import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';

void main() {
  group('AiSearchLauncher.buildVideoSummaryUrl', () {
    test('builds Google AI Mode udm=50 URL with video link and title', () {
      final uri = AiSearchLauncher.buildVideoSummaryUrl(
        videoId: 'abc123XYZ',
        title: 'Walking in Faith',
      );

      expect(uri.scheme, 'https');
      expect(uri.host, 'www.google.com');
      expect(uri.path, '/search');
      expect(uri.queryParameters['udm'], '50');
      expect(
        uri.queryParameters['q'],
        'Summarize this sermon video "Walking in Faith": https://youtu.be/abc123XYZ',
      );
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });

    test('truncates long titles so encoded URL never exceeds 1900 chars', () {
      final longTitle = 'A' * 3000;
      final uri = AiSearchLauncher.buildVideoSummaryUrl(
        videoId: 'abc123XYZ',
        title: longTitle,
      );

      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });
}
