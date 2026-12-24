import { describe, expect, it, vi } from 'vitest';
import { BibleSearchSession } from '../services/bible-search-session.service';
import { BibleReaderSearchControlsComponent } from './bible-reader-search-controls.component';

describe('BibleReaderSearchControlsComponent', () => {
  it('keeps search state when the popup closes and opens without a new query', () => {
    const session = new BibleSearchSession();
    const controls = Object.create(
      BibleReaderSearchControlsComponent.prototype,
    ) as BibleReaderSearchControlsComponent;
    Object.defineProperty(controls, 'session', { value: session });

    controls.openSearch('  mercy  ');
    expect(session.query()).toBe('mercy');
    expect(session.popupOpen()).toBe(true);

    controls.closeSearch();
    expect(session.popupOpen()).toBe(false);
    expect(session.query()).toBe('mercy');

    controls.openSearch();
    expect(session.popupOpen()).toBe(true);
    expect(session.query()).toBe('mercy');
  });

  it('clears the session query when an explicitly blank search is submitted', () => {
    const session = new BibleSearchSession();
    const controls = Object.create(
      BibleReaderSearchControlsComponent.prototype,
    ) as BibleReaderSearchControlsComponent;
    Object.defineProperty(controls, 'session', { value: session });
    session.query.set('old search');

    controls.openSearch('');

    expect(session.query()).toBe('');
    expect(session.popupOpen()).toBe(true);
  });

  it('closes before emitting a verse jump', () => {
    const session = new BibleSearchSession();
    const emit = vi.fn();
    const controls = Object.create(
      BibleReaderSearchControlsComponent.prototype,
    ) as BibleReaderSearchControlsComponent;
    Object.defineProperties(controls, {
      session: { value: session },
      jumpTo: { value: { emit } },
    });
    session.popupOpen.set(true);
    const target = { bookNumber: 43, chapter: 3, verse: 16 };

    controls.onJumpTo(target);

    expect(session.popupOpen()).toBe(false);
    expect(emit).toHaveBeenCalledWith(target);
  });
});
