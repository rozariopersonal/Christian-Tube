import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkTitleLanguageHint, classifyLanguageSamples } from '../src/language_filter.js';
import type { LanguageSample } from '../src/types.js';

describe('transcription language eligibility', () => {
  it('uses explicit title indicators only as an early rejection hint', () => {
    assert.equal(checkTitleLanguageHint('Sermon with Tamil translation')?.status, 'skipped_non_english');
    assert.equal(checkTitleLanguageHint('தேவன் is good')?.status, 'skipped_non_english');
    assert.equal(checkTitleLanguageHint('English message from CFC India'), null);
    assert.equal(checkTitleLanguageHint('The Beginning of CFC in Tamilnadu (English)'), null);
    assert.equal(checkTitleLanguageHint('The Sermon On The Mount Is Important (Malayalam)')?.status, 'skipped_non_english');
    assert.equal(checkTitleLanguageHint('All That Jesus Taught (with Romanian Subtitles)')?.status, 'skipped_non_english');
    assert.equal(checkTitleLanguageHint('English / Tamil')?.status, 'skipped_non_english');
    // The channel name and metadata are not enough to reject spoken English.
    assert.equal(checkTitleLanguageHint('An English sermon about the Spanish Armada'), null);
  });

  it('recognizes non-English language labels observed in video titles', () => {
    const labels = [
      'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Romanian', 'Marathi', 'Danish',
      'Dutch', 'Odia', 'Spanish', 'Chinese', 'German', 'Russian', 'Norwegian', 'Arabic',
      'French', 'Hungarian', 'Portuguese', 'Greek', 'Gujarati', 'Macedonian', 'Hebrew',
      'Indonesian', 'Korean', 'Polish',
    ];
    for (const label of labels) {
      assert.equal(
        checkTitleLanguageHint(`Message title (${label})`)?.status,
        'skipped_non_english',
        `Expected ${label} title tag to be skipped`
      );
    }
  });

  it('accepts only when all sampled speech is confidently English', () => {
    const samples: LanguageSample[] = [
      { language: 'en', probability: 0.99, offsetSeconds: 120 },
      { language: 'en', probability: 0.91, offsetSeconds: 900 },
      { language: 'en', probability: 0.88, offsetSeconds: 1700 },
    ];
    assert.deepEqual(classifyLanguageSamples(samples), { status: 'english', confidence: 0.88 });
  });

  it('rejects confidently detected non-English or mixed-language samples', () => {
    const decision = classifyLanguageSamples([
      { language: 'en', probability: 0.98, offsetSeconds: 100 },
      { language: 'ta', probability: 0.91, offsetSeconds: 800 },
      { language: 'en', probability: 0.95, offsetSeconds: 1400 },
    ]);
    assert.equal(decision.status, 'skipped_non_english');
    assert.match(decision.reason || '', /Detected ta/);
  });

  it('routes low confidence and insufficient speech samples to review', () => {
    assert.equal(classifyLanguageSamples([
      { language: 'en', probability: 0.98, offsetSeconds: 100 },
      { language: 'en', probability: 0.40, offsetSeconds: 800 },
      { language: 'en', probability: 0.95, offsetSeconds: 1400 },
    ]).status, 'language_review');
    assert.equal(classifyLanguageSamples([]).status, 'language_review');
  });

});
