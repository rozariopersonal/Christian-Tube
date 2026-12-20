import { BIBLE_REFERENCE_PROMPT, BIBLE_REFERENCE_PROMPT_VERSION } from './bible-reference-ai.prompt';

describe('Bible reference prompt', () => {
  it('includes canonical numeric book mappings and a new cache version', () => {
    expect(BIBLE_REFERENCE_PROMPT_VERSION).toBe('4');
    expect(BIBLE_REFERENCE_PROMPT).toContain('40=Matthew');
    expect(BIBLE_REFERENCE_PROMPT).toContain('44=Acts');
    expect(BIBLE_REFERENCE_PROMPT).toContain('66=Revelation');
  });

  it('recognizes misspelled names and implicit repentance in narrative', () => {
    expect(BIBLE_REFERENCE_PROMPT).toContain('zacheus repentance');
    expect(BIBLE_REFERENCE_PROMPT).toContain('[42,19,8,9]');
    expect(BIBLE_REFERENCE_PROMPT).toContain('may not use that word');
  });

  it('asks for narrative context and distinguishes Judas from Judah', () => {
    expect(BIBLE_REFERENCE_PROMPT).toContain('likely books that actually describe it');
    expect(BIBLE_REFERENCE_PROMPT).toContain('[40,27,3,5] and [44,1,18,19]');
    expect(BIBLE_REFERENCE_PROMPT).toContain('Do not confuse Judas with Judah');
  });
});
