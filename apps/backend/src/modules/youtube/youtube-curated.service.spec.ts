import { BadRequestException } from '@nestjs/common';
import axios from 'axios';
import { YoutubeService, parseYoutubeVideoInput } from './youtube.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('YoutubeService — curation URL parsing, resolving, and search', () => {
  function makeService(apiKey = 'test-yt-key') {
    const configService: any = {
      get: jest.fn((k: string) => (k === 'youtubeApiKey' ? apiKey : '')),
    };
    return new YoutubeService(configService);
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('parseYoutubeVideoInput', () => {
    it('extracts video ID from raw IDs, watch, youtu.be, shorts, live, and embed URLs', () => {
      expect(parseYoutubeVideoInput('dQw4w9WgXcQ')).toEqual({
        videoId: 'dQw4w9WgXcQ',
        isPlaylistOnly: false,
      });
      expect(parseYoutubeVideoInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12')).toEqual({
        videoId: 'dQw4w9WgXcQ',
        isPlaylistOnly: false,
      });
      expect(parseYoutubeVideoInput('https://youtu.be/dQw4w9WgXcQ')).toEqual({
        videoId: 'dQw4w9WgXcQ',
        isPlaylistOnly: false,
      });
      expect(parseYoutubeVideoInput('youtube.com/shorts/dQw4w9WgXcQ')).toEqual({
        videoId: 'dQw4w9WgXcQ',
        isPlaylistOnly: false,
      });
      expect(parseYoutubeVideoInput('https://www.youtube.com/embed/dQw4w9WgXcQ')).toEqual({
        videoId: 'dQw4w9WgXcQ',
        isPlaylistOnly: false,
      });
    });

    it('flags playlist-only URLs and rejects non-YouTube URLs', () => {
      expect(
        parseYoutubeVideoInput('https://www.youtube.com/playlist?list=PL123456'),
      ).toEqual({
        videoId: null,
        isPlaylistOnly: true,
      });
      expect(parseYoutubeVideoInput('https://vimeo.com/12345')).toEqual({
        videoId: null,
        isPlaylistOnly: false,
      });
    });
  });

  describe('resolveVideoForCuration', () => {
    it('rejects playlist-only links and invalid inputs', async () => {
      const svc = makeService();
      await expect(
        svc.resolveVideoForCuration('https://www.youtube.com/playlist?list=PL123'),
      ).rejects.toThrow(BadRequestException);
      await expect(svc.resolveVideoForCuration('not a url')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects private, unavailable, and live/upcoming videos', async () => {
      const svc = makeService();
      const spy = jest.spyOn(svc, 'verifyVideosVisibility');

      spy.mockResolvedValueOnce(
        new Map([['dQw4w9WgXcQ', { videoId: 'dQw4w9WgXcQ', status: 'private' }]]),
      );
      await expect(svc.resolveVideoForCuration('dQw4w9WgXcQ')).rejects.toThrow(
        BadRequestException,
      );

      spy.mockResolvedValueOnce(
        new Map([['dQw4w9WgXcQ', { videoId: 'dQw4w9WgXcQ', status: 'unavailable' }]]),
      );
      await expect(svc.resolveVideoForCuration('dQw4w9WgXcQ')).rejects.toThrow(
        BadRequestException,
      );

      spy.mockResolvedValueOnce(
        new Map([
          [
            'dQw4w9WgXcQ',
            {
              videoId: 'dQw4w9WgXcQ',
              status: 'eligible',
              item: { snippet: { liveBroadcastContent: 'live' } },
            },
          ],
        ]),
      );
      await expect(svc.resolveVideoForCuration('dQw4w9WgXcQ')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('resolves eligible YouTube video details and channel thumbnail', async () => {
      const svc = makeService();
      jest.spyOn(svc, 'verifyVideosVisibility').mockResolvedValueOnce(
        new Map([
          [
            'dQw4w9WgXcQ',
            {
              videoId: 'dQw4w9WgXcQ',
              status: 'eligible',
              item: {
                snippet: {
                  title: 'Test Sermon',
                  description: 'Desc',
                  channelId: 'UCtest1',
                  channelTitle: 'Church Channel',
                  publishedAt: '2026-01-01T00:00:00Z',
                  liveBroadcastContent: 'none',
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                  tags: ['sermon'],
                },
                contentDetails: { duration: 'PT5M30S' },
                statistics: { viewCount: '420' },
                status: { embeddable: true },
              },
            },
          ],
        ]),
      );
      jest
        .spyOn(svc, 'fetchChannelThumbnails')
        .mockResolvedValueOnce(new Map([['UCtest1', 'https://yt3.ggpht.com/ch1.jpg']]));

      const resolved = await svc.resolveVideoForCuration('https://youtu.be/dQw4w9WgXcQ');
      expect(resolved).toMatchObject({
        id: 'dQw4w9WgXcQ',
        title: 'Test Sermon',
        channelName: 'Church Channel',
        channelThumbnail: 'https://yt3.ggpht.com/ch1.jpg',
        duration: '5:30',
        durationSeconds: 330,
        viewCount: 420,
        embeddable: true,
      });
    });

    it('uses liveStreamingDetails.actualStartTime as publishedAt for completed premieres and livestreams', async () => {
      const svc = makeService();
      jest.spyOn(svc, 'verifyVideosVisibility').mockResolvedValueOnce(
        new Map([
          [
            'dQw4w9WgXcQ',
            {
              videoId: 'dQw4w9WgXcQ',
              status: 'eligible',
              item: {
                snippet: {
                  title: 'Sunday Premiere',
                  description: 'Desc',
                  channelId: 'UCtest1',
                  channelTitle: 'Church Channel',
                  publishedAt: '2026-12-23T09:00:00Z',
                  liveBroadcastContent: 'none',
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } },
                },
                liveStreamingDetails: {
                  actualStartTime: '2026-12-25T10:00:00Z',
                },
                contentDetails: { duration: 'PT45M' },
                statistics: { viewCount: '100' },
                status: { embeddable: true },
              },
            },
          ],
        ]),
      );
      jest
        .spyOn(svc, 'fetchChannelThumbnails')
        .mockResolvedValueOnce(new Map([['UCtest1', 'https://yt3.ggpht.com/ch1.jpg']]));

      const resolved = await svc.resolveVideoForCuration('https://youtu.be/dQw4w9WgXcQ');
      expect(resolved.publishedAt).toEqual(new Date('2026-12-25T10:00:00Z'));
    });

    it('falls back to oEmbed + watch-page duration when API key is missing/throttled', async () => {
      const svc = makeService();
      jest.spyOn(svc, 'verifyVideosVisibility').mockResolvedValueOnce(new Map());
      (axios.get as jest.Mock).mockImplementation((url: string) => {
        if (url.includes('/oembed')) {
          return Promise.resolve({
            data: {
              title: 'Short Devotional',
              author_name: 'Spurgeon Clips',
              thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
            },
          });
        }
        return Promise.resolve({
          data: '<script>var x = {"lengthSeconds":"58"};</script>',
        });
      });

      const resolved = await svc.resolveVideoForCuration('dQw4w9WgXcQ');
      expect(resolved).toMatchObject({
        id: 'dQw4w9WgXcQ',
        title: 'Short Devotional',
        channelName: 'Spurgeon Clips',
        duration: '0:58',
        durationSeconds: 58,
      });

      // Also covers itemprop="duration", H:MM:SS formatting, and watch-page error fallback
      jest.spyOn(svc, 'verifyVideosVisibility').mockResolvedValueOnce(new Map());
      (axios.get as jest.Mock).mockImplementation((url: string) => {
        if (url.includes('/oembed')) {
          return Promise.resolve({
            data: {
              title: 'Long Sermon',
              author_name: 'Church',
              thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
            },
          });
        }
        return Promise.resolve({
          data: '<meta itemprop="duration" content="PT1H2M5S">',
        });
      });
      const longResolved = await svc.resolveVideoForCuration('dQw4w9WgXcQ');
      expect(longResolved).toMatchObject({
        duration: '1:02:05',
        durationSeconds: 3725,
      });

      jest.spyOn(svc, 'verifyVideosVisibility').mockResolvedValueOnce(new Map());
      (axios.get as jest.Mock).mockImplementation((url: string) => {
        if (url.includes('/oembed')) {
          return Promise.resolve({ data: { title: 'Fallback' } });
        }
        return Promise.reject(new Error('watch page blocked'));
      });
      const fallbackZero = await svc.resolveVideoForCuration('dQw4w9WgXcQ');
      expect(fallbackZero).toMatchObject({
        duration: '0:00',
        durationSeconds: 0,
      });
    });
  });

  describe('searchVideos', () => {
    it('resolves direct YouTube URLs via resolveVideoForCuration', async () => {
      const svc = makeService();
      jest.spyOn(svc, 'resolveVideoForCuration').mockResolvedValueOnce({
        id: 'dQw4w9WgXcQ',
        title: 'Short Clip #shorts',
        description: '',
        thumbnail: 'https://img/thumb.jpg',
        channelId: 'UC1',
        channelName: 'Ch 1',
        channelThumbnail: null,
        publishedAt: new Date('2026-01-01T00:00:00Z'),
        duration: '0:45',
        durationSeconds: 45,
        viewCount: 100,
        tags: [],
        embeddable: true,
      });

      const results = await svc.searchVideos('https://youtu.be/dQw4w9WgXcQ');
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        id: 'dQw4w9WgXcQ',
        videoType: 'SHORT',
        embeddable: true,
      });
    });

    it('returns empty array for non-URL keyword queries without HTML scraping', async () => {
      const svc = makeService();
      mockedAxios.get.mockClear();
      expect(await svc.searchVideos('grace alone')).toEqual([]);
      expect(await svc.searchVideos('broken query')).toEqual([]);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });
  });

  describe('fetchChannelThumbnails', () => {
    it('fetches thumbnails in batches and tolerates API errors', async () => {
      const svc = makeService();
      mockedAxios.get.mockResolvedValueOnce({
        data: {
          items: [
            { id: 'UC1', snippet: { thumbnails: { medium: { url: 'https://yt/uc1.jpg' } } } },
          ],
        },
      } as any);

      const map = await svc.fetchChannelThumbnails(['UC1', 'UC1', '']);
      expect(map.get('UC1')).toBe('https://yt/uc1.jpg');

      mockedAxios.get.mockRejectedValueOnce(new Error('rate limited'));
      const errMap = await svc.fetchChannelThumbnails(['UC2']);
      expect(errMap.size).toBe(0);
    });
  });
});
