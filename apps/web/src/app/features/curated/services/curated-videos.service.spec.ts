import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { VideoService } from '../../videos/services/video.service';
import { CuratedVideosService } from './curated-videos.service';

describe('CuratedVideosService', () => {
  let service: CuratedVideosService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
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

    const adminPromise = service.fetchAdminGroups();
    httpMock
      .expectOne((r) => r.url.endsWith('/api/video-groups/admin/all'))
      .flush([{ id: 'g1', name: 'Testimony', isActive: true, sortOrder: 0, videoCount: 1, shortCount: 0, songCount: 0, totalCount: 1 }]);
    expect(await adminPromise).toHaveLength(1);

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

    const patchPromise = service.updateCuratedVideo('vid12345678', { mediaKind: 'SONG', groupId: null });
    httpMock
      .expectOne((r) => r.method === 'PATCH' && r.url.endsWith('/api/videos/curated/vid12345678'))
      .flush({ id: 'vid12345678', title: 'Faith Talk', channelId: '', channelName: 'CH', mediaKind: 'SONG' });
    expect((await patchPromise).mediaKind).toBe('SONG');

    const listPromise = service.fetchCuratedVideos({ groupId: 'g1' });
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.includes('/api/videos/curated'))
      .flush({ videos: [{ id: 'vid12345678', title: 'Faith Talk' }] });
    expect(await listPromise).toHaveLength(1);

    const delCuratedPromise = service.deleteCuratedVideo('vid12345678');
    httpMock
      .expectOne((r) => r.method === 'DELETE' && r.url.endsWith('/api/videos/curated/vid12345678'))
      .flush({});
    await delCuratedPromise;

    const reqPromise = service.submitVideoRequest({ youtubeUrl: 'https://youtu.be/vid12345678', mediaKind: 'VIDEO' });
    httpMock
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/api/videos/request'))
      .flush({ id: 'r1', youtubeUrl: 'https://youtu.be/vid12345678', mediaKind: 'VIDEO', status: 'PENDING', createdAt: '2026-01-01' });
    expect((await reqPromise).id).toBe('r1');

    const reqsPromise = service.fetchVideoRequests('PENDING');
    httpMock
      .expectOne((r) => r.method === 'GET' && r.url.includes('/api/videos/requests'))
      .flush([{ id: 'r1', youtubeUrl: 'https://youtu.be/vid12345678', mediaKind: 'VIDEO', status: 'PENDING', createdAt: '2026-01-01' }]);
    expect(await reqsPromise).toHaveLength(1);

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

  it('renders GroupAvatarComponent, standalone VideoCard groupName, and VideoService group filters', async () => {
    const avatarFixture = TestBed.createComponent(GroupAvatarComponent);
    avatarFixture.componentRef.setInput('iconName', 'church');
    avatarFixture.componentRef.setInput('iconColor', 'accent');
    avatarFixture.componentRef.setInput('label', 'Church');
    avatarFixture.detectChanges();
    expect(avatarFixture.nativeElement.textContent?.trim()).toBe('church');

    const cardFixture = TestBed.createComponent(VideoCardComponent);
    cardFixture.componentRef.setInput('video', {
      id: 'v1',
      title: 'Standalone Video',
      thumbnailUrl: 'https://img/1.jpg',
      channelId: '',
      channelTitle: 'Speaker',
      viewCount: 10,
      publishedAt: '2026-01-01T00:00:00Z',
      isLive: false,
      groupName: 'Testimony',
    });
    cardFixture.detectChanges();
    expect(cardFixture.nativeElement.textContent).toContain('Testimony');

    const videoService = TestBed.inject(VideoService);
    videoService.setFilter({ groupIds: ['g1'] });
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(req.request.params.get('groupIds')).toBe('g1');
    req.flush({ videos: [] });

    const relPromise = videoService.fetchRelatedVideos({
      id: 'v1',
      title: 'T',
      thumbnailUrl: '',
      channelId: '',
      channelTitle: 'S',
      viewCount: 0,
      publishedAt: '2026-01-01',
      isLive: false,
      groupId: 'g1',
    });
    const relReq = httpMock.expectOne((r) => r.url.endsWith('/api/videos'));
    expect(relReq.request.params.get('groupId')).toBe('g1');
    relReq.flush({ videos: [] });
    await relPromise;
    expect(TestBed.inject(AuthService).isAdmin()).toBe(false);
  });

  it('returns an empty list when fetchPublicGroups fails', async () => {
    const pubPromise = service.fetchPublicGroups(true);
    httpMock
      .expectOne((r) => r.url.endsWith('/api/video-groups'))
      .flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    expect(await pubPromise).toEqual([]);
  });
});

