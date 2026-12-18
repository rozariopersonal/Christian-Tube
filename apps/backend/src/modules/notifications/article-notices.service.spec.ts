import { ArticleNoticesService, freshArticle, parseArticleIndex } from './article-notices.service';

describe('Article notice ingestion', () => {
  const date = '2026-12-17';
  const secret = 'article-notice-test-secret-value-at-least-32';
  const oldArticle = { date: '2026-01-01', id: '2026_01_01', title: 'An archive article', lang: 'en' };
  const en = { date, id: '2026_12_17', title: 'New article', lang: 'en' };
  const ta = { ...en, lang: 'ta', title: 'தமிழ்' };
  const a = 'a'.repeat(40), b = 'b'.repeat(40), c = 'c'.repeat(40), d = 'd'.repeat(40);
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, ARTICLE_NOTICES_ENABLED: 'true', ARTICLE_NOTICE_RELAY_SECRET: secret,
      INSTANCE_ID: 'christian_tube', CACHE_PREFIX: 'ct:christian_tube_alpha' };
    jest.useFakeTimers().setSystemTime(new Date(date + 'T12:00:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    process.env = originalEnv;
  });

  function setup() {
    const receipts = new Set<string>();
    let checkpoint: { revision: string; seen: string[] } | null = null;
    const prisma = {
      articleNoticeReceipt: {
        findUnique: jest.fn(async ({ where: { scope_revision: { revision } } }) => receipts.has(revision)),
        create: jest.fn(async ({ data: { revision } }) => receipts.add(revision)),
      },
      articleNoticeCheckpoint: {
        findUnique: jest.fn(async () => checkpoint),
        create: jest.fn(async ({ data }) => {
          if (checkpoint) throw new Error('Duplicate checkpoint');
          checkpoint = data;
        }),
        updateMany: jest.fn(async ({ where, data }) => {
          if (checkpoint?.revision !== where.revision) return { count: 0 };
          checkpoint = data;
          return { count: 1 };
        }),
      },
      contentNotice: { createMany: jest.fn() },
      $transaction: jest.fn(async (fn) => fn(prisma)),
    };
    let head = a;
    let index = [oldArticle];
    const comparisons = new Map<string, string>();
    const snapshots = new Map<string, typeof index>();
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (request) => {
      const url = String(request);
      if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { type: 'commit', sha: head } });
      if (url.includes('/compare/')) {
        const pair = url.split('/compare/')[1].split('?')[0];
        return Response.json({ status: comparisons.get(pair) ?? 'ahead' });
      }
      if (url.endsWith('articles_index.json')) {
        const revision = url.split('/articles/')[0].split('/').pop()!;
        return Response.json(snapshots.get(revision) ?? index);
      }
      const article = url.includes('/wftw/') ? en : ta;
      return Response.json({ ...article, lines: [{ line: 1, text: article.title }, { line: 2, text: 'Body' }] });
    });
    return { prisma, service: new ArticleNoticesService(prisma as any), fetchSpy, comparisons, snapshots,
      release: (revision: string, rows: typeof index) => { head = revision; index = rows; } };
  }

  it('rejects non-Alpha settings, bad secrets, malformed SHA and unsolicited fields before fetching', async () => {
    const { service, fetchSpy } = setup();
    process.env.CACHE_PREFIX = 'ct:production';
    await expect(service.ingest(secret, { revision: a })).rejects.toMatchObject({ status: 404 });
    process.env.CACHE_PREFIX = 'ct:christian_tube_alpha';
    await expect(service.ingest('bad-secret', { revision: a })).rejects.toMatchObject({ status: 401 });
    await expect(service.ingest(secret, { revision: '../main' })).rejects.toMatchObject({ status: 400 });
    await expect(service.ingest(secret, { revision: a, url: 'https://example.com' })).rejects.toMatchObject({ status: 400 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('baselines, verifies pinned English and Tamil readers, and ignores repeats, edits and backfills', async () => {
    const { service, prisma, release, fetchSpy } = setup();
    await expect(service.ingest(secret, { revision: a })).resolves.toEqual({ accepted: true });
    expect(prisma.contentNotice.createMany).not.toHaveBeenCalled();
    release(b, [oldArticle, en, ta, { ...oldArticle, lang: 'ta' }]);
    await expect(service.ingest(secret, { revision: b })).resolves.toEqual({ accepted: true });
    for (const dir of ['wftw', 'ta']) {
      expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/' + b + '/articles/' + dir + '/' + en.id + '.json'),
        expect.objectContaining({ redirect: 'error' }));
    }
    expect(prisma.contentNotice.createMany).toHaveBeenCalledWith({ data: ['en', 'ta'].map((lang) =>
      expect.objectContaining({ articleLanguage: lang, releaseRevision: b, kind: 'article_added', targetId: en.id })) });
    release(c, [oldArticle, { ...en, title: 'Edited' }]);
    await service.ingest(secret, { revision: c });
    release(d, [oldArticle, en, ta]);
    await service.ingest(secret, { revision: d });
    const count = fetchSpy.mock.calls.length;
    await service.ingest(secret, { revision: b });
    expect(fetchSpy).toHaveBeenCalledTimes(count);
    expect(prisma.contentNotice.createMany).toHaveBeenCalledTimes(1);
  });

  it('does not acknowledge an untrusted revision or advance on an unavailable article', async () => {
    const { service, prisma, release, fetchSpy } = setup();
    await expect(service.ingest(secret, { revision: b })).rejects.toMatchObject({ status: 409 });
    await service.ingest(secret, { revision: a });
    release(b, [oldArticle, en]);
    const original = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation((url, options) => String(url).includes('/articles/wftw/')
      ? Promise.resolve(new Response(null, { status: 404 })) : original(url, options));
    await expect(service.ingest(secret, { revision: b })).rejects.toMatchObject({ status: 503 });
    expect(prisma.articleNoticeReceipt.create).toHaveBeenCalledTimes(1);
    expect(prisma.articleNoticeCheckpoint.updateMany).not.toHaveBeenCalled();
  });

  it('baselines malformed archive titles without re-notifying their repairs, but retries malformed new titles', async () => {
    const { service, prisma, release } = setup();
    release(a, [{ ...oldArticle, title: '' }]);
    await expect(service.ingest(secret, { revision: a })).resolves.toEqual({ accepted: true });
    release(b, [oldArticle, { ...en, title: '' }]);
    await expect(service.ingest(secret, { revision: b })).rejects.toMatchObject({ status: 503 });
    expect(prisma.articleNoticeCheckpoint.updateMany).not.toHaveBeenCalled();
    release(c, [oldArticle]);
    await expect(service.ingest(secret, { revision: c })).resolves.toEqual({ accepted: true });
    expect(prisma.contentNotice.createMany).not.toHaveBeenCalled();
  });

  it('requires current main at baseline, then accepts a trusted delayed article before an audio-only current head', async () => {
    const { service, prisma, fetchSpy, release, snapshots } = setup();
    release(b, [oldArticle, en]);
    await expect(service.ingest(secret, { revision: a })).rejects.toMatchObject({ status: 409 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    release(a, [oldArticle]);
    await service.ingest(secret, { revision: a });

    // The catalog is unchanged by the audio release, but the commit differs.
    release(c, [oldArticle, en]);
    snapshots.set(b, [oldArticle, en]);
    await expect(service.ingest(secret, { revision: b })).resolves.toEqual({ accepted: true });
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/compare/' + b + '...' + c),
      expect.anything());
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/' + b + '/articles/articles_index.json'),
      expect.anything());
    await service.ingest(secret, { revision: c });
    expect(prisma.contentNotice.createMany).toHaveBeenCalledTimes(1);
  });

  it('acknowledges an unprocessed ancestor already covered by a newer checkpoint without rewinding or notifying', async () => {
    const { service, prisma, fetchSpy, release, comparisons } = setup();
    await service.ingest(secret, { revision: a });
    release(c, [oldArticle, en]);
    await service.ingest(secret, { revision: c });

    comparisons.set(c + '...' + b, 'behind');
    const before = fetchSpy.mock.calls.length;
    await expect(service.ingest(secret, { revision: b })).resolves.toEqual({ accepted: true });
    expect(fetchSpy.mock.calls.slice(before).map(([url]) => String(url))).toEqual([
      expect.stringContaining('/git/ref/heads/main'),
      expect.stringContaining('/compare/' + b + '...' + c),
      expect.stringContaining('/compare/' + c + '...' + b),
    ]);
    expect(prisma.articleNoticeCheckpoint.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.contentNotice.createMany).toHaveBeenCalledTimes(1);

    comparisons.set(d + '...' + c, 'diverged');
    await expect(service.ingest(secret, { revision: d })).rejects.toMatchObject({ status: 409 });
    expect(prisma.articleNoticeCheckpoint.updateMany).toHaveBeenCalledTimes(1);
  });

  it('initializes silently with delivery disabled and never advances an existing checkpoint', async () => {
    const { service, prisma, fetchSpy, release } = setup();
    process.env.ARTICLE_NOTICES_ENABLED = 'false';
    await expect(service.baseline(secret, { revision: b })).rejects.toMatchObject({ status: 409 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await expect(service.baseline(secret, { revision: a })).resolves.toEqual({
      accepted: true, mode: 'baseline', status: 'initialized', revision: a,
    });
    release(b, [oldArticle, en]);
    const count = fetchSpy.mock.calls.length;
    await expect(service.baseline(secret, { revision: b })).resolves.toEqual({
      accepted: true, mode: 'baseline', status: 'already_initialized', revision: a,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(count);
    expect(prisma.articleNoticeCheckpoint.updateMany).not.toHaveBeenCalled();
    expect(prisma.contentNotice.createMany).not.toHaveBeenCalled();

    process.env.ARTICLE_NOTICES_ENABLED = 'true';
    await service.ingest(secret, { revision: b });
    expect(prisma.contentNotice.createMany).toHaveBeenCalledTimes(1);
  });

  it('handles simultaneous baseline operations by returning the committed winner without publishing', async () => {
    const { service, prisma } = setup();
    const [one, two] = await Promise.all([
      service.baseline(secret, { revision: a }), service.baseline(secret, { revision: a }),
    ]);
    expect([one.status, two.status].sort()).toEqual(['already_initialized', 'initialized']);
    expect(prisma.articleNoticeReceipt.create).toHaveBeenCalledTimes(1);
    expect(prisma.contentNotice.createMany).not.toHaveBeenCalled();
  });

  it('rejects invalid baseline credentials, body, or deployment regardless of whether a checkpoint exists', async () => {
    const { service, prisma, fetchSpy } = setup();
    await expect(service.baseline('bad-secret', { revision: a })).rejects.toMatchObject({ status: 401 });
    await expect(service.baseline(secret, { revision: a, mode: 'publish' })).rejects.toMatchObject({ status: 400 });
    process.env.CACHE_PREFIX = 'ct:christian_tube';
    await expect(service.baseline(secret, { revision: a })).rejects.toMatchObject({ status: 404 });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid, duplicate and future rows or treats them as non-fresh', () => {
    expect(() => parseArticleIndex([en, en])).toThrow();
    expect(() => parseArticleIndex([{ ...en, lang: '../en' }])).toThrow();
    expect(freshArticle({ ...en, date: '2026-12-18' }, new Date(date))).toBe(false);
    expect(freshArticle(oldArticle, new Date(date))).toBe(false);
  });
});
