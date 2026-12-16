import 'package:mobile/features/engines/scripture/services/bible_download_manager.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/onboarding/services/onboarding_bible_version_resolver.dart';
import 'package:mobile/shared/ui/language_meta.dart';

void main() {
  group('OnboardingBibleVersionResolver', () {
    test(
        'resolves published priorities and never recommends an unpublished edition',
        () {
      for (final entry in OnboardingBibleVersionResolver
          .preferredVersionByLanguage.entries) {
        final version = BibleDownloadManager.getMeta(entry.value);
        final resolved = OnboardingBibleVersionResolver.resolve([entry.key]);
        if (!BibleDownloadManager.hasPublishedSource(version)) {
          expect(resolved, isNot(entry.value));
          final eligible = OnboardingBibleVersionResolver.availableForLanguages(
            [entry.key], includeEnglishFallback: false,
          ).map((version) => version.id);
          expect(resolved.isEmpty ? eligible.isEmpty : eligible.contains(resolved), isTrue);
          continue;
        }
        expect(
          resolved,
          entry.value,
          reason: '${entry.key} must resolve to its explicit preferred version',
        );
      }
    });

    test(
      'retains a current version only while its language remains selected',
      () {
        expect(
          OnboardingBibleVersionResolver.resolve([
            'ta',
            'en',
          ], currentVersionId: 'nasb'),
          'NASB',
        );
        expect(
          OnboardingBibleVersionResolver.resolve([
            'ta',
          ], currentVersionId: 'NASB'),
          'TAOBVSI',
        );
      },
    );

    test('uses selection order to choose the first supported language', () {
      expect(OnboardingBibleVersionResolver.resolve(['ro', 'ta']), 'TAOBVSI');
      expect(
        OnboardingBibleVersionResolver.resolve(['de', 'ta']),
        'LUTHER1545',
      );
      expect(OnboardingBibleVersionResolver.resolve(['ta', 'de']), 'TAOBVSI');
    });

    test('normalizes region suffixes and duplicate language values', () {
      expect(
        OnboardingBibleVersionResolver.resolve(['ta-IN', 'ta', 'en-US']),
        'TAOBVSI',
      );
      expect(OnboardingBibleVersionResolver.resolve(['de-DE']), 'LUTHER1545');
    });

    test('returns no version for empty or unsupported-only selections', () {
      expect(OnboardingBibleVersionResolver.resolve(const []), isEmpty);
      expect(
        OnboardingBibleVersionResolver.resolve(['ro', 'pt', 'si']),
        isEmpty,
      );
      expect(OnboardingBibleVersionResolver.resolve(['all']), isEmpty);
    });

    test('all unmapped onboarding languages are explicit no-match cases', () {
      final unmapped = LanguageMeta.supportedLanguages.keys
          .where((code) => code != 'all')
          .where(
            (code) => !OnboardingBibleVersionResolver.preferredVersionByLanguage
                .containsKey(code),
          );

      for (final language in unmapped) {
        expect(
          OnboardingBibleVersionResolver.resolve([language]),
          isEmpty,
          reason: '$language has no configured Bible catalog version',
        );
      }
    });
  });
}
