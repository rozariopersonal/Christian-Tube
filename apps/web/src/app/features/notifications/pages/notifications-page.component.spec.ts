import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { NotificationsPageComponent } from './notifications-page.component';
import { NotificationsService } from '../services/notifications.service';

describe('NotificationsPageComponent', () => {
  let isAuthenticated: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    localStorage.clear();
    isAuthenticated = signal(false);
    await TestBed.configureTestingModule({
      imports: [NotificationsPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated,
            currentUser: signal(null),
            sessionExpired: signal(false),
            sessionNeedsSignIn: signal(false),
            canSync: signal(false),
            renderGoogleButton: () => false,
          },
        },
      ],
    }).compileComponents();
  });

  it('shows signed-out empty state and local web preferences switches', () => {
    isAuthenticated.set(false);

    const fixture = TestBed.createComponent(NotificationsPageComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sign in to see your notifications');
    expect(el.querySelector('app-google-sign-in-button')).not.toBeNull();
    expect(el.textContent).toContain('Web Notification Preferences');
    expect(el.querySelectorAll('button[role="switch"]').length).toBe(4);
  });

  it('renders inbox items, marks all read, and navigates on click', async () => {
    const api = TestBed.inject(ApiService);
    const router = TestBed.inject(Router);
    const service = TestBed.inject(NotificationsService);
    isAuthenticated.set(true);

    vi.spyOn(api, 'get').mockImplementation((path: string) => {
      if (path === '/api/notifications') {
        return of({
          items: [
            {
              videoId: 'abc123',
              title: 'Sermon on Hope',
              channelName: 'Faith Church',
              publishedAt: new Date().toISOString(),
              duration: '42:10',
            },
          ],
        });
      }
      return of([]);
    });
    vi.spyOn(api, 'post').mockReturnValue(of({ ok: true }));
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const fixture = TestBed.createComponent(NotificationsPageComponent);
    fixture.detectChanges();
    await fixture.componentInstance.refresh();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Faith Church: Sermon on Hope');
    expect(service.unreadCount()).toBe(1);
    expect(el.querySelector('.unread-badge')?.getAttribute('aria-label')).toBe(
      '1 unread notifications',
    );

    const itemBtn = el.querySelector('.inbox-item') as HTMLButtonElement | null;
    expect(itemBtn).toBeTruthy();

    const videoLibrary = TestBed.inject(VideoLibraryService);
    const watchLaterBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('.quick-action-btn')).find(
      (b) => b.textContent?.includes('Save to Watch Later'),
    );
    expect(watchLaterBtn).toBeTruthy();
    watchLaterBtn!.click();
    fixture.detectChanges();
    expect(videoLibrary.isWatchLater('abc123')).toBe(true);
    expect(watchLaterBtn!.textContent).toContain('Saved');

    itemBtn?.click();
    fixture.detectChanges();

    expect(navSpy).toHaveBeenCalledWith('/watch/abc123');
    expect(service.unreadCount()).toBe(0);
  });

  it('toggles local preference switch and persists it', () => {
    const service = TestBed.inject(NotificationsService);
    const fixture = TestBed.createComponent(NotificationsPageComponent);
    fixture.detectChanges();

    const switches = fixture.nativeElement.querySelectorAll(
      'button[role="switch"]',
    ) as NodeListOf<HTMLButtonElement>;
    expect(service.preferences().wordFeedReminders).toBe(false);
    switches[2].click();
    fixture.detectChanges();
    expect(service.preferences().wordFeedReminders).toBe(true);
  });
});
