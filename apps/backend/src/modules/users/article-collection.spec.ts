import { mergeArticleEvent, parseArticleEvent } from './article-collection';

describe('article collections', () => {
  const event = (kind: 'favourite' | 'later' | 'complete', value: boolean, at: number) =>
    parseArticleEvent({ key: 'en:2026_11_29', kind, value, at });
  it('keeps independent flags and ignores stale changes', () => {
    let state = mergeArticleEvent({}, event('favourite', true, 20));
    state = mergeArticleEvent(state, event('later', true, 30));
    state = mergeArticleEvent(state, event('favourite', false, 10));
    expect(state).toMatchObject({ favourite: true, later: true });
  });
  it('retains completion and preserves a later save after completion', () => {
    const state = mergeArticleEvent({ later: true, laterAt: 40 }, event('complete', true, 30));
    expect(state).toMatchObject({ completed: true, later: true });
  });
  it('keeps newer sessions and furthest progress', () => {
    const p = (session: string, started: number, percent: number) =>
      parseArticleEvent({ key: 'en:a', kind: 'progress', at: 100, value: { session, started, percent } });
    let state = mergeArticleEvent({}, p('new', 30, 20));
    state = mergeArticleEvent(state, p('old', 10, 99));
    state = mergeArticleEvent(state, p('new', 30, 10));
    expect(state.progress).toMatchObject({ session: 'new', percent: 20 });
  });
  it('rejects malformed and future events', () => {
    expect(() => parseArticleEvent({ key: '../bad', kind: 'later', value: true, at: 1 })).toThrow();
    expect(() => parseArticleEvent({ key: 'en:a', kind: 'progress', value: {}, at: Date.now() })).toThrow();
    expect(() => parseArticleEvent({ key: 'en:a', kind: 'later', value: true, at: Date.now() + 120000 })).toThrow();
  });
});
