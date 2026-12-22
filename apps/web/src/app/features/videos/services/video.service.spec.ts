import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoService } from './video.service';

describe('VideoService search & shorts parity', () => {
  let httpMock: HttpTestingController;
  let channelService: ChannelService;
  let service: VideoService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    channelService = TestBed.inject(ChannelService);
    service = TestBed.inject(VideoService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('loads once for unchanged server filters and reloads when source filters change', async () => {
    service.setFilter({ onlySubscribed: false });
    const initial = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    service.setFilter({ onlySubscribed: false });
    httpMock.expectNone((r) => r.url.endsWith('/api/videos'));
    initial.flush({ videos: [{ id: 'v1', title: 'Video', type: 'VIDEO' }] });
    await Promise.resolve();

    service.setFilter({ onlySubscribed: false });
    httpMock.expectNone((r) => r.url.endsWith('/api/videos'));
    service.setFilter({ channelIds: ['a', 'b'], onlySubscribed: false });
    const changed = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    changed.flush([]);
    await Promise.resolve();
    service.setFilter({ channelIds: ['b', 'a'], onlySubscribed: false });
    httpMock.expectNone((r) => r.url.endsWith('/api/videos'));
  });

  it('retries an unchanged filter after the initial request fails', async () => {
    service.setFilter({});
    httpMock.expectOne((r) => r.url.endsWith('/api/videos')).flush({}, { status: 500, statusText: 'Error' });
    await Promise.resolve();
    service.setFilter({});
    httpMock.expectOne((r) => r.url.endsWith('/api/videos')).flush([]);
    await Promise.resolve();
  });

  it('loads in-progress videos in bounded batches and reuses the result', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `v${i}`);
    const loading = service.loadInProgressVideos([...ids, 'v0']);
    const requests = httpMock.match((r) => r.url.endsWith('/api/videos/lookup'));
    expect(requests).toHaveLength(2);
    expect(requests.map((r) => r.request.body.videoIds.length)).toEqual([100, 1]);
    requests[0].flush([{ id: 'v0', title: 'First' }]);
    requests[1].flush([{ id: 'v100', title: 'Last' }]);
    await loading;
    expect(service.inProgressVideos().map((v) => v.id)).toEqual(['v0', 'v100']);
    await service.loadInProgressVideos(ids);
    httpMock.expectNone((r) => r.url.endsWith('/api/videos/lookup'));
  });

  it('allows the feed fallback when lookup fails and supports retry', async () => {
    const loading = service.loadInProgressVideos(['v1']);
    httpMock.expectOne((r) => r.url.endsWith('/api/videos/lookup'))
      .flush({}, { status: 404, statusText: 'Not Found' });
    await loading;
    expect(service.inProgressLookupFailed()).toBe(true);
    const retry = service.loadInProgressVideos(['v1'], true);
    httpMock.expectOne((r) => r.url.endsWith('/api/videos/lookup')).flush([]);
    await retry;
    expect(service.inProgressLookupFailed()).toBe(false);
  });

  it('returns empty array without HTTP call when search query is blank', async () => {
    const result = await service.searchVideos('   ');
    expect(result).toEqual([]);
    httpMock.expectNone(() => true);
  });

  it('queries GET /api/search with q, type, sort, limit, and offset params', async () => {
    const promise = service.searchVideos('  faith over fear  ', {
      type: 'VIDEO',
      sort: 'popular',
      limit: 12,
      offset: 24,
    });

    const req = httpMock.expectOne((r) => r.url.endsWith('/api/search'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('q')).toBe('faith over fear');
    expect(req.request.params.has('search')).toBe(false);
    expect(req.request.params.get('type')).toBe('VIDEO');
    expect(req.request.params.get('sort')).toBe('popular');
    expect(req.request.params.get('limit')).toBe('12');
    expect(req.request.params.get('offset')).toBe('24');

    req.flush({
      videos: [{ id: 'v1', title: 'Faith Over Fear', type: 'VIDEO' }],
    });

    const results = await promise;
    expect(results.map((v) => v.id)).toEqual(['v1']);
  });

  it('uses default type=ALL, sort=relevance, limit=24, offset=0 on searchVideos', async () => {
    const promise = service.searchVideos('grace');
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/search'));
    expect(req.request.params.get('q')).toBe('grace');
    expect(req.request.params.get('type')).toBe('ALL');
    expect(req.request.params.get('sort')).toBe('relevance');
    expect(req.request.params.get('limit')).toBe('24');
    expect(req.request.params.get('offset')).toBe('0');
    req.flush([]);
    expect(await promise).toEqual([]);
  });

  it('cancels in-flight searchVideos request when AbortSignal aborts', async () => {
    const controller = new AbortController();
    const promise = service.searchVideos('sermon', { signal: controller.signal });

    const req = httpMock.expectOne((r) => r.url.endsWith('/api/search'));
    expect(req.cancelled).toBe(false);

    controller.abort();
    expect(req.cancelled).toBe(true);
    await expect(promise).rejects.toThrow();
  });

  it('rejects immediately if AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(new Error('already aborted'));
    await expect(
      service.searchVideos('grace', { signal: controller.signal }),
    ).rejects.toThrow('already aborted');
    httpMock.expectNone(() => true);
  });

  it('omits channelIds in fetchShorts when subscribed channels list is empty', async () => {
    channelService.subscribedIds.set([]);
    const promise = service.fetchShorts(true);

    const req = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(req.request.params.get('type')).toBe('SHORT');
    expect(req.request.params.has('channelIds')).toBe(false);
    expect(req.request.params.get('includeGroups')).toBe('true');

    req.flush({
      videos: [{ id: 's1', title: 'All Short', type: 'SHORT' }],
    });
    await promise;
    expect(service.shorts().map((s) => s.id)).toEqual(['s1']);
  });
});
