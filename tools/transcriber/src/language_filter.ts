import { LanguageSample } from './types.js';

/** Channel/title metadata is only a cheap hint; speech-language evidence is authoritative. */

// Indic scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam, Sinhala)
// plus Arabic, Cyrillic, and CJK ideographs
export const NON_LATIN_REGEX = /[\u0600-\u06FF\u0900-\u0DFF\u4E00-\u9FFF]/;

// Language labels observed in video titles. Keep English out of this list: an
// `(English)` label alone is a positive hint, while mixed labels such as
// `(English / Tamil)` must still be rejected because the non-English name hits.
const NON_ENGLISH_LANGUAGE_NAMES =
  'tamil|telugu|malayalam|kannada|hindi|marathi|bengali|gujarati|punjabi|urdu|odia|sinhala|' +
  'romanian|dutch|russian|norwegian|arabic|spanish|german|portuguese|french|hungarian|' +
  'macedonian|croatian|serbian|italian|greek|polish|swedish|danish|finnish|czech|slovak|' +
  'ukrainian|hebrew|japanese|chinese|korean|indonesian|nepali|sanskrit|assamese|bhojpuri';

// Translation markers catch variants such as "with Tamil translation" and
// "Romanian subtitles". The title-tag pattern catches labels at the end, like
// "(Malayalam)", "| Kannada", and "English / Tamil", without rejecting an
// ordinary English title that happens to mention (for example) Spanish history.
export const MULTILINGUAL_KEYWORDS_REGEX =
  /\b(translation|translated|interpreter|interpreted|interpretation|bilingual|multilingual|subtitles?)\b/i;

const LANGUAGE_MARKER_REGEX = new RegExp(
  `\\b(?:translation|translated(?:\\s+into)?|interpreter|interpreted(?:\\s+in)?|interpretation|subtitles?)\\b.{0,40}\\b(?:${NON_ENGLISH_LANGUAGE_NAMES})\\b|` +
    `\\b(?:${NON_ENGLISH_LANGUAGE_NAMES})\\b.{0,40}\\b(?:translation|translated|subtitles?|audio|version|interpretation|interpreter)\\b|` +
    `\\b(?:with|in|from|to|into)\\s+(?:the\\s+)?(?:${NON_ENGLISH_LANGUAGE_NAMES})\\b|` +
    `(?:\\(|\\[|\\||/|[-–—])\\s*(?:${NON_ENGLISH_LANGUAGE_NAMES})\\s*(?:\\)|\\])?\\s*$|` +
    `\\b(?:${NON_ENGLISH_LANGUAGE_NAMES})\\b\\s*$`,
  'i'
);

export interface LanguageCheckResult {
  status: 'english' | 'skipped_non_english' | 'language_review';
  reason?: string;
  confidence?: number;
}

/** Explicit translation markers can reject a title before downloading audio. */
export function checkTitleLanguageHint(title: string | null | undefined): LanguageCheckResult | null {
  if (!title) return null;
  if (NON_LATIN_REGEX.test(title)) {
    return { status: 'skipped_non_english', reason: 'Title contains non-Latin script' };
  }
  const match = title.match(LANGUAGE_MARKER_REGEX) || title.match(MULTILINGUAL_KEYWORDS_REGEX);
  if (match) {
    return { status: 'skipped_non_english', reason: `Title indicates non-English audio: ${match[0]}` };
  }
  return null;
}

/** Requires English to be confidently detected at every sampled point in the video. */
export function classifyLanguageSamples(samples: LanguageSample[]): LanguageCheckResult {
  if (samples.length < 3) {
    return { status: 'language_review', reason: 'Too few speech-language samples' };
  }
  const nonEnglish = samples.find((sample) => sample.language.toLowerCase() !== 'en' && sample.probability >= 0.65);
  if (nonEnglish) {
    return {
      status: 'skipped_non_english',
      reason: `Detected ${nonEnglish.language} at ${Math.round(nonEnglish.offsetSeconds)}s (${Math.round(nonEnglish.probability * 100)}% confidence)`,
      confidence: nonEnglish.probability,
    };
  }
  const uncertain = samples.find((sample) => sample.language.toLowerCase() !== 'en' || sample.probability < 0.65);
  if (uncertain) {
    return {
      status: 'language_review',
      reason: `Uncertain language detection at ${Math.round(uncertain.offsetSeconds)}s`,
      confidence: uncertain.probability,
    };
  }
  return {
    status: 'english',
    confidence: Math.min(...samples.map((sample) => sample.probability)),
  };
}
