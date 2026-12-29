import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { CaToastService } from '../../shared/ui/feedback/ca-toast.service';
import { BookHighlightsService } from '../../features/books/services/book-highlights.service';
import { SyncUserItem, UserItemsSyncService } from './user-items-sync.service';

describe('UserItemsSyncService & BookHighlightsService', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let itemsSync: UserItemsSyncService;
  let bookHighlights: BookHighlightsService;
  let toast: CaToastService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    itemsSync = TestBed.inject(UserItemsSyncService);
    bookHighlights = TestBed.inject(BookHighlightsService);
    toast = TestBed.inject(CaToastService);
  });

  afterEach(() => {
    try {
      httpMock.verify();
    } finally {
      toast.clear();
      localStorage.clear();
      TestBed.resetTestingModule();
    }
  });

  async function signInAndFlushInitial(userId = 'user-1'): Promise<void> {
    authService.currentUser.set({
      id: userId,
      email: `${userId}@example.com`,
      displayName: userId,
    });
    TestBed.flushEffects();
    await Promise.resolve();

    const stateReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReq.flush({ serverTime: Date.now() });
    const itemsReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/items'));
    itemsReq.flush({ serverTime: Date.now(), items: [] });
    await Promise.resolve();
  }

  it('avoids repeated saved-item pulls when the tab becomes visible', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      await signInAndFlushInitial();
      window.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      httpMock.expectNone(r => r.url.endsWith('/api/user/items') && r.method === 'GET');
      vi.advanceTimersByTime(5 * 60_000);
      window.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      httpMock.expectOne(r => r.url.endsWith('/api/user/items') && r.method === 'GET')
        .flush({ serverTime: Date.now(), items: [] });
      await Promise.resolve();
    } finally {
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });

  it('enqueues and flushes free-form text_range highlights for books and articles', async () => {
    await signInAndFlushInitial();

    bookHighlights.addRange(
      'article:art-1:en',
      2,
      4,
      15,
      'amazing grace',
      '#FEF08A',
      'Key quote',
    );

    const postReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'POST',
    );
    const posted = postReq.request.body.items[0];
    expect(posted).toMatchObject({
      itemType: 'text_range',
      feature: 'article',
      targetId: 'article:art-1:en',
      verseStart: 2,
      startOffset: 4,
      endOffset: 15,
      text: 'amazing grace',
      contextText: 'Key quote',
      deleted: false,
    });
    postReq.flush({ results: [{ id: posted.id, status: 'ok' }] });
    await Promise.resolve();

    expect(Object.keys(itemsSync.pendingItems())).toHaveLength(0);
    expect(itemsSync.pendingCount()).toBe(0);
    expect(itemsSync.syncError()).toBeNull();
    expect(itemsSync.lastSyncedAt()).not.toBeNull();
  });

  it('merges remote and pending items by LWW and filters deleted tombstones', () => {
    const older: SyncUserItem = {
      id: 'n1',
      itemType: 'note',
      feature: 'bible',
      targetId: 'GEN:1:1',
      book: 'Genesis',
      chapter: 1,
      verseStart: 1,
      text: 'old note',
      deleted: false,
      updatedAt: '2026-01-01T10:00:00.000Z',
    };
    const newerPending: SyncUserItem = {
      ...older,
      text: 'updated note',
      updatedAt: '2026-01-02T10:00:00.000Z',
    };
    const deletedItem: SyncUserItem = {
      id: 'b1',
      itemType: 'bookmark',
      feature: 'book',
      targetId: 'book-1:2',
      text: 'Chapter 2',
      deleted: true,
      updatedAt: '2026-01-03T10:00:00.000Z',
    };
    const otherItem: SyncUserItem = {
      id: 'h1',
      itemType: 'highlight',
      feature: 'bible',
      targetId: 'PSA:23:1',
      text: 'The Lord is my shepherd',
      color: '#FEF08A',
      deleted: false,
      updatedAt: '2026-01-01T12:00:00.000Z',
    };

    itemsSync.remoteItems.set([older, otherItem, { ...deletedItem, deleted: false, updatedAt: '2026-01-01T09:00:00.000Z' }]);
    itemsSync.pendingItems.set({ n1: newerPending, b1: deletedItem });

    const merged = itemsSync.mergedItems();
    expect(merged.map((i) => i.id)).toEqual(['n1', 'h1']);
    expect(merged[0].text).toBe('updated note');
  });

  it('rolls back rejected item changes, sets syncError, and shows error toast', async () => {
    await signInAndFlushInitial();

    itemsSync.enqueueItem({
      id: 'bad-item-1',
      itemType: 'note',
      feature: 'video',
      targetId: 'vid-1',
      text: 'rejected text',
      deleted: false,
    });

    const postReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'POST',
    );
    postReq.flush({ results: [{ id: 'bad-item-1', status: 'rejected' }] });
    await Promise.resolve();
    await Promise.resolve();

    expect(itemsSync.pendingCount()).toBe(0);
    expect(itemsSync.syncError()).toContain('rejected');
    expect(toast.toasts().some((t) => t.tone === 'error')).toBe(true);

    const rollbackReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'GET',
    );
    expect(rollbackReq.request.params.has('after')).toBe(false);
    rollbackReq.flush({ serverTime: Date.now(), items: [] });
    await Promise.resolve();
  });

  it('handles permanent 422 errors with rollback refresh and error toast', async () => {
    await signInAndFlushInitial();

    itemsSync.enqueueItem({
      id: 'invalid-422',
      itemType: 'note',
      feature: 'short',
      targetId: 's-1',
      text: 'oops',
      deleted: false,
    });

    const postReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'POST',
    );
    postReq.flush({ message: 'Invalid' }, { status: 422, statusText: 'Unprocessable Entity' });
    await Promise.resolve();
    await Promise.resolve();

    expect(itemsSync.pendingCount()).toBe(0);
    expect(itemsSync.syncError()).toContain('Reverted');
    expect(toast.toasts().some((t) => t.tone === 'error')).toBe(true);

    const rollbackReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'GET',
    );
    rollbackReq.flush({ serverTime: Date.now(), items: [] });
    await Promise.resolve();
  });

  it('retains pending item and sets syncError on transient 500 error', async () => {
    await signInAndFlushInitial();

    itemsSync.enqueueItem({
      id: 'retry-item',
      itemType: 'note',
      feature: 'video',
      targetId: 'vid-2',
      text: 'keep me',
      deleted: false,
    });

    const postReq = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'POST',
    );
    postReq.flush('Server Error', { status: 500, statusText: 'Server Error' });
    await Promise.resolve();

    expect(itemsSync.pendingCount()).toBe(1);
    expect(itemsSync.pendingItems()['retry-item']).toBeDefined();
    expect(itemsSync.syncError()).toContain('retry');
  });

  it('uses incremental after cursor on subsequent pulls and merges tombstones', async () => {
    await signInAndFlushInitial();
    localStorage.removeItem('ct_web_user_items_cursor_v1_user-1');

    const firstPull = itemsSync.pullAndFlush(true);
    await Promise.resolve();
    const req1 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'GET',
    );
    req1.flush({
      updatedAt: '2026-02-01T00:00:00.000Z',
      items: [
        {
          id: 'item-1',
          itemType: 'note',
          feature: 'bible',
          targetId: 'JHN:3:16',
          text: 'For God so loved',
          deleted: false,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
        {
          id: 'item-2',
          itemType: 'bookmark',
          feature: 'book',
          targetId: 'b1:1',
          text: 'Intro',
          deleted: false,
          updatedAt: '2026-02-01T00:00:00.000Z',
        },
      ],
    });
    await firstPull;
    expect(itemsSync.mergedItems().map((i) => i.id)).toEqual(['item-1', 'item-2']);

    const secondPull = itemsSync.pullAndFlush(true);
    await Promise.resolve();
    const req2 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/user/items') && r.method === 'GET',
    );
    expect(req2.request.params.get('after')).toBe('2026-02-01T00:00:00.000Z');
    req2.flush({
      updatedAt: '2026-02-02T00:00:00.000Z',
      items: [
        {
          id: 'item-2',
          itemType: 'bookmark',
          feature: 'book',
          targetId: 'b1:1',
          deleted: true,
          updatedAt: '2026-02-02T00:00:00.000Z',
        },
      ],
    });
    await secondPull;
    expect(itemsSync.mergedItems().map((i) => i.id)).toEqual(['item-1']);
  });

  it('clears book & bible local caches and resets sync state on signOut', async () => {
    await signInAndFlushInitial('u1');
    itemsSync.syncError.set('previous error');
    localStorage.setItem('book_highlights_u1', '{}');
    localStorage.setItem('reader_text_highlights_u1', '{}');
    localStorage.setItem('bible_highlights_u1', '{}');
    localStorage.setItem('ct_web_user_items_pending_v1_u1', '{}');

    authService.signOut();
    TestBed.flushEffects();

    expect(localStorage.getItem('book_highlights_u1')).toBeNull();
    expect(localStorage.getItem('reader_text_highlights_u1')).toBeNull();
    expect(localStorage.getItem('bible_highlights_u1')).toBeNull();
    expect(localStorage.getItem('ct_web_user_items_pending_v1_u1')).toBeNull();
    expect(itemsSync.syncError()).toBeNull();
    expect(itemsSync.lastSyncedAt()).toBeNull();
    expect(itemsSync.remoteItems()).toEqual([]);
  });
});
