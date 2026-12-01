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
    service.clearUnavailable('msg');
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
    expect(service.unavailableVersions()['msg']).toBeUndefined();
    expect(service.unavailableLabel('msg')).toBeNull();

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
});
