import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { UserItemsSyncService } from '../../../core/services/user-items-sync.service';
import { BibleService } from '../services/bible.service';
import { OnlineBibleService } from '../services/online-bible.service';
import { BibleReaderComponent } from './bible-reader.component';

afterEach(() => vi.restoreAllMocks());

describe('Bible version switching', () => {
  it('uses the visible chapter before clearing the infinite reader', async () => {
    let book = 43;
    let chapter = 3;
    const loadVersion = vi.fn(async (_version: string, nextBook: number, nextChapter: number) => {
      book = nextBook;
      chapter = nextChapter;
    });
    const element = document.createElement('div');
    element.id = 'verse-43-3-15';
    element.scrollIntoView = vi.fn();
    document.body.append(element);
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const routeVerse = { set: vi.fn() };
    const reader = Object.create(BibleReaderComponent.prototype) as BibleReaderComponent;
    Object.assign(reader, {
      spreadMode: () => false,
      syncVisibleChapterFromScroll: vi.fn(),
      displayBookNumber: () => book,
      displayChapter: () => chapter,
      visibleVerse: () => 16,
      versionSwitchRequest: 0,
      switchingVersion: signal(false),
      routeReady: { set: vi.fn() },
      routeVerse,
      state: { selection: signal([]), resolveSelectionForVersion: async () => [] },
      refreshVerseToolbarAnchor: vi.fn(),
      resetInfiniteChapters: () => { book = 1; chapter = 1; },
      bible: {
        loadVersion, bookNumber: () => book, chapter: () => chapter,
        verses: () => [{ verse: 15, text: 'Combined verse' }],
      },
      loadPrimaryParallel: async () => {},
    });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    try {
      await reader.selectVersion('niv');
      expect(loadVersion).toHaveBeenCalledWith('niv', 43, 3);
      expect(routeVerse.set).toHaveBeenCalledWith(15);
      expect(element.scrollIntoView).toHaveBeenCalled();
      expect(scrollBy).toHaveBeenCalledWith(0, -140);
    } finally {
      element.remove();
      vi.unstubAllGlobals();
    }
  });

  it('ignores an older version response after a newer switch', async () => {
    let finishOld!: (value: unknown) => void;
    const oldBooks = new Promise((resolve) => { finishOld = resolve; });
    const getJson = vi.fn(async (path: string) => {
      if (path === 'bibles/old/books.json') return oldBooks;
      if (path.endsWith('/books.json')) return [{ bookNumber: 43, name: 'John', chapters: 21 }];
      if (path === 'book_names.json') return {};
      if (path === 'bibles/niv/43/3.json') return [{ verse: 1, text: 'New text' }];
      return [];
    });
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: {} },
      { provide: ReleaseDataService, useValue: { getJson, prefetchJson: vi.fn(), prefetchBatch: vi.fn() } },
      { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false } },
      { provide: AuthService, useValue: { currentUser: signal(null), isAuthenticated: () => false } },
      { provide: ReaderAppearanceService, useValue: { primaryBibleVersion: () => 'kjv' } },
      { provide: UserItemsSyncService, useValue: { remoteItems: signal([]) } },
    ] });
    const bible = TestBed.inject(BibleService);
    const old = bible.loadVersion('old', 1, 1);
    await bible.loadVersion('niv', 43, 3);
    finishOld([{ bookNumber: 1, name: 'Genesis', chapters: 50 }]);
    await old;
    expect(bible.version()).toBe('niv');
    expect(bible.bookNumber()).toBe(43);
    expect(bible.chapter()).toBe(3);
    expect(bible.verses()).toEqual([{ verse: 1, text: 'New text' }]);
    expect(bible.loading()).toBe(false);
  });

  it('does not restore dismissed selections or apply an older switch', async () => {
    const original = [{ bookNumber: 43, bookName: 'John', chapter: 3, verse: 2, text: 'Old' }];
    const selection = signal(original);
    let finishOld!: () => void;
    const oldLoad = new Promise<void>((resolve) => { finishOld = resolve; });
    const reader = Object.create(BibleReaderComponent.prototype) as BibleReaderComponent;
    Object.assign(reader, {
      spreadMode: () => false, syncVisibleChapterFromScroll: vi.fn(),
      displayBookNumber: () => 43, displayChapter: () => 3, visibleVerse: () => 2,
      versionSwitchRequest: 0, switchingVersion: signal(false),
      routeReady: { set: vi.fn() }, routeVerse: { set: vi.fn() },
      resetInfiniteChapters: vi.fn(), refreshVerseToolbarAnchor: vi.fn(),
      state: {
        selection,
        resolveSelectionForVersion: async (previous: typeof original) =>
          previous.map((v) => ({ ...v, text: 'New' })),
      },
      bible: {
        loadVersion: (id: string) => id === 'old' ? oldLoad : Promise.resolve(),
        verses: () => [{ verse: 2, text: 'New' }], bookNumber: () => 43, chapter: () => 3,
      },
      loadPrimaryParallel: async () => {},
    });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    try {
      const old = reader.selectVersion('old');
      selection.set([]);
      await reader.selectVersion('new');
      finishOld();
      await old;
      expect(selection()).toEqual([]);
      expect(reader.switchingVersion()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('focuses the target verse when jumping to a bookmark or cross-reference', async () => {
    const loadChapter = vi.fn().mockResolvedValue(undefined);
    const loadPrimaryParallel = vi.fn().mockResolvedValue(undefined);
    const focusVerse = vi.fn();
    const routeVerse = { set: vi.fn() };
    const reader = Object.create(BibleReaderComponent.prototype) as BibleReaderComponent;
    Object.assign(reader, {
      showBookmarks: signal(true),
      showCrossRefs: signal(true),
      showStudy: signal(true),
      state: { clearSelection: vi.fn() },
      resetInfiniteChapters: vi.fn(),
      routeVerse,
      bible: { loadChapter, jumpToAbbrev: vi.fn() },
      loadPrimaryParallel,
      focusVerse,
    });

    await reader.jumpToBookmark(43, 3, 16);
    expect(reader.showBookmarks()).toBe(false);
    expect(routeVerse.set).toHaveBeenCalledWith(16);
    expect(loadChapter).toHaveBeenCalledWith(43, 3);
    expect(loadPrimaryParallel).toHaveBeenCalledTimes(1);
    expect(focusVerse).toHaveBeenCalledWith(16);

    loadChapter.mockClear();
    loadPrimaryParallel.mockClear();
    focusVerse.mockClear();
    routeVerse.set.mockClear();

    await reader.jumpToCrossRef('ROM', 5, 8);
    expect(reader.showCrossRefs()).toBe(false);
    expect(reader.showStudy()).toBe(false);
    expect(routeVerse.set).toHaveBeenCalledWith(8);
    expect(loadChapter).toHaveBeenCalledWith(45, 5);
    expect(loadPrimaryParallel).toHaveBeenCalledTimes(1);
    expect(focusVerse).toHaveBeenCalledWith(8);
  });
});
