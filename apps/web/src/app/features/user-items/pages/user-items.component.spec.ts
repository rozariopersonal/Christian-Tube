import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import {
  SyncUserItem,
  UserItemsSyncService,
} from '../../../core/services/user-items-sync.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { UserItemsComponent } from './user-items.component';

function makeItemsFixture(): SyncUserItem[] {
  return [
    {
      id: 'h1',
      itemType: 'highlight',
      feature: 'bible',
      versionId: 'kjv',
      book: 'John',
      chapter: 3,
      verseStart: 16,
      targetId: 'John:3:16',
      color: '#FEF08A',
      text: 'For God so loved the world',
      deleted: false,
      updatedAt: '2026-02-01T12:00:00.000Z',
    },
    {
      id: 'b1',
      itemType: 'bookmark',
      feature: 'book',
      book: 'book-1',
      chapter: 2,
      targetId: 'book-1:2',
      text: 'The Cross',
      deleted: false,
      updatedAt: '2026-02-02T12:00:00.000Z',
    },
    {
      id: 'n1',
      itemType: 'note',
      feature: 'video',
      targetId: 'vid-42',
      text: 'Remember this sermon illustration',
      contextText: 'Sunday Message',
      deleted: false,
      updatedAt: '2026-02-03T12:00:00.000Z',
    },
  ];
}

describe('UserItemsComponent', () => {
  const currentUser = signal<{ id: string; email: string; displayName: string } | null>(null);
  const mergedItems = signal<SyncUserItem[]>([]);
  const pendingItems = signal<Record<string, SyncUserItem>>({});
  const isSyncing = signal(false);
  const syncError = signal<string | null>(null);
  const lastSyncedAt = signal<string | null>(null);
  const pendingCount = signal(0);

  let mockSync: {
    mergedItems: typeof mergedItems;
    pendingItems: typeof pendingItems;
    isSyncing: typeof isSyncing;
    syncError: typeof syncError;
    lastSyncedAt: typeof lastSyncedAt;
    pendingCount: typeof pendingCount;
    pullAndFlush: ReturnType<typeof vi.fn>;
    clearSyncError: ReturnType<typeof vi.fn>;
    deleteItemOptimistically: ReturnType<typeof vi.fn>;
    restoreItem: ReturnType<typeof vi.fn>;
  };

  let toast: CaToastService;

  beforeEach(async () => {
    currentUser.set({ id: 'u1', email: 'u1@example.com', displayName: 'Tester' });
    mergedItems.set(makeItemsFixture());
    pendingItems.set({});
    isSyncing.set(false);
    syncError.set(null);
    lastSyncedAt.set('2026-02-03T12:00:00.000Z');
    pendingCount.set(0);

    mockSync = {
      mergedItems,
      pendingItems,
      isSyncing,
      syncError,
      lastSyncedAt,
      pendingCount,
      pullAndFlush: vi.fn().mockResolvedValue(undefined),
      clearSyncError: vi.fn(() => syncError.set(null)),
      deleteItemOptimistically: vi.fn(),
      restoreItem: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [UserItemsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser } },
        { provide: UserItemsSyncService, useValue: mockSync },
      ],
    }).compileComponents();

    toast = TestBed.inject(CaToastService);
    toast.clear();
  });

  afterEach(() => {
    toast.clear();
    TestBed.resetTestingModule();
  });

  it('shows sign-in empty state when user is not authenticated', () => {
    currentUser.set(null);
    const fixture = TestBed.createComponent(UserItemsComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Sign in to view synced items');
  });

  it('renders loading skeleton when syncing with no items yet', () => {
    mergedItems.set([]);
    isSyncing.set(true);
    const fixture = TestBed.createComponent(UserItemsComponent);
    fixture.detectChanges();

    const loading = fixture.nativeElement.querySelector('[aria-busy="true"]');
    expect(loading).not.toBeNull();
  });

  it('renders empty state when signed-in user has no saved items', () => {
    mergedItems.set([]);
    const fixture = TestBed.createComponent(UserItemsComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No saved items yet');
  });

  it('renders error banner with retry and dismiss controls', () => {
    syncError.set('Could not sync saved items.');
    const fixture = TestBed.createComponent(UserItemsComponent);
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert.textContent).toContain('Could not sync saved items.');

    const buttons = Array.from(alert.querySelectorAll('button')) as HTMLButtonElement[];
    const retryBtn = buttons.find((b) => b.textContent?.trim() === 'Retry');
    retryBtn?.click();
    expect(mockSync.pullAndFlush).toHaveBeenCalledWith(true);

    const dismissBtn = buttons.find((b) => b.textContent?.trim() === 'Dismiss');
    dismissBtn?.click();
    expect(mockSync.clearSyncError).toHaveBeenCalled();
  });

  it('filters items by type, source feature, and search query, with clear filters', () => {
    const fixture = TestBed.createComponent(UserItemsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.filteredItems()).toHaveLength(3);

    comp.typeFilter.set('note');
    fixture.detectChanges();
    expect(comp.filteredItems().map((i) => i.id)).toEqual(['n1']);

    comp.featureFilter.set('bible');
    fixture.detectChanges();
    expect(comp.filteredItems()).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('No matching items');

    comp.clearFilters();
    fixture.detectChanges();
    expect(comp.filteredItems()).toHaveLength(3);

    comp.searchQuery.set('world');
    fixture.detectChanges();
    expect(comp.filteredItems().map((i) => i.id)).toEqual(['h1']);
  });

  it('triggers manual sync and handles optimistic delete with undo', () => {
    const fixture = TestBed.createComponent(UserItemsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    const syncBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Sync saved items"]',
    ) as HTMLButtonElement;
    syncBtn.click();
    expect(mockSync.pullAndFlush).toHaveBeenCalledWith(true);

    const target = makeItemsFixture()[0];
    comp.deleteItem(target);
    fixture.detectChanges();

    expect(mockSync.deleteItemOptimistically).toHaveBeenCalledWith(target);
    expect(toast.toasts().some((t) => t.message.includes('John 3:16'))).toBe(true);

    const undoBtn = fixture.nativeElement.querySelector('.undo-btn button') as HTMLButtonElement;
    expect(undoBtn).not.toBeNull();
    undoBtn.click();
    fixture.detectChanges();

    expect(mockSync.restoreItem).toHaveBeenCalledWith(target);
    expect(comp.lastDeletedItem()).toBeNull();
  });

  it('exposes ARIA tablist/tab semantics for type filters', () => {
    const fixture = TestBed.createComponent(UserItemsComponent);
    fixture.detectChanges();

    const tablist = fixture.nativeElement.querySelector('[role="tablist"]');
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    expect(tablist).not.toBeNull();
    expect(tabs.length).toBe(5);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });

  it('builds accurate sourceRoute and queryParams for article, short, mobile bible note, and book targetId', () => {
    const fixture = TestBed.createComponent(UserItemsComponent);
    const comp = fixture.componentInstance;

    const articleItem: SyncUserItem = {
      id: 'a1',
      itemType: 'text_range',
      feature: 'article',
      targetId: 'article:grace-101:ta',
      text: 'Highlight text',
      deleted: false,
      updatedAt: '2026-02-04T12:00:00.000Z',
    };
    expect(comp.sourceRoute(articleItem)).toEqual({
      commands: ['/article', 'grace-101'],
      queryParams: { lang: 'ta' },
    });

    const shortItem: SyncUserItem = {
      id: 's1',
      itemType: 'note',
      feature: 'short',
      targetId: 'short-99',
      text: 'Great point',
      deleted: false,
      updatedAt: '2026-02-04T12:00:00.000Z',
    };
    expect(comp.sourceRoute(shortItem)).toEqual({
      commands: ['/shorts'],
      queryParams: { shortId: 'short-99' },
    });

    const mobileBibleNote: SyncUserItem = {
      id: 'bn1',
      itemType: 'note',
      feature: 'bible',
      versionId: '',
      book: 'John',
      chapter: 3,
      verseStart: 16,
      targetId: 'John:3:16',
      text: 'Synced note',
      deleted: false,
      updatedAt: '2026-02-04T12:00:00.000Z',
    };
    expect(comp.sourceRoute(mobileBibleNote)).toEqual({
      commands: ['/bible'],
      queryParams: { book: 'John', chapter: '3', verse: '16' },
    });

    const bookRangeItem: SyncUserItem = {
      id: 'br1',
      itemType: 'text_range',
      feature: 'book',
      targetId: 'book:the-cross:4',
      text: 'Quoted line',
      deleted: false,
      updatedAt: '2026-02-04T12:00:00.000Z',
    };
    expect(comp.itemReference(bookRangeItem)).toBe('the-cross · Chapter 4');
    expect(comp.sourceRoute(bookRangeItem)).toEqual({
      commands: ['/books', 'the-cross', 'chapter', '4'],
    });
  });
});
