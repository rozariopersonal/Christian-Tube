import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { RemoteSyncState, SyncOp, UserSyncService } from '../../../core/services/user-sync.service';
import { Video } from '../models/video.model';
import { VideoLibraryService } from './video-library.service';

const video: Video = {
  id: 'v', title: 'A video', thumbnailUrl: '', channelId: '', channelTitle: '',
  viewCount: 0, publishedAt: '', duration: '10:00', isLive: false,
};

describe('VideoLibraryService completion and playhead', () => {
  let remoteState: ReturnType<typeof signal<RemoteSyncState | null>>;
  let pendingOps: ReturnType<typeof signal<Record<string, SyncOp>>>;
  let account: ReturnType<typeof signal<{ id: string } | null>>;
  let enqueue: ReturnType<typeof vi.fn>;
  let clock: number;

  beforeEach(() => {
    localStorage.clear();
    remoteState = signal<RemoteSyncState | null>(null);
    pendingOps = signal<Record<string, SyncOp>>({});
    account = signal<{ id: string } | null>({ id: 'first' });
    enqueue = vi.fn();
    clock = 1000;
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: {
          currentUser: account,
          isAuthenticated: () => account() !== null,
        } },
        { provide: UserSyncService, useValue: {
          remoteState, pendingOps, enqueueWatchItem: enqueue,
          userCacheKey: (key: string) => `${key}:${account()?.id}`,
          nowServerAligned: () => ++clock,
        } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('orders in-progress IDs by recent activity and clears them when the account changes', () => {
    const library = TestBed.inject(VideoLibraryService);
    const second = { ...video, id: 'v2' };
    library.history.set([
      { video, progressSeconds: 60, durationSeconds: 600, watchedAt: 100 },
      { video: second, progressSeconds: 90, durationSeconds: 600, watchedAt: 200 },
    ]);
    library.playheads.set({
      v: { positionSeconds: 120, durationSeconds: 600, updatedAt: 300 },
      only: { positionSeconds: 30, durationSeconds: 600, updatedAt: 400 },
      completed: { positionSeconds: 600, durationSeconds: 600, updatedAt: 500 },
    });
    expect(library.inProgressVideoIds()).toEqual(['only', 'v', 'v2']);
    account.set({ id: 'second' });
    expect(library.inProgressVideoIds()).toEqual([]);
  });

  it('keeps remote completion but resumes the latest playhead rather than stale full history', () => {
    const library = TestBed.inject(VideoLibraryService);
    remoteState.set({
      serverTime: 100,
      videoCompletedIds: ['v'], videoCompletionTimes: { v: 80 },
      videoHistory: [{ video: { ...video }, progressSeconds: 600, durationSeconds: 600, watchedAt: 105 }],
      videoPlayheads: { v: { positionSeconds: 110, durationSeconds: 600, updatedAt: 100 } },
    });
    TestBed.tick();

    expect(library.isWatched('v')).toBe(true);
    expect(library.isInProgress('v')).toBe(true);
    expect(library.resumeSeconds('v')).toBe(110);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('seeds legacy completion with the original timestamp and honors a newer remote explicit reset', () => {
    localStorage.setItem('ct_web_video_playheads_v1:first', JSON.stringify({
      v: { positionSeconds: 600, durationSeconds: 600, updatedAt: 60 },
    }));
    const library = TestBed.inject(VideoLibraryService);
    expect(library.isWatched('v')).toBe(true);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_completion', itemId: 'v', isDeleted: false, clientUpdatedAt: 60,
    });
    remoteState.set({
      serverTime: 100,
      videoCompletionTombstones: { v: 80 },
      videoPlayheads: { v: { positionSeconds: 120, durationSeconds: 600, updatedAt: 79 } },
    });
    TestBed.tick();

    expect(library.isWatched('v')).toBe(false);
    expect(library.isInProgress('v')).toBe(false);
    expect(library.resumeSeconds('v')).toBe(0);
  });

  it('does not let a stale active snapshot undo an explicit local reset', () => {
    const library = TestBed.inject(VideoLibraryService);
    library.markWatched(video);
    library.markUnwatched(video.id);
    remoteState.set({
      serverTime: 1100,
      videoCompletedIds: ['v'], videoCompletionTimes: { v: 80 },
      videoPlayheads: { v: { positionSeconds: 600, durationSeconds: 600, updatedAt: 90 } },
    });
    TestBed.tick();

    expect(library.isWatched('v')).toBe(false);
    expect(library.isInProgress('v')).toBe(false);
    expect(library.resumeSeconds('v')).toBe(0);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      itemType: 'video_completion', itemId: 'v', isDeleted: true,
    }));
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      itemType: 'video_playhead', itemId: 'v', positionSeconds: 0,
    }));
  });

  it('does not expose previous-account completion or resume state while switching accounts', () => {
    const library = TestBed.inject(VideoLibraryService);
    library.markWatched(video);
    library.recordProgress(video, 200, 600);
    expect(library.isWatched('v')).toBe(true);
    expect(library.resumeSeconds('v')).toBe(200);
    account.set({ id: 'second' });
    expect(library.isWatched('v')).toBe(false);
    expect(library.resumeSeconds('v')).toBe(0);
    TestBed.tick();
    expect(library.isWatched('v')).toBe(false);
  });

  it('recordHistoryVisit prepends a new video and enqueues video_history with payloadJson', () => {
    const library = TestBed.inject(VideoLibraryService);
    library.recordHistoryVisit(video);

    expect(library.history()).toHaveLength(1);
    expect(library.history()[0]).toEqual(
      expect.objectContaining({
        video,
        progressSeconds: 0,
        durationSeconds: 600,
      }),
    );
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_history',
      itemId: video.id,
      positionSeconds: 0,
      durationSeconds: 600,
      payloadJson: JSON.stringify(video),
      isDeleted: false,
    });
    expect(enqueue).not.toHaveBeenCalledWith(
      expect.objectContaining({ itemType: 'video_playhead' }),
    );
  });

  it('recordHistoryVisit moves an existing video to the front while preserving progress and duration', () => {
    const library = TestBed.inject(VideoLibraryService);
    const other: Video = { ...video, id: 'v2', title: 'Second video', duration: '5:00' };
    library.recordProgress(video, 180, 600);
    library.recordProgress(other, 45, 300);
    enqueue.mockClear();

    library.recordHistoryVisit(video);

    expect(library.history().map((e) => e.video.id)).toEqual(['v', 'v2']);
    expect(library.history()[0].progressSeconds).toBe(180);
    expect(library.history()[0].durationSeconds).toBe(600);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_history',
      itemId: video.id,
      positionSeconds: 180,
      durationSeconds: 600,
      payloadJson: JSON.stringify(video),
      isDeleted: false,
    });
  });

  it('clearHistory batches state resets before enqueueing delete ops', () => {
    const library = TestBed.inject(VideoLibraryService);
    const second: Video = { ...video, id: 'v2', title: 'Second video' };
    library.recordProgress(video, 120, 600);
    library.recordProgress(second, 240, 600);
    enqueue.mockClear();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const order: string[] = [];
    setItemSpy.mockImplementation((key) => {
      order.push(`write:${key}`);
    });
    enqueue.mockImplementation((op) => {
      order.push(`enqueue:${op.itemType}:${op.itemId}`);
    });

    library.clearHistory();

    expect(library.history()).toEqual([]);
    expect(setItemSpy).toHaveBeenCalledTimes(3);
    const firstEnqueueIdx = order.findIndex((e) => e.startsWith('enqueue:'));
    const lastWriteIdx = order.reduce((acc, e, idx) => (e.startsWith('write:') ? idx : acc), -1);
    expect(firstEnqueueIdx).toBeGreaterThan(lastWriteIdx);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_history',
      itemId: 'v',
      isDeleted: true,
    });
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_history',
      itemId: 'v2',
      isDeleted: true,
    });
    setItemSpy.mockRestore();
  });

  it('enqueues video_search ops for add, remove, and clearRecentSearches', () => {
    const library = TestBed.inject(VideoLibraryService);
    enqueue.mockClear();

    library.addRecentSearch('Faith');
    library.addRecentSearch('Grace');
    library.addRecentSearch('faith');
    expect(library.recentSearches()).toEqual(['faith', 'Grace']);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_search',
      itemId: 'faith',
      payloadJson: JSON.stringify({ query: 'faith' }),
      isDeleted: false,
    });

    library.removeRecentSearch('Grace');
    expect(library.recentSearches()).toEqual(['faith']);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_search',
      itemId: 'grace',
      isDeleted: true,
    });

    library.clearRecentSearches();
    expect(library.recentSearches()).toEqual([]);
    expect(enqueue).toHaveBeenCalledWith({
      itemType: 'video_search',
      itemId: 'faith',
      isDeleted: true,
    });
  });

  it('merges remote videoSearches while respecting tombstones and pending ops', () => {
    const library = TestBed.inject(VideoLibraryService);
    library.addRecentSearch('LocalOnly');
    library.addRecentSearch('PendingDelete');
    library.addRecentSearch('PendingKeep');
    library.addRecentSearch('DeletedRemote');

    pendingOps.set({
      'video_search:pendingdelete': {
        opId: 'op1',
        userId: 'u',
        kind: 'watch_item',
        itemType: 'video_search',
        itemId: 'pendingdelete',
        isDeleted: true,
        clientUpdatedAt: 5000,
      },
      'video_search:pendingkeep': {
        opId: 'op2',
        userId: 'u',
        kind: 'watch_item',
        itemType: 'video_search',
        itemId: 'pendingkeep',
        isDeleted: false,
        clientUpdatedAt: 6000,
      },
    });

    remoteState.set({
      serverTime: 7000,
      videoSearches: [
        { query: 'RemoteFaith', updatedAt: 4000 },
        { query: 'PendingDelete', updatedAt: 3000 },
      ],
      videoSearchTombstones: {
        deletedremote: 4500,
      },
    });
    TestBed.flushEffects();

    expect(library.recentSearches()).toEqual([
      'PendingKeep',
      'RemoteFaith',
      'LocalOnly',
    ]);
  });
});
