import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import {
  SyncUserItem,
  UserItemsSyncService,
} from '../../../core/services/user-items-sync.service';
import { BookHighlightsService } from './book-highlights.service';

describe('BookHighlightsService', () => {
  const enqueueItem = vi.fn();
  const isAuthenticated = signal(true);
  const currentUser = signal<{ id: string } | null>({ id: 'u-1' });
  const remoteItems = signal<SyncUserItem[]>([]);
  const pendingItems = signal<Record<string, SyncUserItem>>({});

  let service: BookHighlightsService;

  beforeEach(() => {
    localStorage.clear();
    enqueueItem.mockClear();
    isAuthenticated.set(true);
    currentUser.set({ id: 'u-1' });
    remoteItems.set([]);
    pendingItems.set({});

    TestBed.configureTestingModule({
      providers: [
        BookHighlightsService,
        { provide: AuthService, useValue: { isAuthenticated, currentUser } },
        {
          provide: UserItemsSyncService,
          useValue: {
            remoteItems,
            pendingItems,
            enqueueItem,
            userCacheKey: (key: string) => `u1:${key}`,
          },
        },
      ],
    });

    service = TestBed.inject(BookHighlightsService);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('includes book and chapter when enqueuing book text_range add and clear ops', () => {
    service.addRange('book:pilgrims-progress:5', 2, 0, 14, 'Narrow wicket', '#FEF08A', 'Key line');

    expect(enqueueItem).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'text_range',
        feature: 'book',
        targetId: 'book:pilgrims-progress:5',
        book: 'pilgrims-progress',
        chapter: 5,
        verseStart: 2,
        startOffset: 0,
        endOffset: 14,
        deleted: false,
      }),
    );

    enqueueItem.mockClear();
    service.clearRange('book:pilgrims-progress:5', 2, 0, 14);

    expect(enqueueItem).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'text_range',
        feature: 'book',
        targetId: 'book:pilgrims-progress:5',
        book: 'pilgrims-progress',
        chapter: 5,
        verseStart: 2,
        startOffset: 0,
        endOffset: 14,
        deleted: true,
      }),
    );
  });

  it('saves, reads, deletes, and syncs article scope notes via UserItemsSyncService', () => {
    service.saveNoteForScope('article:a1:en', 3, 'Grace abounds.', 'Important point');
    expect(service.noteForScope('article:a1:en', 3)).toBe('Important point');
    expect(enqueueItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'scope_note:article:a1:en:3',
        itemType: 'note',
        feature: 'article',
        targetId: 'article:a1:en',
        verseStart: 3,
        text: 'Grace abounds.',
        contextText: 'Important point',
        deleted: false,
      }),
    );

    enqueueItem.mockClear();
    service.saveNoteForScope('article:a1:en', 3, 'Grace abounds.', '');
    expect(service.noteForScope('article:a1:en', 3)).toBe('');
    expect(enqueueItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'scope_note:article:a1:en:3',
        itemType: 'note',
        feature: 'article',
        deleted: true,
      }),
    );
  });
});
