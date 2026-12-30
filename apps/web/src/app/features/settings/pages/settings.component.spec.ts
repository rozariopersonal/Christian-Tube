import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { FeedbackModalService } from '../../../shared/ui/feedback/feedback-modal.service';
import { ChannelService } from '../../channels/services/channel.service';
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

  it('exposes accessibility attributes on controls and opens shared feedback modal', () => {
    const feedback = TestBed.inject(FeedbackModalService);
    const openSpy = vi.spyOn(feedback, 'open');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[role="group"][aria-labelledby="theme-mode-label"]')).not.toBeNull();
    expect(root.querySelectorAll('.swatch[aria-pressed]').length).toBeGreaterThan(0);
    expect(root.querySelector('label[for="font-size-slider"]')).not.toBeNull();
    expect(root.querySelector('input#font-size-slider')).not.toBeNull();
    expect(root.querySelector('label[for="line-height-slider"]')).not.toBeNull();
    expect(root.querySelector('label[for="letter-spacing-slider"]')).not.toBeNull();
    expect(root.querySelectorAll('.font-lang-group [role="group"][aria-label]').length).toBeGreaterThan(0);
    const icons = [...root.querySelectorAll('.btn-icon')];
    expect(icons.length).toBeGreaterThan(0);
    expect(icons.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);

    const sendBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('Send Feedback'))!;
    sendBtn.click();
    fixture.detectChanges();

    expect(openSpy).toHaveBeenCalledWith({
      route: '/settings',
      screenContext: 'Settings & Customization',
    });
    expect(feedback.isOpen()).toBe(true);
    expect(feedback.route()).toBe('/settings');
    expect(feedback.screenContext()).toBe('Settings & Customization');
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });

  it('provides feedback when clearing cache and copying share link', async () => {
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
  });

  it('shows Switch Account and requires confirmation before signing out when signed in', () => {
    const dialogProto = HTMLDialogElement.prototype as HTMLDialogElement & {
      showModal?: () => void;
      close?: () => void;
    };
    const origShowModal = dialogProto.showModal;
    const origClose = dialogProto.close;
    dialogProto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    dialogProto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };

    try {
      const auth = TestBed.inject(AuthService);
      auth.currentUser.set({
        id: 'u1',
        email: 'grace@example.com',
        displayName: 'Grace User',
      });
      const switchSpy = vi.spyOn(auth, 'switchAccount').mockReturnValue(true);
      const signOutSpy = vi.spyOn(auth, 'signOut').mockImplementation(() => {});

      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;

      const switchBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent?.includes('Switch Account'))!;
      expect(switchBtn).toBeDefined();
      switchBtn.click();
      expect(switchSpy).toHaveBeenCalledTimes(1);

      const signOutBtn = [...root.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent?.includes('Sign Out'))!;
      expect(signOutBtn).toBeDefined();
      signOutBtn.click();
      fixture.detectChanges();

      expect(signOutSpy).not.toHaveBeenCalled();
      const dialog = root.querySelector('dialog.ca-sheet-panel');
      expect(dialog).not.toBeNull();
      expect(dialog?.textContent).toContain('Sign out?');

      const cancelBtn = [...dialog!.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent?.trim() === 'Cancel')!;
      cancelBtn.click();
      fixture.detectChanges();
      expect(signOutSpy).not.toHaveBeenCalled();
      expect(root.querySelector('dialog.ca-sheet-panel')).toBeNull();

      signOutBtn.click();
      fixture.detectChanges();
      const confirmBtn = root.querySelector<HTMLButtonElement>('dialog.ca-sheet-panel .danger-btn button')!;
      confirmBtn.click();
      fixture.detectChanges();
      expect(signOutSpy).toHaveBeenCalledTimes(1);
      expect(root.querySelector('dialog.ca-sheet-panel')).toBeNull();
    } finally {
      dialogProto.showModal = origShowModal;
      dialogProto.close = origClose;
    }
  });

  it('shows Followed Channels count with links to /subscriptions and /channels', () => {
    const channels = TestBed.inject(ChannelService);
    fixture.detectChanges();
    channels.subscribedIds.set(['c1', 'c2', 'c3']);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Followed Channels');
    expect(root.textContent).toContain('3 channels followed');
    expect(root.querySelector('a[href="/subscriptions"]')).not.toBeNull();
    expect(root.querySelector('a[href="/channels"]')).not.toBeNull();

    channels.subscribedIds.set(['c1']);
    fixture.detectChanges();
    expect(root.textContent).toContain('1 channel followed');
  });

  it('labels the library default page as Library with matching Material icons on chips', () => {
    const prefs = TestBed.inject(ContentPreferencesService);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const group = root.querySelector('[role="group"][aria-labelledby="default-page-label"]')!;
    const buttons = [...group.querySelectorAll<HTMLButtonElement>('button')];

    expect(buttons.length).toBe(7);
    expect(buttons.every((b) => b.querySelector('.material-symbols-rounded') !== null)).toBe(true);

    const libraryBtn = buttons.find((b) => b.textContent?.includes('Library'));
    expect(libraryBtn).toBeDefined();
    expect(buttons.some((b) => b.textContent?.includes('Books'))).toBe(false);

    libraryBtn!.click();
    fixture.detectChanges();
    expect(prefs.defaultPage()).toBe('library');
  });

  it('renders all 13 accent color swatches', () => {
    fixture.detectChanges();
    const swatches = (fixture.nativeElement as HTMLElement).querySelectorAll('.swatch-row .swatch');
    expect(swatches.length).toBe(13);
  });
});
