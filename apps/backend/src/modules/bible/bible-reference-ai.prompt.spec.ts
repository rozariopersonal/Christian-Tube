import { BIBLE_REFERENCE_PROMPT, BIBLE_REFERENCE_PROMPT_VERSION } from './bible-reference-ai.prompt';

describe('Bible reference prompt', () => {
  it('includes canonical numeric book mappings and a new cache version', () => {
    expect(BIBLE_REFERENCE_PROMPT_VERSION).toBe('2');
    expect(BIBLE_REFERENCE_PROMPT).toContain('40=Matthew');
    expect(BIBLE_REFERENCE_PROMPT).toContain('44=Acts');
    expect(BIBLE_REFERENCE_PROMPT).toContain('66=Revelation');
  });

  it('asks for narrative context and distinguishes Judas from Judah', () => {
    expect(BIBLE_REFERENCE_PROMPT).toContain('likely books that actually describe it');
    expect(BIBLE_REFERENCE_PROMPT).toContain('[40,27,3,5] and [44,1,18,19]');
    expect(BIBLE_REFERENCE_PROMPT).toContain('Do not confuse Judas with Judah');
  });
});
