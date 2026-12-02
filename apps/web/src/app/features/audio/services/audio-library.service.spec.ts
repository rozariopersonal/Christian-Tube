import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AudioTrack } from '../models/audio.model';
import {
  AudioLibraryService,
  isAudioComUrl,
  isStreamUrlExpired,
} from './audio-library.service';
import { UnifiedPlaylistService } from './unified-playlist.service';

describe('AudioLibraryService & UnifiedPlaylistService', () => {
  let httpMock: HttpTestingController;
  let library: AudioLibraryService;
  let playlists: UnifiedPlaylistService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    library = TestBed.inject(AudioLibraryService);
    playlists = TestBed.inject(UnifiedPlaylistService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  describe('Audio.com stream resolution fix', () => {
    it('detects audio.com URLs and expired presigned URLs', () => {
      expect(isAudioComUrl('https://audio.com/church/audio/123456')).toBe(true);
      expect(isAudioComUrl('https://cdn.audio.com/stream/abc.mp3')).toBe(true);
      expect(isAudioComUrl('https://cdn.example.org/sermon.mp3')).toBe(false);

      const expiredAmz =
        'https://s3.amazonaws.com/bucket/a.mp3?X-Amz-Date=20200101T000000Z&X-Amz-Expires=300';
      expect(isStreamUrlExpired(expiredAmz)).toBe(true);

      const futureAmz =
        'https://s3.amazonaws.com/bucket/a.mp3?X-Amz-Date=20990101T000000Z&X-Amz-Expires=3600';
      expect(isStreamUrlExpired(futureAmz)).toBe(false);
    });

    it('calls GET /api/audio/stream/:id for Audio.com tracks and caches until forceRefresh', async () => {
      const track: AudioTrack = {
        id: 'trk-audio-1',
        title: 'Grace Alone',
        seriesId: 'ser-1',
        seriesTitle: 'Foundations',
        durationSeconds: 1800,
        audioUrl: 'https://audio.com/channel/audio/987654321',
        streamUrl: 'https://s3.amazonaws.com/old-expired.mp3',
      };

      const p1 = library.resolveStreamUrl(track);
      const req1 = httpMock.expectOne(
        (r) => r.url.endsWith('/api/audio/stream/trk-audio-1') && !r.params.has('contractVersion'),
      );
      req1.flush({
        data: {
          trackId: 'trk-audio-1',
          streamUrl: 'https://cdn.signed.example/fresh-1.mp3',
          fallbackUrls: [
            'https://backup.example/fresh-1.mp3',
            'https://cdn.signed.example/fresh-1.mp3',
          ],
          expiresAt: Date.now() + 3_600_000,
          source: 'audio.com',
        },
      });

      const res1 = await p1;
      expect(res1.streamUrl).toBe('https://cdn.signed.example/fresh-1.mp3');
      expect(res1.fallbackUrls).toEqual(['https://backup.example/fresh-1.mp3']);

      // Cached hit: no new HTTP call
      const resCached = await library.resolveStreamUrl(track);
      expect(resCached.streamUrl).toBe('https://cdn.signed.example/fresh-1.mp3');

      // Single expiry refresh with forceRefresh: true
      const p2 = library.resolveStreamUrl(track, { forceRefresh: true });
      const req2 = httpMock.expectOne(
        (r) => r.url.endsWith('/api/audio/stream/trk-audio-1') && !r.params.has('contractVersion'),
      );
      req2.flush({
        trackId: 'trk-audio-1',
        streamUrl: 'https://cdn.signed.example/fresh-2.mp3',
        fallbackUrls: [],
        expiresAt: Date.now() + 3_600_000,
      });

      const res2 = await p2;
      expect(res2.streamUrl).toBe('https://cdn.signed.example/fresh-2.mp3');
    });

    it('resolves via backend when streamUrl is missing or expired', async () => {
      const track: AudioTrack = {
        id: 'trk-exp',
        title: 'Expired Stream',
        seriesId: 'ser-1',
        seriesTitle: 'Foundations',
        durationSeconds: 600,
        audioUrl: 'https://cdn.example.org/file.mp3',
        streamUrl: 'https://cdn.example.org/file.mp3?Expires=1000',
      };

      const p = library.resolveStreamUrl(track);
      const req = httpMock.expectOne(
        (r) => r.url.endsWith('/api/audio/stream/trk-exp') && !r.params.has('contractVersion'),
      );
      req.flush({
        trackId: 'trk-exp',
        streamUrl: 'https://cdn.example.org/renewed.mp3',
        fallbackUrls: ['https://cdn.example.org/fallback.mp3'],
      });

      const res = await p;
      expect(res.streamUrl).toBe('https://cdn.example.org/renewed.mp3');
      expect(res.fallbackUrls).toEqual(['https://cdn.example.org/fallback.mp3']);
    });

    it('returns non-expired direct non-audio.com streamUrl without backend roundtrip', async () => {
      const track: AudioTrack = {
        id: 'trk-direct',
        title: 'Direct CDN',
        seriesId: 'ser-1',
        seriesTitle: 'Foundations',
        durationSeconds: 600,
        audioUrl: 'https://cdn.example.org/direct.mp3',
        streamUrl: 'https://cdn.example.org/direct.mp3',
      };

      const res = await library.resolveStreamUrl(track);
      expect(res.streamUrl).toBe('https://cdn.example.org/direct.mp3');
      expect(res.source).toBe('direct');
    });
  });

  describe('catalog, browse, search & collections', () => {
    it('loads catalog and strips any speaker field from tracks and series', async () => {
      const p = library.fetchCatalog(true);
      const req = httpMock.expectOne(
        (r) => r.url.endsWith('/api/audio/catalog') && !r.params.has('contractVersion'),
      );
      req.flush({
        data: {
          series: [
            {
              id: 's1',
              title: 'Romans Study',
              description: 'Verse by verse',
              speaker: 'Legacy Speaker Name',
              trackCount: 1,
              category: 'Bible Study',
              language: 'en',
              tracks: [
                {
                  id: 't1',
                  title: 'Romans 1',
                  seriesId: 's1',
                  seriesTitle: 'Romans Study',
                  speaker: 'Legacy Speaker Name',
                  durationSeconds: 1200,
                  audioUrl: 'https://cdn.example.org/r1.mp3',
                },
              ],
            },
          ],
          collections: [{ id: 'col-1', title: 'New Believer Essentials' }],
        },
      });

      const catalog = await p;
      expect(catalog.series).toHaveLength(1);
      expect('speaker' in (catalog.series[0] as unknown as Record<string, unknown>)).toBe(false);
      expect('speaker' in (catalog.series[0].tracks[0] as unknown as Record<string, unknown>)).toBe(
        false,
      );
      expect(library.collections()).toHaveLength(1);
    });

    it('supports browse, search, fetchTrack, fetchChannelAudio, fetchCollection, findTrackByYoutubeId', async () => {
      const browseP = library.browse({ language: 'en', sort: 'az', limit: 10 });
      httpMock
        .expectOne(
          (r) =>
            r.url.endsWith('/api/audio/browse') &&
            !r.params.has('contractVersion') &&
            r.params.get('language') === 'en',
        )
        .flush({
          series: [{ id: 's-b', title: 'Alpha', description: '', trackCount: 0, category: '', language: 'en', tracks: [] }],
          nextCursor: 'cur-2',
          total: 1,
        });
      const browseRes = await browseP;
      expect(browseRes.series[0].id).toBe('s-b');
      expect(browseRes.nextCursor).toBe('cur-2');

      const searchP = library.search({ q: 'grace', language: 'en' });
      httpMock
        .expectOne(
          (r) =>
            r.url.endsWith('/api/audio/search') &&
            r.params.get('q') === 'grace' &&
            !r.params.has('contractVersion'),
        )
        .flush({
          series: [],
          tracks: [
            {
              id: 't-grace',
              title: 'Amazing Grace',
              seriesId: 's1',
              seriesTitle: 'S1',
              durationSeconds: 300,
              audioUrl: 'https://cdn.example.org/g.mp3',
            },
          ],
        });
      const searchRes = await searchP;
      expect(searchRes.tracks.map((t) => t.id)).toEqual(['t-grace']);

      const trackP = library.fetchTrack('t-grace');
      httpMock
        .expectOne((r) => r.url.endsWith('/api/audio/tracks/t-grace') && !r.params.has('contractVersion'))
        .flush({ data: { id: 't-grace', title: 'Amazing Grace', seriesId: 's1', seriesTitle: 'S1', durationSeconds: 300, audioUrl: '' } });
      expect((await trackP)?.id).toBe('t-grace');

      const chanP = library.fetchChannelAudio('ch-1');
      httpMock
        .expectOne((r) => r.url.endsWith('/api/audio/channels/ch-1') && !r.params.has('contractVersion'))
        .flush({ data: { series: [], tracks: [{ id: 't-ch', title: 'Chan Track', seriesId: '', seriesTitle: '', durationSeconds: 100, audioUrl: '' }] } });
      expect((await chanP).tracks.map((t) => t.id)).toEqual(['t-ch']);

      const colP = library.fetchCollection('col-1');
      httpMock
        .expectOne((r) => r.url.endsWith('/api/audio/collections/col-1') && !r.params.has('contractVersion'))
        .flush({ data: { id: 'col-1', title: 'Editorial Pick' } });
      expect((await colP)?.title).toBe('Editorial Pick');

      const ytP = library.findTrackByYoutubeId('yt-123');
      httpMock
        .expectOne((r) => r.url.endsWith('/api/audio/track-by-youtube/yt-123') && !r.params.has('contractVersion'))
        .flush({ data: { id: 't-yt', title: 'Linked Audio', seriesId: '', seriesTitle: '', durationSeconds: 500, audioUrl: '', youtubeId: 'yt-123' } });
      expect((await ytP)?.youtubeId).toBe('yt-123');
    });
  });

  describe('UnifiedPlaylistService', () => {
    it('handles CRUD + reorder for mixed audio and video items', async () => {
      const createP = playlists.createPlaylist({ id: 'pl-u1', title: 'Study Mix' });
      const createReq = httpMock.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists'),
      );
      expect(createReq.request.body).toMatchObject({ id: 'pl-u1', title: 'Study Mix' });
      createReq.flush({ id: 'pl-u1', title: 'Study Mix', items: [], updatedAt: 1000 });
      await createP;

      const addAudioP = playlists.addItem('pl-u1', {
        mediaType: 'audio',
        itemId: 'trk-1',
        title: 'Audio 1',
      });
      const addAudioReq = httpMock.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists/pl-u1/items'),
      );
      expect(addAudioReq.request.body).toMatchObject({
        mediaType: 'audio',
        itemId: 'trk-1',
        trackId: 'trk-1',
      });
      addAudioReq.flush({ ok: true });
      await addAudioP;

      const addVideoP = playlists.addItem('pl-u1', {
        mediaType: 'video',
        itemId: 'vid-1',
        title: 'Video 1',
      });
      const addVideoReq = httpMock.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith('/api/user/playlists/pl-u1/items'),
      );
      expect(addVideoReq.request.body).toMatchObject({
        mediaType: 'video',
        itemId: 'vid-1',
        videoId: 'vid-1',
      });
      addVideoReq.flush({ ok: true });
      await addVideoP;

      const reorderP = playlists.reorderItems('pl-u1', [
        { itemId: 'vid-1', mediaType: 'video' },
        { itemId: 'trk-1', mediaType: 'audio' },
      ]);
      const reorderReq = httpMock.expectOne(
        (r) => r.method === 'PUT' && r.url.endsWith('/api/user/playlists/pl-u1/items/reorder'),
      );
      expect(reorderReq.request.body.items).toEqual([
        { itemId: 'vid-1', mediaType: 'video' },
        { itemId: 'trk-1', mediaType: 'audio' },
      ]);
      reorderReq.flush({ ok: true });
      await reorderP;

      expect(playlists.playlists()[0].items.map((i) => `${i.mediaType}:${i.itemId}`)).toEqual([
        'video:vid-1',
        'audio:trk-1',
      ]);

      const delP = playlists.deletePlaylist('pl-u1');
      httpMock
        .expectOne((r) => r.method === 'DELETE' && r.url.includes('/api/user/playlists/pl-u1?'))
        .flush({ ok: true });
      await delP;
      expect(playlists.playlists()).toHaveLength(0);
    });
  });
});
