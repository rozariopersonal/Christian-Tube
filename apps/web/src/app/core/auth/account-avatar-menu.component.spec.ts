import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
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

});
