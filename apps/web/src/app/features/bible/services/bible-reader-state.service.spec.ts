import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { UserItemsSyncService } from '../../../core/services/user-items-sync.service';
import { SelectedBibleVerse } from '../models/bible-verse-selection';
import { BibleReaderStateService } from './bible-reader-state.service';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';

const first: SelectedBibleVerse = {
  bookNumber: 1,
  bookName: 'Genesis',
  chapter: 1,
  verse: 1,
  text: 'First chapter',
};
const second: SelectedBibleVerse = {
  ...first,
  chapter: 2,
  text: 'Second chapter',
};

describe('Bible reader cross-chapter actions', () => {
  let bible: BibleService;
  let state: BibleReaderStateService;
  const enqueue = vi.fn();
  const fetchVerses = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    enqueue.mockReset();
    fetchVerses.mockReset();
    TestBed.configureTestingModule({
      providers: [
        BibleReaderStateService,
        { provide: ApiService, useValue: {} },
        { provide: ReleaseDataService, useValue: { getJson: fetchVerses } },
        { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 'reader' }), isAuthenticated: () => true },
        },
        { provide: ReaderAppearanceService, useValue: { primaryBibleVersion: () => 'kjv' } },
        {
          provide: UserItemsSyncService,
          useValue: {
            remoteItems: signal([]),
            pendingItems: signal({}),
            enqueueItem: enqueue,
            userCacheKey: (base: string) => `reader:${base}`,
          },
        },
      ],
    });
    bible = TestBed.inject(BibleService);
    state = TestBed.inject(BibleReaderStateService);
    bible.books.set([{ bookNumber: 1, name: 'Genesis', chapters: 50 }]);
    bible.bookNumber.set(1);
    bible.chapter.set(2);
    TestBed.tick();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('keeps highlight, bookmark and note keys separate for equal verse numbers', () => {
    bible.setHighlight(1, '#123456', first);
    bible.setHighlight(1, '#654321');
    bible.toggleBookmark(first, first);
    bible.toggleBookmark(second);
    bible.saveNote(1, ' Earlier chapter ', first);
    bible.saveNote(1, 'Current chapter');

    expect(state.highlightFor(1, first)).toBe('#12345655');
    expect(state.highlightFor(1)).toBe('#65432155');
    expect(state.noteFor(1, first)).toBe('Earlier chapter');
    expect(state.noteFor(1)).toBe('Current chapter');
    expect(bible.bookmarks().map(({ key, chapter, text }) => ({ key, chapter, text }))).toEqual([
      { key: '1:2:1', chapter: 2, text: second.text },
      { key: '1:1:1', chapter: 1, text: first.text },
    ]);
    expect(
      enqueue.mock.calls.map(([item]) => [item.itemType, item.targetId, item.chapter]),
    ).toEqual([
      ['highlight', '1:1:1', 1],
      ['highlight', '1:2:1', 2],
      ['bookmark', '1:1:1', 1],
      ['bookmark', '1:2:1', 2],
      ['note', '1:1:1', 1],
      ['note', '1:2:1', 2],
    ]);

    bible.setHighlight(1, null, first);
    bible.toggleBookmark(first, first);
    bible.saveNote(1, '', first);
    expect(state.highlightFor(1, first)).toBe('transparent');
    expect(state.noteFor(1, first)).toBeUndefined();
    expect(bible.isBookmarked(1)).toBe(true);
    expect(state.highlightFor(1)).toBe('#65432155');
    expect(state.noteFor(1)).toBe('Current chapter');
    expect(enqueue.mock.calls.slice(-3).map(([item]) => [item.targetId, item.deleted])).toEqual([
      ['1:1:1', true],
      ['1:1:1', true],
      ['1:1:1', true],
    ]);
  });

  it('preserves selection across chapters but exposes cross references only for a current single verse', () => {
    const refs = [{ bt: 'JHN', c: 1, v: 1 }];
    bible.crossRefs.set([{ v: 1, refs }]);
    const term = { reference: { book: 1, chapter: 2, verse: 1 }, lemma: 'rest' };
    bible.study.set({ terms: [term, { reference: { book: 1, chapter: 2, verse: 2 } }] });
    state.toggleSelectVerse(first);
    expect(state.singleVerse()).toEqual(first);
    expect(state.selectedCrossRefs()).toEqual([]);
    expect(state.selectedStudyTerms()).toEqual([]);
    state.toggleSelectVerse(second);
    expect([...state.selectedKeys()]).toEqual(['verse-1-1-1', 'verse-1-2-1']);
    expect(state.selectedVerse()).toEqual(second);
    expect(state.singleVerse()).toBeNull();
    expect(state.selectedCrossRefs()).toEqual([]);
    state.toggleSelectVerse(first);
    expect(state.selectedCrossRefs()).toEqual(refs);
    expect(state.selectedStudyTerms()).toEqual([term]);
    state.clearSelection();
    expect(state.selectedVerse()).toBeNull();
    expect(state.selectedKeys().size).toBe(0);
  });

  it('resolves selections using the active translation, including other chapters', async () => {
    bible.version.set('web');
    bible.verses.set([{ verse: 1, text: 'New second chapter' }]);
    fetchVerses.mockResolvedValue([{ verse: 1, text: 'New first chapter' }]);
    await expect(state.resolveSelectionForVersion([first, second])).resolves.toEqual([
      { ...first, text: 'New first chapter' },
      { ...second, text: 'New second chapter' },
    ]);
    expect(fetchVerses).toHaveBeenCalledWith('bibles/web/1/1.json');
    expect(fetchVerses).toHaveBeenCalledTimes(1);
  });

  it('never reuses fallback chapter text as the selected translation', async () => {
    bible.version.set('web');
    bible.verses.set([{ verse: 1, text: 'Fallback text' }]);
    bible.fallbackNotice.set('Showing KJV');
    fetchVerses.mockRejectedValue(new Error('Unavailable'));
    await expect(state.resolveSelectionForVersion([second])).resolves.toEqual([]);
    expect(fetchVerses).toHaveBeenCalledWith('bibles/web/1/2.json');
  });

  it('copies the cross-chapter selection in canonical order and skips empty copy', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      state.copySelected();
      expect(writeText).not.toHaveBeenCalled();
      state.toggleSelectVerse(second);
      state.toggleSelectVerse(first);
      state.copySelected();
      expect(writeText).toHaveBeenCalledWith(
        'Genesis 1:1; Genesis 2:1 (KJV)\nGenesis 1:1 — First chapter\nGenesis 2:1 — Second chapter',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses cached verses for the open chapter and requests the exact other chapter', async () => {
    bible.verses.set([second]);
    fetchVerses.mockResolvedValue([first]);
    await expect(state.loadVersesForChapter(1, 2)).resolves.toEqual([second]);
    expect(fetchVerses).not.toHaveBeenCalled();
    await expect(state.loadVersesForChapter(1, 1)).resolves.toEqual([first]);
    expect(fetchVerses).toHaveBeenCalledWith('bibles/kjv/1/1.json');
  });

  it('computes contrast-safe foreground color and cross-chapter bookmark state', () => {
    expect(state.highlightForegroundFor(1, first)).toBeNull();
    expect(state.isBookmarked(1, first)).toBe(false);

    bible.setHighlight(1, '#111827', first);
    bible.setHighlight(1, '#FEF08A');
    bible.toggleBookmark(first, first);

    expect(state.highlightColorFor(1, first)).toBe('#111827');
    expect(state.highlightForegroundFor(1, first)).toBe('#FFFFFF');
    expect(state.highlightForegroundFor(1)).toBe('#111827');
    expect(state.isBookmarked(1, first)).toBe(true);
    expect(state.isBookmarked(1)).toBe(false);
  });

  it('exposes active version attribution notice and handles unknown version fallback', () => {
    bible.version.set('kjv');
    expect(state.activeVersionInfo().license).toBe('Public Domain');
    expect(state.activeVersionAttribution()).toContain('King James Version 1611');

    bible.version.set('unknown_ver');
    expect(state.activeVersionInfo().fullName).toBe('UNKNOWN_VER');
    expect(state.activeVersionAttribution()).toBe('UNKNOWN_VER');
  });
});
