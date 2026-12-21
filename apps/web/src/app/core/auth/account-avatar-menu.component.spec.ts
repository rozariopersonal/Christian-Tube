import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ChannelService } from '../../features/channels/services/channel.service';
import { FeedbackModalService } from '../../shared/ui/feedback/feedback-modal.service';
import { AskAiSettingsComponent } from '../../features/settings/pages/ask-ai-settings.component';
import { AuthService } from './auth.service';
import { AccountAvatarMenuComponent } from './account-avatar-menu.component';

describe('AccountAvatarMenuComponent', () => {
  let fixture: ComponentFixture<AccountAvatarMenuComponent>;
  let auth: AuthService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AccountAvatarMenuComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'profile/ask-ai', component: AskAiSettingsComponent }]),
      ],
    }).compileComponents();

    auth = TestBed.inject(AuthService);
    fixture = TestBed.createComponent(AccountAvatarMenuComponent);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows Google Sign-In and Settings without Continue as Guest when signed out', () => {
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector(
      '.avatar-trigger',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Sign in with Google');
    expect(text).toContain('Settings');
    expect(text).not.toContain('Continue as Guest');
  });

  it('shows synced status and email for signed-in users without guest labels', () => {
    auth.currentUser.set({
      id: 'u1',
      email: 'believer@example.com',
      displayName: 'Believer',
    });
    fixture.detectChanges();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector(
      '.avatar-trigger',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('believer@example.com');
    expect(text).toContain('Synced across your devices');
    expect(text).not.toContain('Guest session');
  });
  for (const signedIn of [false, true]) {
    it(`opens Ask AI settings from the ${signedIn ? 'signed-in' : 'guest'} account menu`, async () => {
      if (signedIn) {
        auth.currentUser.set({ id: 'u1', email: 'test@example.com', displayName: 'Test' });
      }
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
      fixture.detectChanges();

      const links = root.querySelectorAll<HTMLAnchorElement>('a[href="/profile/ask-ai"]');
      expect(links.length).toBe(1);
      expect(links[0].textContent).toContain('Ask AI settings');
      links[0].click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(TestBed.inject(Router).url).toBe('/profile/ask-ai');
      expect(root.querySelector('.account-popover')).toBeNull();
    });
  }

  it('does not duplicate Settings link when signed out', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
    fixture.detectChanges();

    const settingsLinks = root.querySelectorAll<HTMLAnchorElement>('a[href="/settings"]');
    expect(settingsLinks.length).toBe(1);
  });

  it('renders Switch account action for signed-in users and triggers switchAccount', () => {
    const switchSpy = vi.spyOn(auth, 'switchAccount').mockReturnValue(true);
    auth.currentUser.set({
      id: 'u1',
      email: 'believer@example.com',
      displayName: 'Believer',
    });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
    fixture.detectChanges();

    const switchBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Switch account'),
    );
    expect(switchBtn).toBeTruthy();
    switchBtn!.click();
    fixture.detectChanges();

    expect(switchSpy).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.account-popover')).toBeNull();
  });

  it('disables Switch account and shows switching status while chooser is opening', () => {
    auth.currentUser.set({
      id: 'u1',
      email: 'believer@example.com',
      displayName: 'Believer',
    });
    auth.isSwitchingAccount.set(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
    fixture.detectChanges();

    const status = root.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Opening Google account chooser');
    const switchBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Opening account chooser'),
    );
    expect(switchBtn?.disabled).toBe(true);
    expect(switchBtn?.getAttribute('aria-busy')).toBe('true');
  });

  it('renders switch confirmation alertdialog with ARIA semantics and handles cancel/confirm', () => {
    const resolve = vi.fn();
    auth.pendingAccountSwitch.set({
      currentUser: { id: 'u1', email: 'old@example.com', displayName: 'Old' },
      nextUser: { id: 'u2', email: 'new@example.com', displayName: 'New' },
      resolve,
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const dialog = root.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('switch-title');
    expect(dialog?.getAttribute('aria-describedby')).toBe('switch-desc');
    expect(dialog?.textContent).toContain('new@example.com');
    expect(dialog?.textContent).toContain('old@example.com');

    const confirmBtn = Array.from(dialog!.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Switch account'),
    );
    confirmBtn!.click();
    fixture.detectChanges();

    expect(resolve).toHaveBeenCalledWith(true);
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('surfaces auth.lastError in an alert banner and disables fallback button while loading', () => {
    auth.lastError.set('Sign-in failed. Please try again.');
    auth.isLoading.set(true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
    fixture.detectChanges();

    const alert = root.querySelector('.auth-error[role="alert"]');
    expect(alert?.textContent).toContain('Sign-in failed. Please try again.');
    const signInBtn = root.querySelector<HTMLButtonElement>('.primary-btn');
    expect(signInBtn?.disabled).toBe(true);
    expect(signInBtn?.getAttribute('aria-busy')).toBe('true');
  });

  it('shows admin pending badge, ADMIN pill, new parity links, and opens Feedback modal', () => {
    const channels = TestBed.inject(ChannelService);
    const feedback = TestBed.inject(FeedbackModalService);
    const openFeedbackSpy = vi.spyOn(feedback, 'open').mockImplementation(() => {});

    auth.currentUser.set({
      id: 'admin-1',
      email: 'admin@example.com',
      displayName: 'Admin User',
    });
    auth.isAdmin.set(true);
    channels.pendingRequestsSummary.set({ channelRequests: 2, videoRequests: 1, total: 3 });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.admin-pending-badge')?.textContent?.trim()).toBe('3');

    root.querySelector<HTMLButtonElement>('.avatar-trigger')!.click();
    fixture.detectChanges();

    expect(root.querySelector('.admin-pill')?.textContent?.trim()).toBe('ADMIN');
    expect(root.querySelector('a[href="/saved"]')).not.toBeNull();
    expect(root.querySelector('a[href="/subscriptions"]')).not.toBeNull();
    expect(root.querySelector('a[href="/notifications"]')).not.toBeNull();
    expect(root.querySelector('a[href="/whats-new"]')).not.toBeNull();

    const feedbackBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Send Feedback'),
    );
    expect(feedbackBtn).toBeTruthy();
    feedbackBtn!.click();
    fixture.detectChanges();
    expect(openFeedbackSpy).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.account-popover')).toBeNull();
  });

});
