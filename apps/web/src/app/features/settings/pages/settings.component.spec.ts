import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { SettingsComponent } from './settings.component';

describe('SettingsComponent', () => {
  let fixture: ComponentFixture<SettingsComponent>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SettingsComponent);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('uses the constrained settings content width', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.settings-page.max-width-box.max-width-box--standard')).not.toBeNull();
  });

  it('shows Google Sign-In as the sole sign-in option when signed out', () => {
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Sign in with Google');
    expect(text).not.toContain('Guest Sign-In');
    expect(text).not.toContain('Continue as Guest');
  });

  it('links to Ask AI settings with a summary of current preferences', () => {
    const ai = TestBed.inject(AiSearchLauncherService);
    ai.setLanguage('ta');
    ai.setMode('verse', 'quick');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const link = root.querySelector<HTMLAnchorElement>('a[href="/profile/ask-ai"]');
    expect(link).not.toBeNull();
    expect(root.textContent).toContain('Language: Tamil · Verse: Quick · Moments: Detailed');
  });

  it('resets reader typography to defaults and announces status', () => {
    const appearance = TestBed.inject(ReaderAppearanceService);
    appearance.setFontSize(24);
    appearance.setLineHeight(2.0);
    appearance.setLetterSpacing(0.08);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const resetBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === 'Reset Defaults')!;
    resetBtn.click();
    fixture.detectChanges();

    expect(appearance.fontId()).toBe('system');
    expect(appearance.fontSize()).toBe(17);
    expect(appearance.lineHeight()).toBe(1.65);
    expect(appearance.letterSpacing()).toBe(0);
    expect(root.textContent).toContain('Reader typography reset to defaults.');
  });

  it('exposes accessibility attributes on controls and feedback modal', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[role="group"][aria-labelledby="theme-mode-label"]')).not.toBeNull();
    expect(root.querySelectorAll('.swatch[aria-pressed]').length).toBeGreaterThan(0);
    expect(root.querySelector('label[for="font-size-slider"]')).not.toBeNull();
    expect(root.querySelector('input#font-size-slider')).not.toBeNull();
    expect(root.querySelector('label[for="line-height-slider"]')).not.toBeNull();
    expect(root.querySelector('label[for="letter-spacing-slider"]')).not.toBeNull();

    const sendBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Send Feedback'))!;
    sendBtn.click();
    fixture.detectChanges();

    const dialog = root.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('feedback-modal-title');

    root.querySelector('.modal-backdrop')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('provides feedback when clearing cache, copying share link, and submitting feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const clearBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Clear Cached Data'))!;
    clearBtn.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Cached data cleared.');

    const shareBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Share App'))!;
    shareBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledWith(window.location.origin);
    expect(root.textContent).toContain('App link copied to clipboard.');

    fixture.componentInstance.feedbackTitle.set('Bug');
    fixture.componentInstance.feedbackBody.set('Something went wrong');
    fixture.componentInstance.feedbackOpen.set(true);
    const submitPromise = fixture.componentInstance.submitFeedback();
    const req = httpMock.expectOne((r) => r.url.endsWith('/api/feedback'));
    expect(req.request.method).toBe('POST');
    req.flush({ ok: true });
    await submitPromise;
    fixture.detectChanges();

    expect(fixture.componentInstance.feedbackOpen()).toBe(false);
    expect(root.textContent).toContain('Feedback submitted. Thank you!');
  });
});
