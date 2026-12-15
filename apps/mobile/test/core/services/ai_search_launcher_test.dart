import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/services/ai_search_launcher.dart';
import 'package:mobile/shared/services/library_languages_controller.dart';

void main() {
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
      expect(q, contains('Respond in Tamil.'));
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
    test('includes reference, verseText, study sections, and responseLanguage', () {
      final uri = AiSearchLauncher.buildBibleStudyUrl(
        reference: 'Romans 8:1',
        verseText: 'There is therefore now no condemnation.',
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(uri.queryParameters['udm'], '50');
      expect(q, contains('Romans 8:1'));
      expect(q, contains('There is therefore now no condemnation.'));
      expect(q, contains('6. Practical New Covenant application'));
      expect(q, contains('Respond in Tamil.'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });

    test('preserves responseLanguage even when overly long verseText is dropped', () {
      final longVerse = 'Word ' * 300;
      final uri = AiSearchLauncher.buildBibleStudyUrl(
        reference: '1 Corinthians 13:4-7',
        verseText: longVerse,
        responseLanguage: 'Tamil',
      );

      final q = uri.queryParameters['q']!;
      expect(q, contains('1 Corinthians 13:4-7'));
      expect(q, contains('6. Practical New Covenant application'));
      expect(q, contains('Respond in Tamil.'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });

  group('AiSearchLauncher.resolveResponseLanguage', () {
    test('returns null when All or only English is selected', () {
      expect(
        AiSearchLauncher.resolveResponseLanguage(
          const LibraryLanguagesState(selectedLanguages: {'All'}),
        ),
        isNull,
      );
      expect(
        AiSearchLauncher.resolveResponseLanguage(
          const LibraryLanguagesState(selectedLanguages: {'en'}),
        ),
        isNull,
      );
    });

    test('returns language name for single non-English selection', () {
      expect(
        AiSearchLauncher.resolveResponseLanguage(
          const LibraryLanguagesState(selectedLanguages: {'ta'}),
        ),
        'Tamil',
      );
    });

    test('picks most frequently used non-English language when multiple set', () {
      expect(
        AiSearchLauncher.resolveResponseLanguage(
          const LibraryLanguagesState(
            selectedLanguages: {'en', 'ta', 'hi'},
            usageCounts: {'hi': 5, 'ta': 2},
          ),
        ),
        'Hindi',
      );
    });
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
      expect(q, contains('Respond in Tamil.'));
      expect(q, contains('https://youtu.be/vid1?t=120'));
      expect(q, contains('https://youtu.be/vid2?t=455'));
      expect(
        uri.toString().length,
        lessThanOrEqualTo(AiSearchLauncher.maxEncodedUrlLength),
      );
    });
  });
}
