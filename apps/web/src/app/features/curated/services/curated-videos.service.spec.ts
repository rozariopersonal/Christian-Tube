import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CuratedVideosService } from './curated-videos.service';

describe('CuratedVideosService', () => {
  let service: CuratedVideosService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CuratedVideosService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  it('fetches and mutates video groups', async () => {
    const pubPromise = service.fetchPublicGroups();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/video-groups'))
      .flush([{ id: 'g1', name: 'Testimony', isActive: true, sortOrder: 0, videoCount: 1, shortCount: 0, songCount: 0, totalCount: 1 }]);
    const groups = await pubPromise;
    expect(groups).toHaveLength(1);

    const createPromise = service.createGroup({ name: 'New Group', iconName: 'church' });
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/video-groups'))
      .flush({ id: 'g2', name: 'New Group', isActive: true, sortOrder: 0, videoCount: 0, shortCount: 0, songCount: 0, totalCount: 0 });
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/api/video-groups'))
      .flush([]);
    const created = await createPromise;
    expect(created.id).toBe('g2');

    const updPromise = service.updateGroup('g2', { name: 'Renamed' });
    httpMock
      .expectOne((r) => r.method === 'PATCH' && r.url.endsWith('/api/video-groups/g2'))
      .flush({ id: 'g2', name: 'Renamed', isActive: true, sortOrder: 0, videoCount: 0, shortCount: 0, songCount: 0, totalCount: 0 });
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/api/video-groups'))
      .flush([]);
    expect((await updPromise).name).toBe('Renamed');

    const delPromise = service.deleteGroup('g2');
    httpMock
      .expectOne((r) => r.method === 'DELETE' && r.url.endsWith('/api/video-groups/g2'))
      .flush({});
    await Promise.resolve();
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/api/video-groups'))
      .flush([]);
    await delPromise;
  });

  it('searches YouTube, manages curated videos, and submits/moderates requests', async () => {
    const searchPromise = service.searchYoutube('faith');
    httpMock
      .expectOne((r) => r.url.includes('/api/videos/search-youtube'))
      .flush([{ id: 'vid12345678', title: 'Faith Talk', channelName: 'CH', thumbnail: 't', isShort: false }]);
    expect(await searchPromise).toHaveLength(1);

    const addPromise = service.addCuratedVideo({ urlOrId: 'vid12345678', mediaKind: 'VIDEO', groupId: 'g1' });
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/videos/curated'))
      .flush({ id: 'vid12345678', title: 'Faith Talk', channelId: '', channelName: 'CH' });
    expect((await addPromise).id).toBe('vid12345678');

    const listPromise = service.fetchCuratedVideos({ groupId: 'g1' });
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.includes('/api/videos/curated'))
      .flush({ videos: [{ id: 'vid12345678', title: 'Faith Talk' }] });
    expect(await listPromise).toHaveLength(1);

    const reqPromise = service.submitVideoRequest({ youtubeUrl: 'https://youtu.be/vid12345678', mediaKind: 'VIDEO' });
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/videos/request'))
      .flush({ id: 'r1', youtubeUrl: 'https://youtu.be/vid12345678', mediaKind: 'VIDEO', status: 'PENDING', createdAt: '2026-01-01' });
    expect((await reqPromise).id).toBe('r1');

    const modPromise = service.approveVideoRequest('r1');
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/videos/requests/r1/approve'))
      .flush({});
    await modPromise;

    const rejPromise = service.rejectVideoRequest('r1');
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/videos/requests/r1/reject'))
      .flush({});
    await rejPromise;
  });
});
