import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IndexedDbCacheService } from '../../../core/storage/indexed-db-cache.service';
import { OnlineBibleService } from './online-bible.service';

describe('OnlineBibleService availability tracking', () => {
  let service: OnlineBibleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: IndexedDbCacheService,
          useValue: { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue(undefined) },
        },
      ],
    });
    service = TestBed.inject(OnlineBibleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.nowProvider = () => Date.now();
    service.clearUnavailable('msg');
    service.clearUnavailable('nasb');
    service.clearUnavailable('nlt');
    http.verify();
  });

  it('marks MSG unavailable after the configured provider returns an error', async () => {
    const pending = service.fetchChapter('MSG', 1, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'))
      .flush('Rate limit exceeded.', {
        status: 429,
        statusText: 'Too Many Requests',
      });

    await expect(pending).rejects.toBeTruthy();
    expect(service.isUnavailable('msg')).toBe(true);
    expect(service.unavailableLabel('MSG')).toBe('API limit reached');
  });

  it('labels access and temporary provider errors and blocks retry during cooldown', async () => {
    const pending = service.fetchChapter('MSG', 1, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'))
      .flush('Not authorized for this translation.', { status: 403, statusText: 'Forbidden' });
    await expect(pending).rejects.toBeTruthy();
    expect(service.unavailableLabel('msg')).toBe('Access unavailable');

    await expect(service.fetchChapter('msg', 1, 1)).rejects.toThrow('Access unavailable');
    http.expectNone((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'));

    service.clearUnavailable('msg');
    const temporary = service.fetchChapter('msg', 1, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'))
      .flush('Service unavailable.', { status: 503, statusText: 'Unavailable' });
    await expect(temporary).rejects.toBeTruthy();
    expect(service.unavailableLabel('msg')).toBe('Temporarily unavailable');
  });

  it('clears expired failures and caches a successful chapter response', async () => {
    service.unavailableVersions.set({
      msg: { reason: 'accessUnavailable', retryAt: Date.now() - 1 },
    });
    expect(service.isUnavailable('MSG')).toBe(false);
    expect(service.unavailableLabel('msg')).toBeNull();
    await Promise.resolve();
    expect(service.unavailableVersions()['msg']).toBeUndefined();

    const pending = service.fetchChapter('msg', 1, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'))
      .flush({
        data: {
          content: [
            { name: 'verse', attrs: { number: '1' } },
            { type: 'text', text: 'In the beginning' },
          ],
        },
      });
    const verses = await pending;
    expect(verses).toEqual([{ verse: 1, text: 'In the beginning' }]);
    expect(service.isUnavailable('msg')).toBe(false);
    await expect(service.fetchChapter('msg', 1, 1)).resolves.toEqual(verses);
  });

  it('marks a successful but empty provider response as temporarily unavailable', async () => {
    const pending = service.fetchChapter('MSG', 1, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.1'))
      .flush({ data: { content: [] } });
    await expect(pending).rejects.toThrow('Empty response');
    expect(service.unavailableLabel('msg')).toBe('Temporarily unavailable');
  });

  it('honors Retry-After header and deterministic clock expiry', async () => {
    let fakeNow = 1_700_000_000_000;
    service.nowProvider = () => fakeNow;

    const pending = service.fetchChapter('nlt', 1, 2);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/d6e14a625393b4da-01/chapters/GEN.2'))
      .flush('Rate limit exceeded.', {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '30' },
      });

    await expect(pending).rejects.toBeTruthy();
    expect(service.unavailableLabel('nlt')).toBe('API limit reached');

    fakeNow += 29_000;
    expect(service.isUnavailable('nlt')).toBe(true);

    fakeNow += 1_000;
    expect(service.isUnavailable('nlt')).toBe(false);
  });

  it('classifies 403 quota body as rateLimited and preserves primary 429 over fallback 503', async () => {
    const msgPending = service.fetchChapter('msg', 1, 2);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.2'))
      .flush({ message: 'API rate limit exceeded' }, { status: 403, statusText: 'Forbidden' });
    await expect(msgPending).rejects.toBeTruthy();
    expect(service.unavailableLabel('msg')).toBe('API limit reached');

    const nasbPending = service.fetchChapter('nasb', 1, 3);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('api.scripture.api.bible'))
      .flush('Too many requests', { status: 429, statusText: 'Too Many Requests' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('api.youversion.com'))
      .flush('Service unavailable', { status: 503, statusText: 'Unavailable' });

    await expect(nasbPending).rejects.toBeTruthy();
    expect(service.unavailableLabel('nasb')).toBe('API limit reached');
  });

  it('keeps cached chapters readable without clearing active rate-limit status', async () => {
    const initial = service.fetchChapter('msg', 1, 4);
    await new Promise((resolve) => setTimeout(resolve, 0));
    http
      .expectOne((request) => request.url.includes('/bibles/6f11a7de016f942e-01/chapters/GEN.4'))
      .flush({
        data: {
          content: [
            { name: 'verse', attrs: { number: '1' } },
            { type: 'text', text: 'Cached verse' },
          ],
        },
      });
    await expect(initial).resolves.toEqual([{ verse: 1, text: 'Cached verse' }]);

    service.unavailableVersions.set({
      msg: { reason: 'rateLimited', retryAt: Date.now() + 60_000 },
    });

    await expect(service.fetchChapter('msg', 1, 4)).resolves.toEqual([
      { verse: 1, text: 'Cached verse' },
    ]);
    expect(service.unavailableLabel('msg')).toBe('API limit reached');
  });

  it('proactively checks providers on ensureAvailabilityChecked and disables all rate-limited versions', async () => {
    const checkPromise = service.ensureAvailabilityChecked();
    await new Promise((resolve) => setTimeout(resolve, 0));

    http
      .expectOne((request) => request.url.includes('api.scripture.api.bible') && request.url.includes('PSA.117'))
      .flush('Rate limit exceeded', { status: 429, statusText: 'Too Many Requests' });
    http
      .expectOne((request) => request.url.includes('api.youversion.com') && request.url.includes('PSA.117'))
      .flush({ content: '<span class="yv-v" v="1">Praise the Lord</span>' });

    await checkPromise;

    expect(service.isUnavailable('msg')).toBe(true);
    expect(service.unavailableLabel('msg')).toBe('API limit reached');
    expect(service.isUnavailable('nlt')).toBe(true);
    expect(service.unavailableLabel('nlt')).toBe('API limit reached');
    expect(service.isUnavailable('tam_tcv')).toBe(true);
    expect(service.unavailableLabel('tam_tcv')).toBe('API limit reached');
    // NASB has a healthy youVersion fallback, and NIV uses youVersion
    expect(service.isUnavailable('nasb')).toBe(false);
    expect(service.isUnavailable('niv')).toBe(false);

    // Calling again within cooldown does not re-probe
    await service.ensureAvailabilityChecked();
    http.expectNone((request) => request.url.includes('PSA.117'));
  });
});
