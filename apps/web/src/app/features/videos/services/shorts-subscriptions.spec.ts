import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoService } from './video.service';

describe('ChannelService & VideoService Shorts Following Sync', () => {
  let httpMock: HttpTestingController;
  let channelService: ChannelService;
  let videoService: VideoService;
  let authService: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    channelService = TestBed.inject(ChannelService);
    videoService = TestBed.inject(VideoService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('fetches only grouped/curated shorts when no channels are followed', async () => {
    const fetchPromise = videoService.fetchShorts();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(req.request.params.get('type')).toBe('SHORT');
    expect(req.request.params.get('channelIds')).toBe('__none__');
    expect(req.request.params.get('includeGroups')).toBe('true');
    req.flush({ videos: [] });
    await fetchPromise;
    expect(videoService.shorts()).toEqual([]);
    expect(videoService.shortsHasMore()).toBe(false);
  });

  it('fetches curatedOnly videos and shorts when curatedOnly=true', async () => {
    const fetchShortsPromise = videoService.fetchShorts(true, ['g1'], true);
    const shortReq = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(shortReq.request.params.get('type')).toBe('SHORT');
    expect(shortReq.request.params.get('curatedOnly')).toBe('true');
    expect(shortReq.request.params.get('groupIds')).toBe('g1');
    shortReq.flush({ videos: [] });
    await fetchShortsPromise;

    videoService.setFilter({ curatedOnly: true, groupIds: ['g1'] });
    const vidReq = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(vidReq.request.params.get('type')).toBe('VIDEO');
    expect(vidReq.request.params.get('curatedOnly')).toBe('true');
    expect(vidReq.request.params.get('groupIds')).toBe('g1');
    vidReq.flush({ videos: [] });
  });

  it('fetches shorts filtered by followed channelIds', async () => {
    localStorage.setItem(
      'subscribed_channel_ids',
      JSON.stringify(['ch-1', 'ch-2']),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    channelService = TestBed.inject(ChannelService);
    videoService = TestBed.inject(VideoService);

    const fetchPromise = videoService.fetchShorts();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(req.request.params.get('type')).toBe('SHORT');
    expect(req.request.params.get('channelIds')).toBe('ch-1,ch-2');

    req.flush({
      videos: [
        { id: 's1', title: 'Short 1', channelId: 'ch-1', type: 'SHORT' },
        { id: 's2', title: 'Short 2', channelId: 'ch-2', type: 'SHORT' },
      ],
    });

    await fetchPromise;
    expect(videoService.shorts().map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('parses { channelIds, channels } from /api/channels/subscriptions and updates local state', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'test@example.com',
      displayName: 'Test User',
    });

    const loadPromise = channelService.loadSubscriptions();
    const req = httpMock.expectOne((r) =>
      r.url.endsWith('/api/channels/subscriptions'),
    );
    req.flush({
      channelIds: ['ch-db-1', 'ch-db-2'],
      channels: [{ id: 'ch-db-1' }, { id: 'ch-db-2' }],
    });

    await loadPromise;
    expect(channelService.subscribedIds()).toEqual(['ch-db-1', 'ch-db-2']);
    expect(
      JSON.parse(localStorage.getItem('subscribed_channel_ids_user-1') ?? '[]'),
    ).toEqual(['ch-db-1', 'ch-db-2']);
  });

  it('optimistically updates followed state and persists follow/unfollow to DB when authenticated', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'test@example.com',
      displayName: 'Test User',
    });

    const followPromise = channelService.toggleSubscribe('ch-99');
    // Optimistic update happens synchronously before HTTP resolves
    expect(channelService.subscribedIds()).toContain('ch-99');

    const postReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/channels/ch-99/subscribe'),
    );
    expect(postReq.request.method).toBe('POST');
    postReq.flush({ status: 'subscribed', channelId: 'ch-99' });
    await followPromise;

    const unfollowPromise = channelService.toggleSubscribe('ch-99');
    expect(channelService.subscribedIds()).not.toContain('ch-99');

    const delReq = httpMock.expectOne((r) =>
      r.url.includes('/api/channels/ch-99/subscribe') && r.method === 'DELETE',
    );
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({ status: 'unsubscribed', channelId: 'ch-99' });
    await unfollowPromise;
  });

  it('does not overwrite newer optimistic follow with stale in-flight loadSubscriptions response', async () => {
    authService.currentUser.set({
      id: 'user-1',
      email: 'test@example.com',
      displayName: 'Test User',
    });

    const loadPromise = channelService.loadSubscriptions();
    const getReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/channels/subscriptions'),
    );

    // User follows ch-new while loadSubscriptions is still in flight
    const followPromise = channelService.toggleSubscribe('ch-new');
    const postReq = httpMock.expectOne((r) =>
      r.url.endsWith('/api/channels/ch-new/subscribe'),
    );
    postReq.flush({ status: 'subscribed', channelId: 'ch-new' });
    await followPromise;

    // Now stale GET resolves without ch-new
    getReq.flush({ channelIds: ['ch-old'], channels: [] });
    await loadPromise;

    expect(channelService.subscribedIds()).toEqual(['ch-new']);
  });

  it('W-1: fetchVideos(true) interrupts an in-flight load and ignores stale responses', async () => {
    const firstLoad = videoService.fetchVideos(true);
    const req1 = httpMock.expectOne((r) => r.url.endsWith('/api/videos') && r.params.get('type') === 'VIDEO');
    expect(videoService.isLoading()).toBe(true);

    // Filter changes while firstLoad is still in flight -> triggers fetchVideos(true)
    videoService.setFilter({ category: 'Sermons' });
    const req2 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/videos') && r.params.get('category') === 'Sermons',
    );

    // Stale first request resolves first — must be ignored and must NOT clear isLoading
    req1.flush({ videos: [{ id: 'stale-1', title: 'Stale', type: 'VIDEO' }] });
    await firstLoad;
    expect(videoService.videos()).toEqual([]);
    expect(videoService.isLoading()).toBe(true);

    // Latest request resolves
    req2.flush({ videos: [{ id: 'fresh-1', title: 'Fresh', type: 'VIDEO' }] });
    await Promise.resolve();
    expect(videoService.videos().map((v) => v.id)).toEqual(['fresh-1']);
    expect(videoService.isLoading()).toBe(false);
  });

  it('W-1: fetchShorts(true) interrupts an in-flight load and ignores stale responses', async () => {
    channelService.subscribedIds.set(['ch-1']);
    const firstLoad = videoService.fetchShorts(true);
    const req1 = httpMock.expectOne((r) => r.url.endsWith('/api/videos') && r.params.get('type') === 'SHORT');
    expect(videoService.shortsLoading()).toBe(true);

    channelService.subscribedIds.set(['ch-1', 'ch-2']);
    const secondLoad = videoService.fetchShorts(true);
    const req2 = httpMock.expectOne(
      (r) => r.url.endsWith('/api/videos') && r.params.get('channelIds') === 'ch-1,ch-2',
    );

    // Stale request finishes first — must be ignored and keep shortsLoading true
    req1.flush({ videos: [{ id: 'stale-s1', title: 'Stale Short', type: 'SHORT' }] });
    await firstLoad;
    expect(videoService.shorts()).toEqual([]);
    expect(videoService.shortsLoading()).toBe(true);

    req2.flush({ videos: [{ id: 'fresh-s1', title: 'Fresh Short', type: 'SHORT' }] });
    await secondLoad;
    expect(videoService.shorts().map((s) => s.id)).toEqual(['fresh-s1']);
    expect(videoService.shortsLoading()).toBe(false);
  });
});
