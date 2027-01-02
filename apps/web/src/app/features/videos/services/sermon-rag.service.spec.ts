import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ApiService } from '../../../core/api/api.service';
import { QueryExpanderService } from './query-expander.service';
import { rankMomentPromptSources, SermonMoment, SermonRagService } from './sermon-rag.service';

describe('SermonRagService', () => {
  let service: SermonRagService;
  let apiMock: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
  };
  let queryExpanderMock: { expand: ReturnType<typeof vi.fn> };
  let analyticsMock: { trackFeatureAction: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    apiMock = {
      get: vi.fn(),
      post: vi.fn(),
    };
    queryExpanderMock = {
      expand: vi.fn().mockImplementation(async (q: string) => q),
    };
    analyticsMock = {
      trackFeatureAction: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: apiMock },
        { provide: QueryExpanderService, useValue: queryExpanderMock },
        { provide: WebAnalyticsService, useValue: analyticsMock },
      ],
    });
    service = TestBed.inject(SermonRagService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('ranks timestamped links without caption metadata or a network request', () => {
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
    const invalid = { ...base, videoId: 'invalid', score: 1 };
    expect(rankMomentPromptSources([weak, next, unknown, yes, no, sameVideo, invalid]))
      .toEqual([no, unknown, yes, sameVideo, next]);
    expect(rankMomentPromptSources([])).toEqual([]);
    expect(apiMock.post).not.toHaveBeenCalled();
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

    const results = await service.searchMoments('overcoming fear', 60);
    expect(apiMock.post).toHaveBeenCalledWith('/api/sermon-rag/search', {
      query: 'overcoming fear',
      topK: 50,
    });
    expect(results.length).toBe(2);
    expect(results[0]).toMatchObject({
      id: 'c1',
      videoId: 'vid1',
      title: 'Faith Over Fear',
      speaker: 'CFC',
      startSeconds: 95,
      endSeconds: 150,
      score: 0.82,
      text: 'God has not given us a spirit of fear.',
      tier: 'best',
      relevance: 1,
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
    expect(results[0].tier).toBe('best');
    expect(results[0].relevance).toBe(1);
  });

  it('merges raw and expanded query hits keeping higher score per chunkId', async () => {
    apiMock.get.mockReturnValue(
      of({
        proxySearch: true,
        geminiApiKey: 'gem-key',
        model: 'gemini-2.5-flash-lite',
        upstashVector: { restUrl: '', readOnlyToken: '', namespace: 'video-chunks' },
      }),
    );
    await service.loadConfiguration(true);

    queryExpanderMock.expand.mockResolvedValue('beatitudes meek peacemakers');
    apiMock.post
      .mockReturnValueOnce(
        of({
          results: [
            {
              id: 'shared-chunk',
              score: 0.4,
              metadata: { videoId: 'vid1', title: 'Sermon A', startSeconds: 10, endSeconds: 40 },
            },
            {
              id: 'raw-only',
              score: 0.6,
              metadata: { videoId: 'vid2', title: 'Sermon B', startSeconds: 20, endSeconds: 50 },
            },
          ],
        }),
      )
      .mockReturnValueOnce(
        of({
          results: [
            {
              id: 'shared-chunk',
              score: 0.85,
              metadata: { videoId: 'vid1', title: 'Sermon A', startSeconds: 10, endSeconds: 40 },
            },
            {
              id: 'expanded-only',
              score: 0.72,
              metadata: { videoId: 'vid3', title: 'Beatitudes', startSeconds: 30, endSeconds: 60 },
            },
          ],
        }),
      );

    const res = await service.searchMomentsWithExpansion('sermon on the mount', 50);
    expect(queryExpanderMock.expand).toHaveBeenCalledWith('sermon on the mount', {
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash-lite',
    });
    expect(
      apiMock.post.mock.calls.filter((args) => args[0] === '/api/sermon-rag/search'),
    ).toHaveLength(2);
    expect(apiMock.post).toHaveBeenCalledTimes(3);
    expect(res.reranked).toBe(false);
    expect(res.expandedQuery).toBe('beatitudes meek peacemakers');
    expect(res.moments.map((m) => [m.id, m.score])).toEqual([
      ['shared-chunk', 0.85],
      ['expanded-only', 0.72],
      ['raw-only', 0.6],
    ]);
  });

  it('tracks 30s reformulation window and emits vector_result_clicked on recordResultClick', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-22T10:00:00.000Z'));
      apiMock.post.mockReturnValue(
        of({
          results: [
            {
              id: 'c1',
              score: 0.9,
              metadata: { videoId: 'vid1', title: 'Hope', startSeconds: 5, endSeconds: 30 },
            },
          ],
        }),
      );

      const first = await service.searchMomentsWithExpansion('hope');
      expect(first.isReformulation).toBe(false);
      expect(service.isLastSearchReformulation).toBe(false);

      // Search again within 30s without clicking -> reformulation = true
      vi.setSystemTime(new Date('2026-12-22T10:00:15.000Z'));
      const second = await service.searchMomentsWithExpansion('living hope');
      expect(second.isReformulation).toBe(true);
      expect(service.isLastSearchReformulation).toBe(true);

      // Clicking a result emits telemetry and clears reformulation
      vi.setSystemTime(new Date('2026-12-22T10:00:18.500Z'));
      service.recordResultClick({ rank: 1, score: 0.9, videoId: 'vid1' });
      expect(analyticsMock.trackFeatureAction).toHaveBeenCalledWith(
        'sermon_rag',
        'vector_result_clicked',
        {
          source: 'sermon_moments',
          rank: 1,
          score: 0.9,
          videoId: 'vid1',
          latencySinceSearchMs: 3500,
        },
      );

      vi.setSystemTime(new Date('2026-12-22T10:00:25.000Z'));
      const third = await service.searchMomentsWithExpansion('grace');
      expect(third.isReformulation).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('optional backend reranking', () => {
    const hits = [
      { id: 'c1', score: 0.032, metadata: { videoId: 'vid1', title: 'A', startSeconds: 10, endSeconds: 40 } },
      { id: 'c2', score: 0.028, metadata: { videoId: 'vid2', title: 'B', startSeconds: 20, endSeconds: 50 } },
      { id: 'c3', score: 0.024, metadata: { videoId: 'vid3', title: 'C', startSeconds: 30, endSeconds: 60 } },
      { id: 'c4', score: 0.020, metadata: { videoId: 'vid4', title: 'D', startSeconds: 40, endSeconds: 70 } },
    ];

    it('reorders results when /api/sermon-rag/rerank succeeds', async () => {
      apiMock.post.mockImplementation((url: string) =>
        url.endsWith('/rerank')
          ? of({ order: ['c3', 'c1', 'c4', 'c2'], reranked: true, status: 'ok' })
          : of({ results: hits }),
      );

      const res = await service.searchMomentsWithExpansion('how to forgive');
      expect(res.reranked).toBe(true);
      expect(res.moments.map((m) => m.id)).toEqual(['c3', 'c1', 'c4', 'c2']);
      expect(res.moments.map((m) => m.tier)).toEqual(['best', 'strong', 'strong', 'related']);
      expect(apiMock.post).toHaveBeenCalledWith('/api/sermon-rag/rerank', {
        query: 'how to forgive',
        ids: ['c1', 'c2', 'c3', 'c4'],
      });
    });

    it('keeps vector score order when rerank returns reranked=false, malformed data, or errors', async () => {
      for (const rerankReply of [
        () => of({ order: ['c3', 'c1', 'c2', 'c4'], reranked: false, status: 'rate_limited' }),
        () => of({ order: 'invalid', reranked: true, status: 'ok' }),
        () => throwError(() => new Error('503')),
      ]) {
        apiMock.post.mockImplementation((url: string) =>
          url.endsWith('/rerank') ? rerankReply() : of({ results: hits }),
        );
        const res = await service.searchMomentsWithExpansion('how to forgive');
        expect(res.reranked).toBe(false);
        expect(res.moments.map((m) => m.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
      }
    });

    it('keeps vector score order when rerank times out', async () => {
      vi.useFakeTimers();
      try {
        apiMock.post.mockImplementation((url: string) =>
          url.endsWith('/rerank') ? NEVER : of({ results: hits }),
        );
        const promise = service.searchMomentsWithExpansion('how to forgive');
        await vi.advanceTimersByTimeAsync(4100);
        const res = await promise;
        expect(res.reranked).toBe(false);
        expect(res.moments.map((m) => m.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not call rerank when fewer than 3 hits are returned', async () => {
      apiMock.post.mockReturnValue(of({ results: hits.slice(0, 2) }));
      const res = await service.searchMomentsWithExpansion('hope');
      expect(res.reranked).toBe(false);
      expect(apiMock.post).toHaveBeenCalledTimes(1);
    });
  });
});
