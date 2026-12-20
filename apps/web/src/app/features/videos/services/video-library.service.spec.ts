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
});
