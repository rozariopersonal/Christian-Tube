import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { SyncUserItem, UserItemsSyncService } from '../../../core/services/user-items-sync.service';
import { HIGHLIGHT_PALETTE } from '../../../shared/ui/highlight-palette';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';

describe('BibleService UserItem sync parity', () => {
  let bible: BibleService;
  const remoteItems = signal<SyncUserItem[]>([]);
  const pendingItems = signal<Record<string, SyncUserItem>>({});
  const primaryBibleVersion = signal<string>('kjv');
  const enqueue = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    remoteItems.set([]);
    pendingItems.set({});
    primaryBibleVersion.set('kjv');
    enqueue.mockReset();

    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: {} },
        { provide: ReleaseDataService, useValue: { getJson: vi.fn() } },
        { provide: OnlineBibleService, useValue: { isOnlineVersion: () => false } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 'u1' }), isAuthenticated: () => true },
        },
        { provide: ReaderAppearanceService, useValue: { primaryBibleVersion } },
        {
          provide: UserItemsSyncService,
          useValue: {
            remoteItems,
            pendingItems,
            enqueueItem: enqueue,
            userCacheKey: (base: string) => `u1:${base}`,
          },
        },
      ],
    });
    bible = TestBed.inject(BibleService);
    TestBed.tick();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('reconciles mobile book-name targetIds, colorIndex, and verse ranges before books load', () => {
    expect(bible.books()).toEqual([]);

    const swatch = HIGHLIGHT_PALETTE[2];
    remoteItems.set([
      {
        id: 'm_hl_1',
        itemType: 'highlight',
        feature: 'bible',
        targetId: 'Genesis:1:3',
        book: 'Genesis',
        chapter: 1,
        verseStart: 3,
        verseEnd: 5,
        color: null,
        colorIndex: swatch.index,
        deleted: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'm_hl_2',
        itemType: 'highlight',
        feature: 'bible',
        targetId: 'John:3:16',
        color: null,
        colorIndex: 4,
        deleted: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'm_note_1',
        itemType: 'note',
        feature: 'bible',
        targetId: '1 John 2:1',
        text: 'Advocate with the Father',
        deleted: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'm_bm_1',
        itemType: 'bookmark',
        feature: 'bible',
        targetId: 'John:3:16',
        book: 'John',
        chapter: 3,
        verseStart: 16,
        text: 'For God so loved the world',
        deleted: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    TestBed.tick();

    expect(bible.highlights()['1:1:3']).toBe(swatch.hex);
    expect(bible.highlights()['1:1:4']).toBe(swatch.hex);
    expect(bible.highlights()['1:1:5']).toBe(swatch.hex);
    expect(bible.highlights()['43:3:16']).toBe(HIGHLIGHT_PALETTE[4].hex);
    expect(bible.notes()['62:2:1']).toBe('Advocate with the Father');
    expect(bible.bookmarks()).toEqual([
      expect.objectContaining({
        key: '43:3:16',
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
      }),
    ]);
  });

  it('emits colorIndex in setHighlight and contextText in saveNote', () => {
    const swatch = HIGHLIGHT_PALETTE[0];
    const loc = { bookNumber: 43, bookName: 'John', chapter: 3 };

    bible.setHighlight(16, swatch.hex, loc);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'highlight',
        targetId: '43:3:16',
        color: swatch.hex,
        colorIndex: swatch.index,
        deleted: false,
      }),
    );

    bible.setHighlight(16, null, loc);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'highlight',
        targetId: '43:3:16',
        color: null,
        colorIndex: null,
        deleted: true,
      }),
    );

    bible.saveNote(16, 'Key verse', loc, 'For God so loved the world');
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'note',
        targetId: '43:3:16',
        text: 'Key verse',
        contextText: 'For God so loved the world',
        deleted: false,
      }),
    );
  });

  it('propagates primaryBibleVersion updates into bible.version and persisted state', () => {
    expect(bible.version()).toBe('kjv');

    primaryBibleVersion.set('ESV');
    TestBed.tick();

    expect(bible.version()).toBe('esv');
    const saved = JSON.parse(localStorage.getItem('bible_reader_state') ?? '{}');
    expect(saved.version).toBe('esv');
  });
});
