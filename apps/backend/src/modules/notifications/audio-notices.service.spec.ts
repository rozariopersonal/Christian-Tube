import { AudioNoticesService, newAudioPublications, parseAudioPublications } from './audio-notices.service';

const revision = 'b'.repeat(40);
const priorRevision = 'a'.repeat(40);
const now = Date.parse('2026-12-18T01:00:00.000Z');
const record = {
  sourceId: 'cfc-123', trackId: 'track', seriesId: 'series', language: 'ta',
  publishedAt: '2026-12-18T00:00:00.000Z',
};

it('suppresses baselines, retired/repeated identities, old, future and bulk records', () => {
  expect(newAudioPublications([record], null, now)).toEqual([]);
  expect(newAudioPublications([record], new Set(['source:cfc-123']), now)).toEqual([]);
  expect(newAudioPublications([record], new Set(['target:series:track']), now)).toEqual([]);
  expect(newAudioPublications([{ ...record, publishedAt: '2026-12-10T00:00:00.000Z' }], new Set(), now)).toEqual([]);
  expect(newAudioPublications([{ ...record, publishedAt: '2026-12-20T00:00:00.000Z' }], new Set(), now)).toEqual([]);
  expect(newAudioPublications(Array.from({ length: 11 }, (_, i) => ({
    ...record, sourceId: String(i), trackId: String(i),
  })), new Set(), now)).toEqual([]);
  expect(newAudioPublications([record], new Set(), now)).toEqual([record]);
  expect(() => parseAudioPublications([record, { ...record, sourceId: 'same-target' }])).toThrow();
  expect(() => parseAudioPublications([{ ...record, seriesId: '../other' }])).toThrow();
});

describe('published audio ingestion', () => {
  const originalEnv = process.env;
  const secret = 'x'.repeat(40);
  let tx: any;
  let prisma: any;
  let service: AudioNoticesService;
  let request: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    process.env = { ...originalEnv, AUDIO_NOTICES_ENABLED: 'true', INSTANCE_ID: 'christian_tube',
      CACHE_PREFIX: 'ct:christian_tube_alpha', AUDIO_NOTICE_RELAY_SECRET: secret };
    tx = {
      articleNoticeReceipt: { create: jest.fn() },
      articleNoticeCheckpoint: { create: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      contentNotice: { createMany: jest.fn() },
    };
    prisma = {
      articleNoticeReceipt: { findUnique: jest.fn().mockResolvedValue(null) },
      articleNoticeCheckpoint: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: async (fn: (client: unknown) => Promise<void>) => fn(tx),
    };
    service = new AudioNoticesService(prisma);
    request = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { type: 'commit', sha: revision } });
      if (url.includes('/compare/')) return Response.json({ status: 'ahead' });
      if (url.endsWith('/catalog.json')) return Response.json([{ id: 'series' }]);
      if (url.endsWith('/publications.json')) return Response.json([record]);
      if (url.endsWith('/series/series.json')) return Response.json({ id: 'series', tracks: [
        { id: 'track', seriesId: 'series', title: 'A new sermon', audioUrl: 'https://www.cfcindia.org/track.mp3' },
      ] });
      if (url === 'https://www.cfcindia.org/track.mp3') return new Response(new Uint8Array([255, 251]), {
        status: 206, headers: { 'content-type': 'audio/mpeg' },
      });
      throw Error('Unexpected fetch');
    });
  });
  afterEach(() => {
    request.mockRestore();
    process.env = originalEnv;
    jest.useRealTimers();
  });

  it('returns 404 outside Alpha or with the explicit flag off; rejects the wrong secret', async () => {
    process.env.CACHE_PREFIX = 'ct:christian_tube_beta';
    await expect(service.ingest(secret, { revision })).rejects.toMatchObject({ status: 404 });
    process.env.CACHE_PREFIX = 'ct:christian_tube_alpha';
    process.env.AUDIO_NOTICES_ENABLED = 'false';
    await expect(service.ingest(secret, { revision })).rejects.toMatchObject({ status: 404 });
    process.env.AUDIO_NOTICES_ENABLED = 'true';
    await expect(service.ingest('wrong', { revision })).rejects.toMatchObject({ status: 401 });
    expect(request).not.toHaveBeenCalled();
  });

  it('baselines silently, validates candidates, creates the durable notice, and skips a replay receipt', async () => {
    await expect(service.ingest(secret, { revision })).resolves.toEqual({ accepted: true });
    expect(tx.contentNotice.createMany).not.toHaveBeenCalled();
    expect(tx.articleNoticeCheckpoint.create).toHaveBeenCalledWith({ data: {
      scope: 'ct:christian_tube_alpha:audio', revision, seen: ['source:cfc-123', 'target:series:track'],
    } });
    prisma.articleNoticeCheckpoint.findUnique.mockResolvedValue({ revision: priorRevision, seen: [] });
    await service.ingest(secret, { revision });
    expect(request).toHaveBeenCalledWith('https://www.cfcindia.org/track.mp3', expect.objectContaining({
      headers: { Range: 'bytes=0-255' }, redirect: 'error',
    }));
    expect(tx.contentNotice.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      kind: 'audio_added', targetId: 'series:track', articleLanguage: 'ta', articleScope: 'ct:christian_tube_alpha:audio',
    })] });
    prisma.articleNoticeReceipt.findUnique.mockResolvedValue({ revision });
    request.mockClear();
    await service.ingest(secret, { revision });
    expect(request).not.toHaveBeenCalled();
    expect(tx.contentNotice.createMany).toHaveBeenCalledTimes(1);
  });

  it('leaves the checkpoint unchanged for a missing or unusable release', async () => {
    prisma.articleNoticeCheckpoint.findUnique.mockResolvedValue({ revision: priorRevision, seen: [] });
    request.mockResolvedValueOnce(Response.json({ object: { type: 'commit', sha: revision } }))
      .mockResolvedValueOnce(Response.json({ status: 'ahead' }))
      .mockResolvedValueOnce(Response.json([record]))
      .mockResolvedValueOnce(Response.json([{ id: 'series' }]))
      .mockResolvedValueOnce(Response.json({ id: 'series', tracks: [] }));
    await expect(service.ingest(secret, { revision })).rejects.toMatchObject({ status: 503 });
    expect(tx.articleNoticeCheckpoint.updateMany).not.toHaveBeenCalled();
    expect(tx.contentNotice.createMany).not.toHaveBeenCalled();
  });
});
