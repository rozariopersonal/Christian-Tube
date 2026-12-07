import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { OnlineBibleService } from './online-bible.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('OnlineBibleService', () => {
  let prisma: {
    onlineBibleChapter: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
      count: jest.Mock;
    };
  };
  let configService: ConfigService;
  let cacheService: {
    isEnabled: jest.Mock;
    getOrSet: jest.Mock;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    (mockedAxios.isAxiosError as unknown as jest.Mock) = jest.fn(
      (e: any) => Boolean(e && e.isAxiosError),
    );
    prisma = {
      onlineBibleChapter: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    configService = {
      get: jest.fn((key: string) => {
        if (key === 'youVersionAppKey') return 'yv-test-key';
        if (key === 'apiBibleKey') return 'ab-test-key';
        return undefined;
      }),
    } as unknown as ConfigService;
    cacheService = {
      isEnabled: jest.fn().mockReturnValue(true),
      getOrSet: jest.fn(
        async (
          _ns: string,
          _key: string,
          _ttl: number,
          loader: () => Promise<any>,
        ) => loader(),
      ),
    };
  });

  it('serves from Upstash CacheService when cache hits without touching DB or upstream', async () => {
    const cachedResponse = {
      versionId: 'NIV',
      bookNumber: 43,
      chapter: 3,
      provider: 'youversion' as const,
      verses: [
        {
          version_id: 'NIV',
          book_name: 'John',
          book_number: 43,
          chapter: 3,
          verse: 16,
          text: 'For God so loved the world...',
        },
      ],
    };
    cacheService.getOrSet.mockResolvedValue(cachedResponse);

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    const res = await service.getChapter('niv', 43, 3);
    expect(res).toEqual(cachedResponse);
    expect(cacheService.getOrSet).toHaveBeenCalledWith(
      'online_bible',
      'NIV:43:3',
      604800,
      expect.any(Function),
      expect.any(Object),
    );
    expect(prisma.onlineBibleChapter.findUnique).not.toHaveBeenCalled();
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it('serves from PostgreSQL on Upstash miss without calling upstream', async () => {
    prisma.onlineBibleChapter.findUnique.mockResolvedValue({
      versionId: 'TAM_TCV',
      bookNumber: 43,
      chapter: 3,
      provider: 'youversion',
      verses: [
        {
          version_id: 'TAM_TCV',
          book_name: 'John',
          book_number: 43,
          chapter: 3,
          verse: 16,
          text: 'தேவன்...',
        },
      ],
    });

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    const res = await service.getChapter('tam_tcv', 43, 3);
    expect(res.provider).toBe('youversion');
    expect(res.verses).toHaveLength(1);
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it('fetches from YouVersion on DB miss, decodes HTML entities, and upserts permanently', async () => {
    mockedAxios.get.mockResolvedValue({
      status: 200,
      data: {
        content:
          '<span class="yv-v" v="1"></span><span class="yv-vlbl">1</span>In the &ldquo;beginning&rdquo; &amp; now.' +
          '<span class="yv-v" v="2"></span><span class="yv-vlbl">2-3</span>Merged &rsquo;verse&rsquo;.',
      },
    });

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    const res = await service.getChapter('NIV', 1, 1);
    expect(res.provider).toBe('youversion');
    expect(res.verses).toEqual([
      {
        version_id: 'NIV',
        book_name: 'Genesis',
        book_number: 1,
        chapter: 1,
        verse: 1,
        text: 'In the \u201cbeginning\u201d & now.',
      },
      {
        version_id: 'NIV',
        book_name: 'Genesis',
        book_number: 1,
        chapter: 1,
        verse: 2,
        verse_end: 3,
        verse_span: '2-3',
        text: 'Merged \u2019verse\u2019.',
      },
    ]);
    expect(prisma.onlineBibleChapter.upsert).toHaveBeenCalledTimes(1);
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'https://api.youversion.com/v1/bibles/111/passages/GEN.1?format=html',
      expect.objectContaining({ timeout: 12000 }),
    );
  });

  it('deduplicates concurrent requests for the same uncached chapter even when CacheService is disabled', async () => {
    cacheService.isEnabled.mockReturnValue(false);
    let resolveFetch!: (val: any) => void;
    mockedAxios.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    const p1 = service.getChapter('NIV', 43, 3);
    const p2 = service.getChapter('niv', 43, 3);

    // Wait a microtask for findUnique to resolve and axios.get to be invoked
    await new Promise((r) => setTimeout(r, 10));
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);

    resolveFetch({
      status: 200,
      data: {
        content: '<span class="yv-v" v="16"></span><span class="yv-vlbl">16</span>For God so loved.',
      },
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(prisma.onlineBibleChapter.upsert).toHaveBeenCalledTimes(1);
  });

  it('maps API.Bible 403 Monthly limit exceeded to 429 and cools down provider while still serving cached DB chapters', async () => {
    mockedAxios.get.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 403,
        headers: {},
        data: { message: 'Monthly limit exceeded. Please upgrade your plan.' },
      },
    });

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    await expect(service.getChapter('NLT', 1, 1)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });

    // Second API.Bible-only version hits provider cooldown without calling axios again
    await expect(service.getChapter('MSG', 1, 1)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);

    // Already-cached DB chapter still serves 200 OK during cooldown
    prisma.onlineBibleChapter.findUnique.mockResolvedValueOnce({
      versionId: 'NLT',
      bookNumber: 43,
      chapter: 3,
      provider: 'apibible',
      verses: [
        {
          version_id: 'NLT',
          book_name: 'John',
          book_number: 43,
          chapter: 3,
          verse: 16,
          text: 'For this is how God loved the world...',
        },
      ],
    });
    const cached = await service.getChapter('NLT', 43, 3);
    expect(cached.verses[0].verse).toBe(16);
  });

  it('does not cache or persist 404 / empty chapters', async () => {
    mockedAxios.get.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, headers: {}, data: {} },
    });

    const service = new OnlineBibleService(
      prisma as any,
      configService,
      cacheService as any,
    );

    await expect(service.getChapter('NIV', 1, 999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.onlineBibleChapter.upsert).not.toHaveBeenCalled();
  });

  it('throws 503 when upstream API key is missing for an uncached chapter', async () => {
    const emptyConfig = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    const origYv = process.env.YOUVERSION_APP_KEY;
    const origAb = process.env.API_BIBLE_KEY;
    delete process.env.YOUVERSION_APP_KEY;
    delete process.env.API_BIBLE_KEY;

    try {
      const service = new OnlineBibleService(
        prisma as any,
        emptyConfig,
        cacheService as any,
      );
      await expect(service.getChapter('NIV', 1, 1)).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    } finally {
      if (origYv !== undefined) process.env.YOUVERSION_APP_KEY = origYv;
      if (origAb !== undefined) process.env.API_BIBLE_KEY = origAb;
    }
  });
});
