import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppConfig } from '../../../core/config/app-config';
import { CaToastService } from './ca-toast.service';
import { FeedbackModalComponent } from './feedback-modal.component';
import { FeedbackModalService } from './feedback-modal.service';

describe('FeedbackModalComponent', () => {
  let fixture: ComponentFixture<FeedbackModalComponent>;
  let service: FeedbackModalService;
  let httpMock: HttpTestingController;
  let toast: CaToastService;

  beforeEach(async () => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true;
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false;
        },
      },
    });

    await TestBed.configureTestingModule({
      imports: [FeedbackModalComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    service = TestBed.inject(FeedbackModalService);
    httpMock = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(CaToastService);
    fixture = TestBed.createComponent(FeedbackModalComponent);
  });

  afterEach(() => {
    httpMock.verify();
    toast.clear();
    TestBed.resetTestingModule();
  });

  it('does not render dialog when closed', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
  });

  it('renders dialog with ARIA semantics, context chip, and selectable category radios', () => {
    service.open({ route: '/bible?version=NASB&book=John&chapter=3&verse=16' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const dialog = el.querySelector('dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-label')).toBe('Send Feedback');
    expect(el.querySelector('.chip-label')?.textContent).toContain('Bible • John 3:16 (NASB)');

    const radios = el.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios).toHaveLength(4);
    expect(radios[3].getAttribute('aria-checked')).toBe('true');

    radios[0].click();
    fixture.detectChanges();
    expect(service.category()).toBe('bug');
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(radios[3].getAttribute('aria-checked')).toBe('false');
  });

  it('shows inline validation error and disables submit until message is valid', () => {
    service.open({ route: '/feed' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const submitBtn = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    const textarea = el.querySelector('#feedback-message') as HTMLTextAreaElement;
    expect(submitBtn.disabled).toBe(true);

    textarea.value = 'Hi';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(textarea.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#feedback-validation-error')?.textContent).toContain('at least 5 characters');
    expect(submitBtn.disabled).toBe(true);

    textarea.value = 'Video player stays paused after ad.';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(textarea.getAttribute('aria-invalid')).toBeNull();
    expect(el.querySelector('#feedback-validation-error')).toBeNull();
    expect(submitBtn.disabled).toBe(false);
  });

  it('toggles optional diagnostics preview', () => {
    service.open({ route: '/settings' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.diagnostics-preview')).not.toBeNull();

    const checkbox = el.querySelector('.diagnostics-toggle input[type="checkbox"]') as HTMLInputElement;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(service.includeDiagnostics()).toBe(false);
    expect(el.querySelector('.diagnostics-preview')).toBeNull();
  });

  it('displays submitting, error with retry, and success states with issue link', async () => {
    service.open({ route: '/watch/v1', category: 'bug', initialMessage: 'Caption overlap on mobile.' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const submitBtn = el.querySelector('button[type="submit"]') as HTMLButtonElement;
    submitBtn.click();
    fixture.detectChanges();

    expect(service.submitState()).toBe('submitting');
    expect(submitBtn.getAttribute('aria-busy')).toBe('true');
    expect(submitBtn.textContent).toContain('Sending...');

    const firstReq = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    firstReq.flush({ success: false, message: 'GitHub API error: 500' });
    await fixture.whenStable();
    fixture.detectChanges();

    const alert = el.querySelector('.error-banner');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.textContent).toContain('GitHub API error: 500');

    const retryBtn = el.querySelector('.btn-outline') as HTMLButtonElement;
    expect(retryBtn.textContent).toContain('Retry');
    retryBtn.click();
    fixture.detectChanges();

    const retryReq = httpMock.expectOne(`${AppConfig.apiBaseUrl}/api/feedback`);
    retryReq.flush({
      success: true,
      issueNumber: 99,
      issueUrl: 'https://github.com/rozariopersonal/Christian-Tube/issues/99',
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const successPanel = el.querySelector('.success-panel');
    expect(successPanel?.getAttribute('role')).toBe('status');
    expect(successPanel?.textContent).toContain('#99');
    expect(el.querySelector('.issue-link')?.getAttribute('href'))
      .toBe('https://github.com/rozariopersonal/Christian-Tube/issues/99');

    const doneBtn = el.querySelector('.success-actions .btn-primary') as HTMLButtonElement;
    doneBtn.click();
    fixture.detectChanges();
    expect(service.isOpen()).toBe(false);
  });
});
