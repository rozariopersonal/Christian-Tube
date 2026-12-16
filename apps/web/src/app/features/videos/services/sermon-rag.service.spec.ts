import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ApiService } from '../../../core/api/api.service';
import { SermonMoment, SermonRagService } from './sermon-rag.service';

describe('SermonRagService', () => {
  let service: SermonRagService;
  let apiMock: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    apiMock = {
      get: vi.fn(),
      post: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: apiMock }],
    });
    service = TestBed.inject(SermonRagService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('checks ranked unique IDs in one batch and keeps strictly confirmed sources', async () => {
    const base = {
      id: 'chunk', title: 'Sermon', speaker: 'Speaker', text: 'Grace',
      startSeconds: 15, endSeconds: 45, tier: 'related',
    } satisfies Omit<SermonMoment, 'videoId' | 'score'>;
    const no = { ...base, videoId: 'aaaaaaaaaaa', score: 0.90 };
    const unknown = { ...base, videoId: 'bbbbbbbbbbb', score: 0.80 };
    const yes = { ...base, videoId: 'ccccccccccc', score: 0.71 };
    const sameVideo = { ...yes, id: 'second', score: 0.61, startSeconds: 50 };
    const next = { ...base, videoId: 'ddddddddddd', score: 0.60 };
    const weak = { ...base, videoId: 'eeeeeeeeeee', score: 0.05 };
    apiMock.post.mockReturnValue(of({
      captionsById: { [no.videoId]: false, [unknown.videoId]: null, [yes.videoId]: true, [next.videoId]: true },
    }));
    expect(await service.captionedMoments([weak, next, unknown, yes, no, sameVideo]))
      .toEqual([yes, sameVideo, next]);
    expect(apiMock.post).toHaveBeenCalledExactlyOnceWith('/api/videos/caption-status', {
      videoIds: [no.videoId, unknown.videoId, yes.videoId, next.videoId],
    });
    expect(await service.captionedMoments([])).toEqual([]);
    expect(apiMock.post).toHaveBeenCalledTimes(1);
    apiMock.post.mockReturnValue(of({ captionsById: [] }));
    await expect(service.captionedMoments([yes])).rejects.toThrow('Invalid caption status');
  });

  it('returns empty array for blank query', async () => {
    const results = await service.searchMoments('   ');
    expect(results).toEqual([]);
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('searches via /api/sermon-rag/search and maps metadata fields and tiers', async () => {
    apiMock.post.mockReturnValue(
      of({
        results: [
          {
            id: 'c1',
            score: 0.82,
            data: 'raw fallback text',
            metadata: {
              video_id: 'vid1',
              video_title: 'Faith Over Fear',
              channel_name: 'CFC',
              display_text: 'God has not given us a spirit of fear.',
              start_seconds: 95,
              end_seconds: 150,
            },
          },
          {
            id: 'c2',
            score: 0.71,
            data: 'Walk by faith.',
            metadata: {
              videoId: 'vid2',
              title: 'New Covenant',
              speakerName: 'Zac Poonen',
              startSeconds: 30,
              endSeconds: 60,
            },
          },
        ],
      }),
    );

    const results = await service.searchMoments('overcoming fear', 30);
    expect(apiMock.post).toHaveBeenCalledWith('/api/sermon-rag/search', {
      query: 'overcoming fear',
      topK: 20,
    });
    expect(results.length).toBe(2);
    expect(results[0]).toEqual({
      id: 'c1',
      videoId: 'vid1',
      title: 'Faith Over Fear',
      speaker: 'CFC',
      startSeconds: 95,
      endSeconds: 150,
      score: 0.82,
      text: 'God has not given us a spirit of fear.',
      tier: 'best',
    });
    expect(results[1].tier).toBe('strong');
  });

  it('falls back to /api/sermon-rag/config + direct Upstash query when proxy fails', async () => {
    apiMock.post.mockReturnValue(throwError(() => new Error('503')));
    apiMock.get.mockReturnValue(
      of({
        upstashVector: {
          restUrl: 'https://vec.example.com/',
          readOnlyToken: 'ro-token',
          namespace: 'video-chunks',
        },
      }),
    );

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          result: [
            {
              id: 'd1',
              score: 0.65,
              data: 'Direct hit text',
              metadata: { videoId: 'vid3', title: 'Grace', startSeconds: 10 },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const results = await service.searchMoments('grace', 10);
    expect(apiMock.get).toHaveBeenCalledWith('/api/sermon-rag/config');
    expect(fetchSpy).toHaveBeenCalled();
    expect(results.length).toBe(1);
    expect(results[0].videoId).toBe('vid3');
    expect(results[0].tier).toBe('related');
  });
});
