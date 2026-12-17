import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';
import 'package:mobile/core/services/ai_search_options.dart';

void main() {
  test('all prompt modes require verifiable sources and preserve the first moment', () {
    for (final mode in AskAiDetail.values) {
      final urls = [
        AiSearchLauncher.buildBibleStudyUrl(reference: 'John 3:16', detail: mode),
        AiSearchLauncher.buildVideoSummaryUrl(videoId: 'abc123XYZ', detail: mode),
        AiSearchLauncher.buildMomentsSummaryUrl(
          userQuery: 'A detailed question about faith ' * 300,
          moments: const [(videoId: 'vid1', startSeconds: 40)],
          detail: mode,
        ),
      ];
      for (final url in urls) {
        final prompt = url.queryParameters['q']!;
        expect(prompt, startsWith('Respond in '));
        expect(prompt, contains('Use verifiable books, articles'));
        expect(prompt, contains('do not invent claims, quotes, or citations'));
        expect(url.toString().length, lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength));
      }
      expect(urls.first.queryParameters['q'], contains('John 3:16'));
      expect(urls.last.queryParameters['q'], contains('https://youtu.be/vid1?t=40'));
    }
  });
  group('AiSearchLauncher.buildVideoSummaryUrl', () {
    test('builds Google AI Mode udm=50 URL with video link, title, and 8 study sections', () {
      final uri = AiSearchLauncher.buildVideoSummaryUrl(
        videoId: 'abc123XYZ',
        title: 'Walking in Faith',
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(uri.scheme, 'https');
      expect(uri.host, 'www.google.com');
      expect(uri.path, '/search');
      expect(uri.queryParameters['udm'], '50');
      expect(q, contains('Walking in Faith'));
      expect(q, contains('https://youtu.be/abc123XYZ'));
      expect(q, contains('skip singing, announcements, and filler'));
      expect(q, contains('1. Short Summary'));
      expect(q, contains('2. Detailed Breakdown'));
      expect(q, contains('3. Scripture References'));
      expect(q, contains('4. Spiritual Revelations'));
      expect(q, contains('5. Deep Analysis'));
      expect(q, contains('6. Memorable Quotes & Counsel'));
      expect(q, contains('7. Key Takeaways & Reflection'));
      expect(q, contains('8. Recall Q&A'));
      expect(q, startsWith('Respond in Tamil.\n'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });

    test('omits overly long titles while preserving video link and full instructions', () {
      final longTitle = 'A' * 3000;
      final uri = AiSearchLauncher.buildVideoSummaryUrl(
        videoId: 'abc123XYZ',
        title: longTitle,
      );

      final q = uri.queryParameters['q']!;
      expect(q, contains('https://youtu.be/abc123XYZ'));
      expect(q, contains('8. Recall Q&A'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });

  group('AiSearchLauncher.buildBibleStudyUrl', () {
    test('includes reference without verse text, study sections, and responseLanguage', () {
      final uri = AiSearchLauncher.buildBibleStudyUrl(
        reference: 'Romans 8:1',
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(uri.queryParameters['udm'], '50');
      expect(q, contains('Romans 8:1'));
      expect(q, isNot(contains('There is therefore now no condemnation.')));
      expect(q, contains('6. Practical New Covenant application'));
      expect(q, startsWith('Respond in Tamil.\n'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });

    test('preserves response language for a Bible passage range', () {
      final uri = AiSearchLauncher.buildBibleStudyUrl(
        reference: '1 Corinthians 13:4-7',
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(q, contains('1 Corinthians 13:4-7'));
      expect(q, contains('6. Practical New Covenant application'));
      expect(q, startsWith('Respond in Tamil.\n'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });

  test('all prompts retain the source-language fallback as the first line', () {
    const fallback = 'Respond in the language of the question or source material.\n';
    final urls = [
      AiSearchLauncher.buildVideoSummaryUrl(videoId: 'vid'),
      AiSearchLauncher.buildBibleStudyUrl(reference: 'John 3:16'),
      AiSearchLauncher.buildMomentsSummaryUrl(userQuery: 'Faith', moments: const []),
    ];
    for (final url in urls) {
      expect(url.queryParameters['q'], startsWith(fallback));
    }
  });

  test('quick mode keeps the chosen language and source on all three prompts', () {
    final video = AiSearchLauncher.buildVideoSummaryUrl(
      videoId: 'vid', responseLanguage: 'Tamil', detail: AskAiDetail.quickSummary,
    ).queryParameters['q']!;
    final bible = AiSearchLauncher.buildBibleStudyUrl(
      reference: 'John 3:16', responseLanguage: 'Tamil', detail: AskAiDetail.quickSummary,
    ).queryParameters['q']!;
    final moments = AiSearchLauncher.buildMomentsSummaryUrl(
      userQuery: 'Faith', moments: [(videoId: 'sermon', startSeconds: 11)],
      responseLanguage: 'Tamil', detail: AskAiDetail.quickSummary,
    ).queryParameters['q']!;
    for (final prompt in [video, bible, moments]) {
      expect(prompt, startsWith('Respond in Tamil.\n'));
      expect(prompt, contains('3–5'));
    }
    expect(video, contains('https://youtu.be/vid'));
    expect(video, contains('Focus only on the sermon'));
    expect(video, contains('If no sermon is identifiable or accessible, say so'));
    expect(video, isNot(contains('8. Recall Q&A')));
    expect(bible, contains('John 3:16'));
    expect(moments, contains('https://youtu.be/sermon?t=11'));
  });

  group('AiSearchLauncher.buildMomentsSummaryUrl', () {
    test('includes userQuery, incremental mental model sections, entire-video & moment instruction, and timestamped links',
        () {
      final uri = AiSearchLauncher.buildMomentsSummaryUrl(
        userQuery: 'how to overcome fear',
        moments: const [
          (videoId: 'vid1', startSeconds: 120),
          (videoId: 'vid2', startSeconds: 455),
        ],
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(uri.queryParameters['udm'], '50');
      expect(q, contains('how to overcome fear'));
      expect(q, contains('entire matched sermon videos'));
      expect(q, contains('timestamped moments'));
      expect(q, contains('1. Short Summary'));
      expect(q, contains('2. Step-by-Step Mental Model'));
      expect(q, contains('3. Deep Analysis & Scriptural Synthesis'));
      expect(q, contains('4. Practical Application'));
      expect(q, startsWith('Respond in Tamil.\n'));
      expect(q, contains('https://youtu.be/vid1?t=120'));
      expect(q, contains('https://youtu.be/vid2?t=455'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });
}
