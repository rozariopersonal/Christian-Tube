import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OnlineBibleService } from './online-bible.service';

describe('OnlineBibleService availability tracking', () => {
  let service: OnlineBibleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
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
});
