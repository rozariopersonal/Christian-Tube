import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppConfig } from '../../../core/config/app-config';
import { CaToastService } from './ca-toast.service';
import {
  FEEDBACK_MAX_LENGTH,
  FeedbackModalService,
} from './feedback-modal.service';

describe('FeedbackModalService', () => {
  let service: FeedbackModalService;
  let httpMock: HttpTestingController;
  let toast: CaToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    service = TestBed.inject(FeedbackModalService);
    httpMock = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(CaToastService);
  });

  afterEach(() => {
    httpMock.verify();
    toast.clear();
    TestBed.resetTestingModule();
  });

  it('resolves human-friendly screen context from routes', () => {
    expect(service.resolveScreenContext('/bible?version=NASB&book=John&chapter=3&verse=16'))
      .toBe('Bible • John 3:16 (NASB)');
    expect(service.resolveScreenContext('/bible?version=ESV&book=Psalms&chapter=23'))
      .toBe('Bible • Psalms Ch 23 (ESV)');
    expect(service.resolveScreenContext('/watch/abc123'))
      .toBe('Video Player • ID: abc123');
    expect(service.resolveScreenContext('/audio')).toBe('Audio Library');
    expect(service.resolveScreenContext('/shorts')).toBe('Shorts Feed');
    expect(service.resolveScreenContext('/words')).toBe('Words Micro-Feed');
    expect(service.resolveScreenContext('/books/42')).toBe('Book Reader');
    expect(service.resolveScreenContext('/articles/1')).toBe('Articles');
    expect(service.resolveScreenContext('/songs')).toBe('Songs Library');
    expect(service.resolveScreenContext('/settings')).toBe('Settings & Customization');
    expect(service.resolveScreenContext('/profile')).toBe('Profile & Account');
    expect(service.resolveScreenContext('/search?q=grace')).toBe('Search');
    expect(service.resolveScreenContext('/feed')).toBe('Home Video Feed');
    expect(service.resolveScreenContext('/')).toBe('Home Video Feed');
    expect(service.resolveScreenContext('/unknown')).toBe('General App');
  });

  it('derives categorized issue titles within the 75 character cap', () => {
    expect(service.deriveIssueTitle('Video freezes on seek. More details here.', 'Video Player', 'bug'))
      .toBe('[Feedback] [Bug] Video freezes on seek.');

    expect(service.deriveIssueTitle('Add dark mode schedule', 'Settings', 'feature'))
      .toBe('[Feedback] [Feature] Add dark mode schedule');

    expect(service.deriveIssueTitle('Great app experience', 'Home', 'general'))
      .toBe('[Feedback] Great app experience');

    const longTitle = service.deriveIssueTitle('a'.repeat(120), 'Home', 'bug');
    expect(longTitle.length).toBeLessThanOrEqual(75);
    expect(longTitle.endsWith('...')).toBe(true);
  });

  it('validates empty, too-short, too-long, and valid feedback messages', () => {
    service.open({ route: '/feed' });
    expect(service.validationError()).toBe('Please enter your feedback before submitting.');
    expect(service.canSubmit()).toBe(false);

    service.updateMessage('   ');
    expect(service.validationError()).toBe('Please enter your feedback before submitting.');

    service.updateMessage('Hi!');
    expect(service.validationError()).toBe('Please enter at least 5 characters.');
    expect(service.canSubmit()).toBe(false);

    service.updateMessage('x'.repeat(FEEDBACK_MAX_LENGTH + 1));
    expect(service.validationError()).toBe(`Feedback must be ${FEEDBACK_MAX_LENGTH} characters or fewer.`);
    expect(service.canSubmit()).toBe(false);

    service.updateMessage('Audio playback skips after pausing.');
    expect(service.validationError()).toBeNull();
    expect(service.canSubmit()).toBe(true);
  });

  it('submits feedback with diagnostics and shows success toast with issue number', async () => {
    service.open({ route: '/audio', category: 'bug', initialMessage: 'Audio stops unexpectedly.' });
    const submitPromise = service.submit();

    expect(service.submitState()).toBe('submitting');

    const req = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.title).toBe('[Feedback] [Bug] Audio stops unexpectedly.');
    expect(req.request.body.screenContext).toBe('Audio Library');
    expect(req.request.body.route).toBe('/audio');
    expect(req.request.body.diagnostics).toBeDefined();
    expect(req.request.body.body).toContain('### Diagnostics');

    req.flush({
      success: true,
      issueNumber: 42,
      issueUrl: 'https://github.com/rozariopersonal/Christian-Tube/issues/42',
    });

    const ok = await submitPromise;
    expect(ok).toBe(true);
    expect(service.submitState()).toBe('success');
    expect(service.submittedIssueNumber()).toBe('42');
    expect(service.submittedIssueUrl()).toBe('https://github.com/rozariopersonal/Christian-Tube/issues/42');
    expect(toast.toasts().at(-1)?.tone).toBe('success');
    expect(toast.toasts().at(-1)?.message).toContain('#42');
  });

  it('omits diagnostics when includeDiagnostics is false', async () => {
    service.open({ route: '/feed', category: 'general', initialMessage: 'Love the new layout!' });
    service.setIncludeDiagnostics(false);
    const submitPromise = service.submit();

    const req = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    expect(req.request.body.diagnostics).toBeUndefined();
    expect(req.request.body.body).not.toContain('### Diagnostics');
    expect(req.request.body.body).toContain('- **Timestamp:**');

    req.flush({ success: true });
    expect(await submitPromise).toBe(true);
    expect(toast.toasts().at(-1)?.message).toBe('Thank you! Your feedback has been submitted.');
  });

  it('surfaces error state and error toast on backend failure and supports retry', async () => {
    service.open({ route: '/settings', initialMessage: 'Theme switch flickers.' });
    const firstPromise = service.submit();

    const firstReq = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    firstReq.flush({ success: false, message: 'Server busy' });

    expect(await firstPromise).toBe(false);
    expect(service.submitState()).toBe('error');
    expect(service.errorMessage()).toBe('Server busy');
    expect(toast.toasts().at(-1)?.tone).toBe('error');

    service.resetToIdle();
    const retryPromise = service.submit();
    const retryReq = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    retryReq.flush({ success: true });

    expect(await retryPromise).toBe(true);
    expect(service.submitState()).toBe('success');
  });

  it('handles HTTP network errors gracefully without losing message', async () => {
    service.open({ route: '/bible', initialMessage: 'Verse highlight did not save.' });
    const submitPromise = service.submit();

    const req = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    req.error(new ProgressEvent('error'));

    expect(await submitPromise).toBe(false);
    expect(service.submitState()).toBe('error');
    expect(service.message()).toBe('Verse highlight did not save.');
    expect(service.errorMessage()).toContain('connection');
    expect(toast.toasts().at(-1)?.tone).toBe('error');
  });
});
