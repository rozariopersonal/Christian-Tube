import { signal } from '@angular/core';
import { LibraryPageLanguages } from './library-page-languages';

describe('LibraryPageLanguages', () => {
  it('returns sorted known offered languages when global is All, excluding all and unknown codes', () => {
    const global = signal<string[]>(['All']);
    const page = new LibraryPageLanguages(global);
    page.setCatalogue(['ta', 'en', 'all', 'xx-unknown', 'hi', 'TA']);

    expect(page.choices()).toEqual(['en', 'hi', 'ta']);
    expect(page.effective()).toEqual(['All']);
    expect(page.isAll()).toBe(true);
    expect(page.hasLocalSelection()).toBe(false);
  });

  it('intersects global preferred languages with offered catalogue', () => {
    const global = signal<string[]>(['ta', 'de', 'en']);
    const page = new LibraryPageLanguages(global);
    page.setCatalogue(['en', 'hi', 'ta']);

    expect(page.choices()).toEqual(['ta', 'en']);
    expect(page.effective()).toEqual(['ta', 'de', 'en']);
    expect(page.isAll()).toBe(false);
  });

  it('supports in-memory multi-select toggle and clear without mutating global signal', () => {
    const global = signal<string[]>(['en', 'ta', 'hi']);
    const page = new LibraryPageLanguages(global);
    page.setCatalogue(['en', 'ta', 'hi']);

    page.toggle('ta');
    expect(Array.from(page.localSelection())).toEqual(['ta']);
    expect(page.effective()).toEqual(['ta']);
    expect(page.hasLocalSelection()).toBe(true);
    expect(global()).toEqual(['en', 'ta', 'hi']);

    page.toggle('hi');
    expect(Array.from(page.localSelection())).toEqual(['ta', 'hi']);
    expect(page.matches('ta')).toBe(true);
    expect(page.matches('hi')).toBe(true);
    expect(page.matches('en')).toBe(false);

    page.toggle('ta');
    expect(Array.from(page.localSelection())).toEqual(['hi']);

    page.clear();
    expect(page.localSelection().size).toBe(0);
    expect(page.effective()).toEqual(['en', 'ta', 'hi']);
  });

  it('ignores toggle for codes not in choices', () => {
    const global = signal<string[]>(['en']);
    const page = new LibraryPageLanguages(global);
    page.setCatalogue(['en', 'ta']);

    page.toggle('ta');
    expect(page.localSelection().size).toBe(0);
    expect(page.effective()).toEqual(['en']);
  });

  it('drops codes from localSelection when global preferred languages change', () => {
    const global = signal<string[]>(['All']);
    const page = new LibraryPageLanguages(global);
    page.setCatalogue(['en', 'ta', 'hi']);

    page.toggle('ta');
    page.toggle('hi');
    expect(Array.from(page.localSelection())).toEqual(['ta', 'hi']);

    global.set(['en', 'ta']);
    expect(page.choices()).toEqual(['en', 'ta']);
    expect(Array.from(page.localSelection())).toEqual(['ta']);
    expect(page.effective()).toEqual(['ta']);

    global.set(['en']);
    expect(page.localSelection().size).toBe(0);
    expect(page.effective()).toEqual(['en']);
  });

  it('reacts automatically when an offeredSource signal updates', () => {
    const global = signal<string[]>(['All']);
    const offered = signal<string[]>(['en', 'ta']);
    const page = new LibraryPageLanguages(global, offered);

    expect(page.choices()).toEqual(['en', 'ta']);
    page.toggle('ta');
    expect(page.effective()).toEqual(['ta']);

    offered.set(['en', 'hi']);
    expect(page.choices()).toEqual(['en', 'hi']);
    expect(page.localSelection().size).toBe(0);
    expect(page.effective()).toEqual(['All']);
  });
});
