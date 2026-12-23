import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { WebAnalyticsService } from '../analytics/web-analytics.service';
import { AudioPlayerService } from '../../features/audio/services/audio-player.service';
import { BibleService } from '../../features/bible/services/bible.service';
import { BookHighlightsService } from '../../features/books/services/book-highlights.service';
import { ChannelService } from '../../features/channels/services/channel.service';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { ContentPreferencesService } from './content-preferences.service';
import { UserItemsSyncService } from './user-items-sync.service';
import { DEFERRED_SYNC_INTERVAL_MS, UserSyncService } from './user-sync.service';

describe('UserSyncService', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let userSync: UserSyncService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    userSync = TestBed.inject(UserSyncService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('refreshes on visibility only after the freshness window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
      TestBed.flushEffects();
      await Promise.resolve();
      httpMock.expectOne(r => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
      await Promise.resolve();
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      httpMock.expectNone(r => r.url.endsWith('/api/user/state'));
      vi.advanceTimersByTime(5 * 60_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      httpMock.expectOne(r => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
      await Promise.resolve();
    } finally {
      visibility.mockRestore();
    }
  });

  it('includes analytics in preference sync and retains it without acknowledgement', async () => {
    authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne(r => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();
    const analytics = TestBed.inject(WebAnalyticsService);
    analytics.trackFeatureAction('articles', 'open');
    userSync.enqueuePreference('themeMode', 'dark');
    const first = userSync.flushOutbox(true);
    const prefs = httpMock.expectOne(r => r.url.endsWith('/api/user/preferences'));
    expect(prefs.request.body.analytics.events).toHaveLength(1);
    prefs.flush({ themeMode: 'dark' });
    await first;
    expect(analytics.queuedCount()).toBe(1);
    userSync.enqueuePreference('themeMode', 'light');
    const second = userSync.flushOutbox(true);
    const next = httpMock.expectOne(r => r.url.endsWith('/api/user/preferences'));
    next.flush({ themeMode: 'light', analyticsAccepted: 1 });
    await second;
    expect(analytics.queuedCount()).toBe(0);
  });

  it('keeps progress and preferences local until the hourly checkpoint', async () => {
    vi.useFakeTimers();
    authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({ serverTime: Date.now() });
    await Promise.resolve();

    userSync.enqueuePreference('themeMode', 'light');
    userSync.enqueuePreference('themeMode', 'dark');
    userSync.enqueueWatchItem({ itemType: 'video_playhead', itemId: 'v', positionSeconds: 10 });
    userSync.enqueueWatchItem({ itemType: 'video_playhead', itemId: 'v', positionSeconds: 42 });
    userSync.enqueueWatchItem({ itemType: 'audio_playback', itemId: 'audio', positionSeconds: 21 });
    userSync.enqueueSubscription('channel', true);
    httpMock.expectOne((r) => r.url.endsWith('/api/channels/channel/subscribe')).flush({});
    await Promise.resolve();
    httpMock.expectNone((r) => r.url.includes('/api/user/watch-items/batch') || r.url.includes('/api/user/preferences'));

    vi.advanceTimersByTime(DEFERRED_SYNC_INTERVAL_MS - 1);
    httpMock.expectNone((r) => r.url.includes('/api/user/watch-items/batch') || r.url.includes('/api/user/preferences'));
    vi.advanceTimersByTime(1);
    const batch = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(batch.request.body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemType: 'video_playhead', positionSeconds: 42 }),
      expect.objectContaining({ itemType: 'audio_playback', positionSeconds: 21 }),
    ]));
    batch.flush({ results: batch.request.body.items.map((i: { opId: string }) => ({ opId: i.opId, status: 'ok' })) });
    await Promise.resolve();
    const prefs = httpMock.expectOne((r) => r.url.endsWith('/api/user/preferences'));
    expect(prefs.request.body.themeMode).toBe('dark');
    prefs.flush({ themeMode: 'dark' });
    await Promise.resolve();
  });

  it('flushes pending changes with keepalive when the page is hidden', async () => {
    authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();
    userSync.enqueuePreference('themeMode', 'dark');
    userSync.enqueueWatchItem({ itemType: 'video_playhead', itemId: 'v', positionSeconds: 25 });
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    const prefs = httpMock.expectOne((r) => r.url.endsWith('/api/user/preferences'));
    const batch = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(prefs.request.keepalive).toBe(true);
    expect(batch.request.keepalive).toBe(true);
    prefs.flush({ themeMode: 'dark' });
    batch.flush({ results: [{ opId: batch.request.body.items[0].opId, status: 'ok' }] });
    await Promise.resolve();
  });

  it('splits large deferred queues into bounded watch batches', async () => {
    authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();
    for (let i = 0; i < 101; i++) {
      userSync.enqueueWatchItem({
        itemType: 'video_history', itemId: `v${i}`, payloadJson: i < 2 ? 'é'.repeat(14000) : '{}',
      });
    }
    const flush = userSync.flushOutbox(true);
    const lengths: number[] = [];
    for (let i = 0; i < 2; i++) {
      const batch = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
      const items = batch.request.body.items as Array<{ opId: string }>;
      lengths.push(items.length);
      batch.flush({ results: items.map(({ opId }) => ({ opId, status: 'ok' })) });
      await Promise.resolve();
    }
    await flush;
    expect(lengths).toEqual([1, 100]);
    expect(userSync.pendingOps()).toEqual({});
  });

  it('dispatches pending preferences before sign-out clears local storage', async () => {
    authService.currentUser.set({ id: 'u1', email: 'u@example.com', displayName: 'User' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();
    userSync.enqueuePreference('themeMode', 'dark');
    authService.signOut({ silent: true });
    const prefs = httpMock.expectOne((r) => r.url.endsWith('/api/user/preferences'));
    expect(prefs.request.keepalive).toBe(true);
    prefs.flush({ themeMode: 'dark' });
    await Promise.resolve();
  });

  it('coalesces multiple updates to the same (itemType, itemId) in pendingOps', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'u1@example.com',
      displayName: 'U1',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    const stateReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReq.flush({ serverTime: Date.now() + 5000 });
    await Promise.resolve();

    userSync.enqueueWatchItem({
      itemType: 'video_playhead',
      itemId: 'vid-1',
      positionSeconds: 10,
    });
    userSync.enqueueWatchItem({
      itemType: 'video_playhead',
      itemId: 'vid-1',
      positionSeconds: 45,
    });

    const pending = userSync.pendingOps();
    expect(Object.keys(pending)).toEqual(['video_playhead:vid-1']);
    expect(pending['video_playhead:vid-1'].positionSeconds).toBe(45);

    const batchReqs = httpMock.match((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(batchReqs).toHaveLength(0);
    const flush = userSync.flushOutbox(true);
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(req.request.body.items).toHaveLength(1);
    req.flush({ results: [{ opId: req.request.body.items[0].opId, status: 'ok' }] });
    await flush;
  });

  it('keeps a followed channel when an older state pull completes after the write', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'u1@example.com',
      displayName: 'U1',
    });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({ serverTime: Date.now(), subscriptions: [] });
    await Promise.resolve();

    const pull = userSync.pullAndFlush(true);
    await Promise.resolve();
    const stale = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));

    userSync.enqueueSubscription('ch-new', true);
    httpMock
      .expectOne((r) => r.url.endsWith('/api/channels/ch-new/subscribe'))
      .flush({ status: 'subscribed', channelId: 'ch-new' });
    await Promise.resolve();
    expect(userSync.pendingOps()['sub:ch-new']).toBeUndefined();

    stale.flush({ serverTime: Date.now(), subscriptions: [] });
    await pull;
    expect(userSync.remoteState()?.subscriptions).toEqual(['ch-new']);
  });

  it('pulls again after a rejected edit when an older state pull is in flight', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'u1@example.com',
      displayName: 'U1',
    });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({ serverTime: Date.now(), watchLater: [] });
    await Promise.resolve();

    const pull = userSync.pullAndFlush(true);
    await Promise.resolve();
    const stale = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));

    userSync.enqueueWatchItem({
      itemType: 'watch_later',
      itemId: 'video-1',
      payloadJson: JSON.stringify({ id: 'video-1', title: 'Optimistic title' }),
    });
    const rejectedOp = Object.values(userSync.pendingOps()).find(
      (op) => op.itemType === 'watch_later',
    );
    expect(rejectedOp).toBeDefined();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'))
      .flush({ results: [{ opId: rejectedOp!.opId, status: 'rejected' }] });

    stale.flush({
      serverTime: Date.now(),
      watchLater: [{ video: { id: 'video-1', title: 'Stale title' }, updatedAt: 1 }],
    });
    await pull;
    await Promise.resolve();

    const refresh = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    refresh.flush({ serverTime: Date.now(), watchLater: [] });
    await userSync.pullAndFlush(true);
    expect(userSync.remoteState()?.watchLater).toEqual([]);
  });

  it('patches acknowledged history and playback data in the server state shape', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'u1@example.com',
      displayName: 'U1',
    });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({
        serverTime: Date.now(),
        videoHistory: [],
        videoHistoryTombstones: {},
        videoPlayheads: {},
        audioPlayback: null,
      });
    await Promise.resolve();

    userSync.enqueueWatchItem({
      itemType: 'video_history',
      itemId: 'history-1',
      positionSeconds: 33,
      durationSeconds: 180,
      payloadJson: JSON.stringify({ id: 'history-1', title: 'Recent video' }),
    });
    userSync.enqueueWatchItem({
      itemType: 'video_playhead',
      itemId: 'playhead-1',
      positionSeconds: 72,
      durationSeconds: 240,
    });
    userSync.enqueueWatchItem({
      itemType: 'audio_playback',
      itemId: 'track-1',
      positionSeconds: 19,
      durationSeconds: 90,
      payloadJson: JSON.stringify({ title: 'Audio track' }),
    });

    const flush = userSync.flushOutbox(true);
    const batch = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
    batch.flush({
      results: (batch.request.body.items as Array<{ opId: string }>).map((item) => ({
        opId: item.opId,
        status: 'ok',
      })),
    });
    await flush;

    const state = userSync.remoteState()!;
    expect(state.videoHistory?.[0]).toMatchObject({
      video: { id: 'history-1', title: 'Recent video' },
      progressSeconds: 33,
      durationSeconds: 180,
    });
    expect(state.videoPlayheads?.['playhead-1']).toMatchObject({
      positionSeconds: 72,
      durationSeconds: 240,
    });
    expect(state.audioPlayback).toMatchObject({
      trackId: 'track-1',
      positionSeconds: 19,
      durationSeconds: 90,
      payloadJson: JSON.stringify({ title: 'Audio track' }),
    });
  });

  it('acknowledges completion separately from playback and keeps a newer reset over old evidence', async () => {
    authService.currentUser.set({ id: 'watcher', email: 'u@example.com', displayName: 'Viewer' });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({
      serverTime: Date.now(),
      videoPlayheads: { v: { positionSeconds: 140, updatedAt: 100 } },
    });
    await Promise.resolve();

    const send = async (clientUpdatedAt: number, isDeleted: boolean) => {
      userSync.enqueueWatchItem({ itemType: 'video_completion', itemId: 'v', clientUpdatedAt, isDeleted });
      const request = httpMock.expectOne((r) => r.url.endsWith('/api/user/watch-items/batch'));
      expect(request.request.body.items[0]).toMatchObject({
        itemType: 'video_completion', itemId: 'v', clientUpdatedAt, isDeleted,
      });
      request.flush({ results: [{ opId: request.request.body.items[0].opId, status: 'ok' }] });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    };
    await send(100, false);
    expect(userSync.remoteState()?.videoCompletedIds).toEqual(['v']);
    expect(userSync.remoteState()?.videoCompletionTimes?.['v']).toBe(100);
    expect(userSync.remoteState()?.videoPlayheads?.['v'].positionSeconds).toBe(140);

    await send(200, true);
    await send(150, false);
    expect(userSync.remoteState()?.videoCompletedIds).toEqual([]);
    expect(userSync.remoteState()?.videoCompletionTombstones?.['v']).toBe(200);
  });

  it('preserves pending ops on 401 and drops rejected ops on 404', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'u1@example.com',
      displayName: 'U1',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    const stateReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReq.flush({ serverTime: Date.now() });
    await Promise.resolve();

    userSync.enqueueSubscription('ch-deleted', true);
    const subReq = httpMock.expectOne((r) => r.url.endsWith('/api/channels/ch-deleted/subscribe'));
    subReq.flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });
    await Promise.resolve();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(userSync.pendingOps()['sub:ch-deleted']).toBeUndefined();
    const refresh = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    refresh.flush({ serverTime: Date.now(), subscriptions: [] });
    await userSync.pullAndFlush(true);

    userSync.enqueueSubscription('ch-valid', true);
    const subReq2 = httpMock.expectOne((r) => r.url.endsWith('/api/channels/ch-valid/subscribe'));
    subReq2.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    expect(userSync.pendingOps()['sub:ch-valid']).toBeDefined();
  });

  it('isolates pending ops per userId without cross-user handoff', async () => {
    authService.currentUser.set({
      id: 'user-a',
      email: 'a@example.com',
      displayName: 'User A',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    const stateReqA = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReqA.flush({ serverTime: Date.now() });
    await Promise.resolve();

    userSync.enqueueSubscription('ch-a', true);
    const subReqA = httpMock.expectOne((r) => r.url.endsWith('/api/channels/ch-a/subscribe'));
    subReqA.flush(null, { status: 503, statusText: 'Unavailable' });
    await Promise.resolve();
    expect(userSync.pendingOps()['sub:ch-a']).toBeDefined();

    // Switch to another authenticated user
    authService.currentUser.set({
      id: 'user-b',
      email: 'b@example.com',
      displayName: 'User B',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    httpMock.expectNone((r) => r.url.endsWith('/api/channels/ch-a/subscribe'));
    const stateReqB = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReqB.flush({ serverTime: Date.now(), subscriptions: [] });
    await Promise.resolve();

    expect(userSync.pendingOps()).toEqual({});
  });

  it('clears all on-device user data from localStorage on signOut', async () => {
    const channels = TestBed.inject(ChannelService);
    const videoLibrary = TestBed.inject(VideoLibraryService);

    localStorage.setItem('current_user', JSON.stringify({ id: 'u1' }));
    localStorage.setItem('auth_token', 'tok');
    localStorage.setItem('subscribed_channel_ids_u1', JSON.stringify(['ch-1']));
    localStorage.setItem('ct_web_watch_history_v1_u1', JSON.stringify([{ id: 'v1' }]));
    localStorage.setItem('ct_web_sync_pending_v2_u1', JSON.stringify({ x: 1 }));
    localStorage.setItem('audio_last_track', JSON.stringify({ id: 't1' }));
    localStorage.setItem('theme_mode', 'dark');

    authService.signOut();
    TestBed.flushEffects();
    await Promise.resolve();

    expect(localStorage.length).toBe(0);
    expect(channels.subscribedIds()).toEqual([]);
    expect(videoLibrary.history()).toEqual([]);
  });

  it('hydrates all feature services from remoteState without re-triggering infinite effect loops', async () => {
    const videoLibrary = TestBed.inject(VideoLibraryService);
    const channels = TestBed.inject(ChannelService);
    const prefs = TestBed.inject(ContentPreferencesService);
    const bookHighlights = TestBed.inject(BookHighlightsService);
    const bible = TestBed.inject(BibleService);
    const audio = TestBed.inject(AudioPlayerService);
    TestBed.inject(UserItemsSyncService);

    authService.currentUser.set({
      id: 'u-full',
      email: 'full@example.com',
      displayName: 'Full User',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    const subsReq = httpMock.expectOne((r) => r.url.endsWith('/api/channels/subscriptions'));
    subsReq.flush({ channelIds: ['ch-1'], channels: [] });

    const stateReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    stateReq.flush({
      serverTime: Date.now(),
      preferences: { languages: ['en', 'ta'], themeMode: 'dark' },
      subscriptions: ['ch-1'],
      watchLater: [{ video: { id: 'v1', title: 'Video 1' }, updatedAt: 1000 }],
      videoHistory: [
        {
          video: { id: 'v2', title: 'Video 2' },
          progressSeconds: 30,
          durationSeconds: 120,
          watchedAt: 2000,
        },
      ],
      videoPlayheads: { v2: { positionSeconds: 30, updatedAt: 2000 } },
      audioPlayback: {
        trackId: 't1',
        positionSeconds: 15,
        durationSeconds: 300,
        updatedAt: 3000,
      },
    });

    const itemsReq = httpMock.expectOne((r) => r.url.endsWith('/api/user/items'));
    itemsReq.flush({
      serverTime: Date.now(),
      items: [
        {
          id: 'range:book:b1:0:1:0-5',
          itemType: 'text_range',
          feature: 'book',
          targetId: 'book:b1:0',
          verseStart: 1,
          startOffset: 0,
          endOffset: 5,
          text: 'Grace',
          color: '#FEF08A',
          deleted: false,
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'bible_hl:1:1:1',
          itemType: 'highlight',
          feature: 'bible',
          targetId: '1:1:1',
          color: '#FEF08A',
          deleted: false,
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    await Promise.resolve();
    TestBed.flushEffects();

    expect(videoLibrary.watchLater().map((v) => v.id)).toEqual(['v1']);
    expect(videoLibrary.history().map((h) => h.video.id)).toEqual(['v2']);
    expect(videoLibrary.getVideoPosition('v2')).toBe(30);
    expect(channels.subscribedIds()).toEqual(['ch-1']);
    expect(prefs.preferredLanguages()).toEqual(['en', 'ta']);
    expect(bookHighlights.rangesForLine('book:b1:0', 1)).toHaveLength(1);
    expect(bible.highlights()['1:1:1']).toBe('#FCE0B1');
    expect(audio.currentTrack()?.id).toBe('t1');

    httpMock.match((r) => r.url.includes('manifest.json')).forEach((r) => r.flush({}));
  });

  it('flushes playlist_op entries strictly sequentially (FIFO) across all actions', async () => {
    authService.currentUser.set({
      id: 'user-pl',
      email: 'pl@example.com',
      displayName: 'PL',
    });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();

    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'create',
      payload: {
        id: 'pl-1',
        title: 'Sermons',
        description: 'Notes',
        playlist: { id: 'pl-1', title: 'Sermons', description: 'Notes', videos: [] },
      },
      clientUpdatedAt: 1000,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'add_item',
      payload: {
        videoId: 'v1',
        playlist: { id: 'pl-1', title: 'Sermons', videos: [{ id: 'v1' }] },
      },
      clientUpdatedAt: 1001,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'update',
      payload: {
        title: 'Sermons Updated',
        description: null,
        playlist: { id: 'pl-1', title: 'Sermons Updated', videos: [{ id: 'v1' }] },
      },
      clientUpdatedAt: 1002,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'reorder',
      payload: {
        videoIds: ['v1'],
        playlist: { id: 'pl-1', title: 'Sermons Updated', videos: [{ id: 'v1' }] },
      },
      clientUpdatedAt: 1003,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'remove_item',
      payload: {
        videoId: 'v1',
        playlist: { id: 'pl-1', title: 'Sermons Updated', videos: [] },
      },
      clientUpdatedAt: 1004,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-1',
      action: 'delete',
      clientUpdatedAt: 1005,
    });

    expect(userSync.hasPendingPlaylistOps('pl-1')).toBe(true);
    expect(userSync.hasPendingPlaylistOps('other')).toBe(false);

    // Only the first op should be in flight at a time
    const req1 = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists'),
    );
    expect(req1.request.body).toMatchObject({ id: 'pl-1', title: 'Sermons' });
    req1.flush({ id: 'pl-1' });
    await new Promise((r) => setTimeout(r, 0));

    const req2 = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists/pl-1/items'),
    );
    expect(req2.request.body).toMatchObject({ videoId: 'v1' });
    req2.flush({ ok: true });
    await new Promise((r) => setTimeout(r, 0));

    const req3 = httpMock.expectOne(
      (r) => r.method === 'PATCH' && r.url.endsWith('/api/user/playlists/pl-1'),
    );
    expect(req3.request.body).toMatchObject({ title: 'Sermons Updated' });
    req3.flush({ id: 'pl-1' });
    await new Promise((r) => setTimeout(r, 0));

    const req4 = httpMock.expectOne(
      (r) => r.method === 'PUT' && r.url.endsWith('/api/user/playlists/pl-1/items/reorder'),
    );
    expect(req4.request.body).toMatchObject({ videoIds: ['v1'] });
    req4.flush({ ok: true });
    await new Promise((r) => setTimeout(r, 0));

    const req5 = httpMock.expectOne(
      (r) =>
        r.method === 'DELETE' &&
        r.url.includes('/api/user/playlists/pl-1/items/v1?clientUpdatedAt='),
    );
    req5.flush({ ok: true });
    await new Promise((r) => setTimeout(r, 0));

    const req6 = httpMock.expectOne(
      (r) => r.method === 'DELETE' && r.url.includes('/api/user/playlists/pl-1?clientUpdatedAt='),
    );
    req6.flush({ ok: true });
    await new Promise((r) => setTimeout(r, 0));

    expect(userSync.hasPendingPlaylistOps('pl-1')).toBe(false);
  });

  it('drops permanent 400/404 playlist ops but stops FIFO and retains ops on 5xx or 401', async () => {
    authService.currentUser.set({
      id: 'user-err',
      email: 'err@example.com',
      displayName: 'Err',
    });
    TestBed.flushEffects();
    await Promise.resolve();
    httpMock.expectOne((r) => r.url.endsWith('/api/user/state')).flush({ serverTime: Date.now() });
    await Promise.resolve();

    userSync.enqueuePlaylistOp({
      playlistId: 'pl-404',
      action: 'update',
      payload: { title: 'Missing' },
      clientUpdatedAt: 2000,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-500',
      action: 'create',
      payload: { title: 'Retry Me' },
      clientUpdatedAt: 2001,
    });
    userSync.enqueuePlaylistOp({
      playlistId: 'pl-500',
      action: 'add_item',
      payload: { videoId: 'v9' },
      clientUpdatedAt: 2002,
    });

    // 404 is dropped so queue proceeds to next op
    const r404 = httpMock.expectOne(
      (r) => r.method === 'PATCH' && r.url.endsWith('/api/user/playlists/pl-404'),
    );
    r404.flush({ message: 'Not found' }, { status: 404, statusText: 'Not Found' });
    await new Promise((r) => setTimeout(r, 0));
    expect(userSync.hasPendingPlaylistOps('pl-404')).toBe(false);

    // 503 stops FIFO loop — add_item is NOT sent yet, both ops retained
    const r503 = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists'),
    );
    r503.flush(null, { status: 503, statusText: 'Unavailable' });
    await new Promise((r) => setTimeout(r, 0));

    const refresh = httpMock.expectOne((r) => r.url.endsWith('/api/user/state'));
    refresh.flush({ serverTime: Date.now(), playlists: [] });
    await Promise.resolve();

    expect(userSync.hasPendingPlaylistOps('pl-500')).toBe(true);
    const remaining = Object.values(userSync.pendingOps()).filter(
      (op) => op.kind === 'playlist_op',
    );
    expect(remaining.map((o) => o.playlistAction)).toEqual(['create', 'add_item']);

    // Manual flush with 401 pauses auth and retains ops
    void userSync.flushOutbox();
    await Promise.resolve();
    const r401 = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists'),
    );
    r401.flush(null, { status: 401, statusText: 'Unauthorized' });
    await new Promise((r) => setTimeout(r, 0));
    expect(userSync.hasPendingPlaylistOps('pl-500')).toBe(true);
  });

  it('setFavourite returns false when signed out and does not enqueue or mutate state', () => {
    authService.currentUser.set(null);
    TestBed.flushEffects();

    const applied = userSync.setFavourite({
      itemType: 'favourite_video',
      itemId: 'vid-guest',
      favourite: true,
      payloadSnapshot: { title: 'Guest Video', channelTitle: 'Ch' },
    });

    expect(applied).toBe(false);
    expect(Object.keys(userSync.pendingOps())).toEqual([]);
    expect(userSync.isFavourite('favourite_video', 'vid-guest')).toBe(false);
  });

  it('setFavourite returns true when signed in, preserves payloadSnapshot in optimistic state and payloadJson', async () => {
    authService.currentUser.set({
      id: 'user-fav',
      email: 'fav@example.com',
      displayName: 'Favouriter',
    });
    TestBed.flushEffects();
    await Promise.resolve();

    httpMock
      .expectOne((r) => r.url.endsWith('/api/user/state'))
      .flush({
        serverTime: Date.now(),
        // Include a malformed row without video to verify optional chaining safety
        favouriteVideos: [{ video: undefined as unknown as Record<string, unknown>, favouriteAt: 1 }],
      });
    await Promise.resolve();

    const snapshot = {
      title: 'Grace Upon Grace',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      channelTitle: 'CFC',
    };

    const applied = userSync.setFavourite({
      itemType: 'favourite_video',
      itemId: 'vid-42',
      favourite: true,
      payloadSnapshot: snapshot,
    });

    expect(applied).toBe(true);
    expect(userSync.isFavourite('favourite_video', 'vid-42')).toBe(true);
    const optimistic = userSync.favouriteItems('favourite_video').find((v) => v['id'] === 'vid-42');
    expect(optimistic?.['title']).toBe('Grace Upon Grace');
    expect(optimistic?.['channelTitle']).toBe('CFC');

    const pending = userSync.pendingOps()['favourite_video:vid-42'];
    expect(pending?.payloadJson).toBe(JSON.stringify(snapshot));

    const batchReqs = httpMock.match((r) => r.url.endsWith('/api/user/watch-items/batch'));
    expect(batchReqs.length).toBeGreaterThanOrEqual(1);
    batchReqs.forEach((req) =>
      req.flush({
        results: (req.request.body.items as Array<{ opId: string }>).map((i) => ({
          opId: i.opId,
          status: 'ok',
        })),
      }),
    );
    await new Promise((r) => setTimeout(r, 0));

    httpMock
      .match((r) => r.url.endsWith('/api/user/state'))
      .forEach((req) =>
        req.flush({
          serverTime: Date.now(),
          favouriteVideos: [{ video: { ...snapshot, id: 'vid-42' }, favouriteAt: Date.now() }],
        }),
      );
    await new Promise((r) => setTimeout(r, 0));
  });
});
