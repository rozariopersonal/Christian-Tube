import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ArticleCollectionsService } from './article-collections.service';

describe('ArticleCollectionsService', () => {
  const user = signal<{ id: string } | null>(null);
  const canSync = signal(true);
  const api = { get: vi.fn(() => of([])), post: vi.fn(() => of({})) };
  const auth = { currentUser: user, canSync };
  let collections: ArticleCollectionsService;

  beforeEach(() => {
    localStorage.clear();
    user.set(null);
    canSync.set(true);
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [ArticleCollectionsService,
      { provide: ApiService, useValue: api }, { provide: AuthService, useValue: auth }] });
    collections = TestBed.inject(ArticleCollectionsService);
    TestBed.flushEffects();
  });
  afterEach(() => { TestBed.resetTestingModule(); localStorage.clear(); });

  it('coalesces progress and uses the mutation response without reloading all rows', async () => {
    api.post.mockImplementation((...args: unknown[]) => {
      const event = args[1] as { key: string; value: unknown };
      return of({ key: event.key, state: { progress: event.value } });
    });
    user.set({ id: 'one' }); TestBed.flushEffects();
    await new Promise(resolve => setTimeout(resolve, 0));
    const key = collections.key('en', 'a');
    collections.start(key); collections.position(key, 20, 2); collections.position(key, 60, 6);
    expect(api.post).not.toHaveBeenCalled();
    await collections.sync();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(collections.get(key).progress?.percent).toBe(60);
    api.post.mockReset(); api.post.mockReturnValue(of({}));
  });

  it('keeps flags independent and retains completion during a reread', () => {
    const key = collections.key('EN', '2026_11_29');
    expect(key).toBe('en:2026_11_29');
    collections.favourite(key);
    collections.later(key);
    collections.start(key);
    collections.position(key, 42, 12);
    collections.position(key, 10, 3);
    expect(collections.get(key).progress?.percent).toBe(42);
    collections.position(key, 100, 25);
    expect(collections.get(key)).toMatchObject({ favourite: true, later: false, completed: true });
    collections.start(key);
    expect(collections.get(key)).toMatchObject({ completed: true, progress: { percent: 0 } });
    collections.later(key);
    expect(collections.get(key).later).toBe(true);
    expect(JSON.parse(localStorage.getItem('ct_article_collections_v1_guest')!).states[key].completed).toBe(true);
  });

  it('isolates accounts and sends queued changes to the signed-in account', async () => {
    const key = collections.key('en', 'a');
    collections.favourite(key);
    user.set({ id: 'one' }); TestBed.flushEffects();
    await Promise.resolve();
    expect(collections.get(key).favourite).toBeUndefined();
    collections.later(key);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.post).toHaveBeenCalled();
    user.set(null); TestBed.flushEffects();
    expect(collections.get(key).favourite).toBe(true);
  });

  it('offers an explicit merge for guest collections after loading the account', async () => {
    const key = collections.key('en', 'a');
    collections.favourite(key);
    collections.later(key);
    collections.start(key);
    collections.position(key, 100, 10);
    user.set({ id: 'one' }); TestBed.flushEffects();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(collections.guestAvailable()).toBe(true);
    collections.mergeGuestCollections();
    expect(collections.guestAvailable()).toBe(false);
    expect(localStorage.getItem('ct_article_collections_v1_guest')).toBeNull();
    expect(api.post).toHaveBeenCalled();
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  it('triggers sync when canSync transitions from false to true', async () => {
    canSync.set(false);
    user.set({ id: 'one' });
    TestBed.flushEffects();
    const key = collections.key('en', 'sync-later');
    collections.favourite(key);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.post).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();

    canSync.set(true);
    TestBed.flushEffects();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.post).toHaveBeenCalledWith('/api/user/article-collections', expect.objectContaining({
      key,
      kind: 'favourite',
      value: true,
    }));
    expect(api.get).toHaveBeenCalledWith('/api/user/article-collections');
  });
});
