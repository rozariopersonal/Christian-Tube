import { AdminPipelineDashboardService, mergeChannelCounts, youtubeProcessorEligibility } from './admin-pipeline-dashboard.service';

describe('pipeline dashboard reporting helpers', () => {
  it('combines duplicate local rows by channel ID and adds Neon snapshot metrics', () => {
    const result = mergeChannelCounts([
      { channelId: 'channel-1', name: 'CFC Songs &amp; Hymns', localVideos: 810, audioUploaded: 795 },
      { channelId: 'channel-1', name: 'CFC Songs & Hymns', localVideos: 55, audioUploaded: 37 },
    ], [
      { channelId: 'channel-1', name: 'CFC Songs &amp; Hymns', neonVideos: 865, neonAudioUploaded: 830 },
    ]);

    expect(result).toEqual([expect.objectContaining({
      channelId: 'channel-1',
      name: 'CFC Songs & Hymns',
      localVideos: 865,
      audioUploaded: 832,
      neonVideos: 865,
      neonAudioUploaded: 830,
    })]);
  });

  it('keeps distinct channel IDs separate even when their display names match', () => {
    const result = mergeChannelCounts([
      { channelId: 'channel-1', name: 'Shared Name', localVideos: 4 },
      { channelId: 'channel-2', name: 'Shared Name', localVideos: 3 },
    ], []);

    expect(result).toHaveLength(2);
    expect(result.map((row) => row.channelId)).toEqual(['channel-1', 'channel-2']);
  });

  it('normalizes HTML-escaped names when a channel ID is missing', () => {
    const result = mergeChannelCounts(
      [{ name: 'Potter&#39;s Hand', localVideos: 44 }],
      [{ name: "Potter's Hand", neonVideos: 44 }],
    );

    expect(result).toEqual([expect.objectContaining({
      name: "Potter's Hand",
      localVideos: 44,
      neonVideos: 44,
    })]);
  });

  it('builds the YouTube backlog predicate with retry, channel and duration gates', () => {
    const sql = youtubeProcessorEligibility('$3');

    expect(sql).toContain("COALESCE(s.ingest->>'status','pending') IN ('pending','failed')");
    expect(sql).toContain("NULLIF(s.ingest->>'retryCount','')::int,0) < $3");
    expect(sql).toContain("c.id <> 'UC_ChristianTubeOfficial'");
    expect(sql).toContain("v.duration NOT LIKE '0:0%'");
  });

  it('builds an overview from local, Neon and chunker data without inventing Upstash values', async () => {
    const originalLocalUrl = process.env.LOCAL_DATABASE_URL;
    const originalUpstashEmail = process.env.UPSTASH_EMAIL;
    const originalUpstashApiKey = process.env.UPSTASH_API_KEY;
    delete process.env.LOCAL_DATABASE_URL;
    delete process.env.UPSTASH_EMAIL;
    delete process.env.UPSTASH_API_KEY;

    const localDb = {
      $queryRawUnsafe: jest.fn(async (sql: string) => {
        if (sql.includes('pg_database_size')) return [{ videos: 10, audioUploaded: 4, streamResolved: 2, streamAwaiting: 2, youtubeProcessing: 1, youtubeFailed: 0, youtubeDead: 0, youtubeIgnored: 0, youtubeCompleted: 5, databaseBytes: 1024 }];
        if (sql.includes('local_dirty_videos')) return [{ count: 2 }];
        if (sql.includes('failedExhausted')) return [{ queue: 3, failedExhausted: 1 }];
        if (sql.includes('transcriberEligible')) return [{ transcriberEligible: 1, transcriberProcessing: 0, transcriberCompleted: 2, transcriberFailed: 0, transcriberWaitingForAudio: 1, transcriberScopeVideos: 3, transcriberLanguageReview: 0, transcriberSkipped: 0 }];
        if (sql.includes('transcriberSavedLocally')) return [{ transcriberSavedLocally: 2, transcriberSavedNotCompleted: 0, transcriberSyncPending: 2, transcriberSyncSynced: 0, transcriberSyncErrors: 0 }];
        if (sql.includes('chunkerQueue')) return [{ chunkerQueue: 1, chunkerProcessing: 0, chunkerCompleted: 1, chunkerFailed: 0, chunkRowsPending: 1, chunkRowsCompleted: 4, chunkRowsFailed: 0, chunkerDailyOperations: 5 }];
        if (sql.includes('localVideos')) return [{ channelId: 'channel-1', name: 'CFC Songs &amp; Hymns', localVideos: 10, audioUploaded: 4, streamResolved: 2, streamAwaiting: 2, transcribedLocal: 2, chunkedVideos: 1, chunksIndexed: 4, chunksPending: 1, chunksFailed: 0 }];
        throw new Error('Unexpected local dashboard query');
      }),
      $disconnect: jest.fn(),
    };
    const neon = {
      $queryRawUnsafe: jest.fn(async (sql: string) => {
        if (sql.includes('"transcriptionCompleted"')) return [{ videos: 9, transcriptionCompleted: 1, transcriptionPending: 6, transcriptionFailed: 1, transcriptionProcessing: 0, transcriptionLanguageReview: 1, transcriptionSkipped: 0, databaseBytes: 2048 }];
        if (sql.includes('COUNT(DISTINCT t."youtubeVideoId")')) return [{ streamResolved: 2, streamAwaiting: 1 }];
        if (sql.includes('neonVideos')) return [{ channelId: 'channel-1', name: 'CFC Songs & Hymns', neonVideos: 9, neonAudioUploaded: 3, neonStreamResolved: 2, neonStreamAwaiting: 1, neonTranscribed: 1 }];
        throw new Error('Unexpected Neon dashboard query');
      }),
    };
    const service = new AdminPipelineDashboardService(neon as any, { get: () => undefined } as any);
    (service as any).localDb = localDb;

    try {
      const overview = await service.getOverview();
      expect(overview.sources).toEqual({
        local: { status: 'connected', error: null },
        neon: { status: 'connected', error: null },
        upstash: { status: 'unavailable', error: 'Upstash account read-only credentials are not configured.' },
      });
      expect(overview.totals).toMatchObject({ videos: 10, neonVideos: 9, chunkRowsCompleted: 4, chunkRowsPending: 1, vectorCount: null });
      expect(overview.channelCounts).toEqual([expect.objectContaining({
        channelId: 'channel-1', name: 'CFC Songs & Hymns', localVideos: 10, neonVideos: 9,
      })]);
      expect(overview.costs).toBeNull();
    } finally {
      await service.onModuleDestroy();
      if (originalLocalUrl === undefined) delete process.env.LOCAL_DATABASE_URL;
      else process.env.LOCAL_DATABASE_URL = originalLocalUrl;
      if (originalUpstashEmail === undefined) delete process.env.UPSTASH_EMAIL;
      else process.env.UPSTASH_EMAIL = originalUpstashEmail;
      if (originalUpstashApiKey === undefined) delete process.env.UPSTASH_API_KEY;
      else process.env.UPSTASH_API_KEY = originalUpstashApiKey;
    }
  });

  it('returns counts for each local worker queue and the transcriber review list', async () => {
    const originalLocalUrl = process.env.LOCAL_DATABASE_URL;
    delete process.env.LOCAL_DATABASE_URL;
    const localDb = {
      $queryRawUnsafe: jest.fn(async (sql: string) => /SELECT COUNT\(\*\) AS count\s+FROM/.test(sql)
        ? [{ count: 7 }]
        : [{ id: 'video-1', title: 'Test video' }]),
      $disconnect: jest.fn(),
    };
    const service = new AdminPipelineDashboardService({} as any, { get: () => undefined } as any);
    (service as any).localDb = localDb;
    try {
      for (const worker of ['youtube-processor', 'transcriber', 'transcript-chunker'] as const) {
        const queue = await service.getQueue(worker, 5, 0);
        expect(queue).toMatchObject({ worker, available: true, total: 7, items: [{ id: 'video-1' }] });
      }
      const review = await service.getTranscriberReviewQueue(5, 0);
      expect(review).toMatchObject({ available: true, total: 7, items: [{ id: 'video-1' }] });
    } finally {
      await service.onModuleDestroy();
      if (originalLocalUrl === undefined) delete process.env.LOCAL_DATABASE_URL;
      else process.env.LOCAL_DATABASE_URL = originalLocalUrl;
    }
  });

  it('reports queue and review queries unavailable when the local database rejects them', async () => {
    const originalLocalUrl = process.env.LOCAL_DATABASE_URL;
    delete process.env.LOCAL_DATABASE_URL;
    const localDb = {
      $queryRawUnsafe: jest.fn().mockRejectedValue(new Error('database unavailable')),
      $disconnect: jest.fn(),
    };
    const service = new AdminPipelineDashboardService({} as any, { get: () => undefined } as any);
    (service as any).localDb = localDb;
    try {
      expect(await service.getQueue('transcriber', 10, 0)).toMatchObject({
        available: false, total: null, error: 'Queue query unavailable.',
      });
      expect(await service.getTranscriberReviewQueue(10, 0)).toMatchObject({
        available: false, total: null, error: 'Language-review list unavailable.',
      });
    } finally {
      await service.onModuleDestroy();
      if (originalLocalUrl === undefined) delete process.env.LOCAL_DATABASE_URL;
      else process.env.LOCAL_DATABASE_URL = originalLocalUrl;
    }
  });
});
