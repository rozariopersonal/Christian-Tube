import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';
import 'package:mobile/core/services/ai_search_options.dart';

void main() {
  for (final detail in AskAiDetail.values) {
    test('all $detail prompts start with language and require verifiable sources', () {
      const reference = '1 Corinthians 13:4-7';
      final sources = <(Uri, String)>[
        (AiSearchLauncher.buildBibleStudyUrl(
          reference: reference, responseLanguage: 'Tamil', detail: detail,
        ), reference),
        (AiSearchLauncher.buildVideoSummaryUrl(
          videoId: 'abcdefghijk', responseLanguage: 'Tamil', detail: detail,
        ), 'https://youtu.be/abcdefghijk'),
        (AiSearchLauncher.buildMomentsSummaryUrl(
          userQuery: 'அன்பு 🔎 ' * 500,
          moments: const [(videoId: 'abcdefghijk', startSeconds: 123)],
          responseLanguage: 'Tamil', detail: detail,
        ), 'https://youtu.be/abcdefghijk?t=123'),
      ];
      for (final (uri, source) in sources) {
        final prompt = uri.queryParameters['q']!;
        expect(prompt, startsWith('Respond in Tamil.\n'));
        expect(prompt, contains(source));
        expect(prompt, contains('identifiable books, articles, or other material'));
        expect(prompt, contains('Cite a title/link, Bible passage, or timestamp'));
        expect(prompt, contains('Distinguish evidence from interpretation'));
        expect(prompt, contains('a source is inaccessible or a claim unsupported'));
        expect(prompt, contains('Never invent facts, quotes, or citations'));
        expect(uri.toString().length, lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength));
      }

      // The reference-only signature rejects verse text even from a dynamic
      // caller; it cannot get as far as the URL builder in either mode.
      expect(() => Function.apply(AiSearchLauncher.buildBibleStudyUrl, [], {
        #reference: reference,
        #verseText: 'RUNAWAY_PRIVATE_VERSE ' * 400,
        #detail: detail,
      }), throwsA(isA<NoSuchMethodError>()));
    });
  }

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
