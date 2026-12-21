import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';
import {
  formatRelativeTime,
  notificationFromNotice,
  parseContentNotice,
} from '../models/notification.models';
import {
  NOTIFICATION_PREFERENCES_KEY,
  NOTIFICATION_READ_IDS_KEY,
  NotificationsService,
} from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let api: ApiService;
  let isAuthenticated: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    localStorage.clear();
    isAuthenticated = signal(false);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAuthenticated } },
      ],
    });
    api = TestBed.inject(ApiService);
    service = TestBed.inject(NotificationsService);
  });

  it('formats relative timestamps consistently', () => {
    const now = Date.parse('2026-06-01T12:00:00Z');
    expect(formatRelativeTime('2026-06-01T11:59:40Z', now)).toBe('Just now');
    expect(formatRelativeTime('2026-06-01T11:45:00Z', now)).toBe('15m ago');
    expect(formatRelativeTime('2026-06-01T09:00:00Z', now)).toBe('3h ago');
    expect(formatRelativeTime('2026-05-30T12:00:00Z', now)).toBe('2d ago');
    expect(formatRelativeTime('2026-05-18T12:00:00Z', now)).toBe('2w ago');
  });

  it('skips network fetch when signed out', async () => {
    isAuthenticated.set(false);
    const getSpy = vi.spyOn(api, 'get');

    await service.refresh();
    expect(getSpy).not.toHaveBeenCalled();
    expect(service.items().length).toBe(0);
    expect(service.error()).toBeNull();
  });

  it('merges feed items and content notices sorted newest first', async () => {
    isAuthenticated.set(true);
    vi.spyOn(api, 'get').mockImplementation((path: string) => {
      if (path === '/api/notifications') {
        return of({
          items: [
            {
              videoId: 'vid-1',
              title: 'Morning Devotional',
              channelName: 'Grace Channel',
              publishedAt: '2026-06-01T10:00:00Z',
              duration: '12:30',
            },
          ],
        });
      }
      if (path === '/notifications/notices') {
        return of([
          {
            schemaVersion: 1,
            noticeId: 'art-1',
            kind: 'article_added',
            title: 'New Article Published',
            body: 'Read the latest study.',
            publishedAt: '2026-06-01T11:00:00Z',
          },
        ]);
      }
      return of([]);
    });

    await service.refresh();
    expect(service.items().length).toBe(2);
    expect(service.items()[0].videoId).toBe('notice:art-1');
    expect(service.items()[1].videoId).toBe('vid-1');
    expect(service.unreadCount()).toBe(2);
  });

  it('persists mark-read state locally and posts to backend when authenticated', async () => {
    isAuthenticated.set(true);
    vi.spyOn(api, 'get').mockImplementation((path: string) => {
      if (path === '/api/notifications') {
        return of({
          items: [
            {
              videoId: 'vid-1',
              title: 'Morning Devotional',
              channelName: 'Grace Channel',
              publishedAt: '2026-06-01T10:00:00Z',
            },
          ],
        });
      }
      return of([]);
    });
    const postSpy = vi.spyOn(api, 'post').mockReturnValue(of({ ok: true }));

    await service.refresh();
    await service.markRead('vid-1');

    expect(service.unreadCount()).toBe(0);
    expect(postSpy).toHaveBeenCalledWith('/api/notifications/read', { videoId: 'vid-1' });
    expect(localStorage.getItem(NOTIFICATION_READ_IDS_KEY)).toContain('vid-1');
  });

  it('surfaces error banner when both feed and notices requests fail', async () => {
    isAuthenticated.set(true);
    vi.spyOn(api, 'get').mockReturnValue(throwError(() => new Error('network error')));

    await service.refresh();
    expect(service.error()).toBeTruthy();
  });

  it('updates and resets local web preferences', () => {
    service.updatePreferences({ wordFeedReminders: true, inAppBadges: false });
    expect(service.preferences().wordFeedReminders).toBe(true);
    expect(service.preferences().inAppBadges).toBe(false);
    expect(localStorage.getItem(NOTIFICATION_PREFERENCES_KEY)).toContain('"wordFeedReminders":true');

    service.resetPreferences();
    expect(service.preferences().wordFeedReminders).toBe(false);
    expect(service.preferences().inAppBadges).toBe(true);
  });

  it('parses article and audio content notice targets and routes to specific items with fallbacks', () => {
    const articleNotice = parseContentNotice({
      schemaVersion: 1,
      noticeId: 'n-art-1',
      kind: 'article_added',
      title: 'New Article',
      body: 'Read now',
      publishedAt: '2026-06-01T11:00:00Z',
      articleId: 'grace-101',
      language: 'ta',
    });
    expect(articleNotice?.article).toEqual({
      id: 'grace-101',
      language: 'ta',
      revision: null,
    });
    expect(notificationFromNotice(articleNotice!).route).toBe('/article/grace-101?lang=ta');

    const articleFallback = parseContentNotice({
      schemaVersion: 1,
      noticeId: 'n-art-2',
      kind: 'article_added',
      title: 'New Article',
      body: 'Read now',
      publishedAt: '2026-06-01T11:00:00Z',
    });
    expect(articleFallback?.article).toBeNull();
    expect(notificationFromNotice(articleFallback!).route).toBe('/articles');

    const audioNotice = parseContentNotice({
      schemaVersion: 1,
      noticeId: 'n-aud-1',
      kind: 'audio_added',
      title: 'New Audio Series',
      body: 'Listen now',
      publishedAt: '2026-06-01T11:00:00Z',
      seriesId: 'sermon-series-1',
      trackId: 'track-02',
    });
    expect(audioNotice?.audio).toEqual({
      seriesId: 'sermon-series-1',
      trackId: 'track-02',
      revision: null,
    });
    expect(notificationFromNotice(audioNotice!).route).toBe('/audio/series/sermon-series-1');

    const audioFallback = parseContentNotice({
      schemaVersion: 1,
      noticeId: 'n-aud-2',
      kind: 'audio_added',
      title: 'New Audio',
      body: 'Listen now',
      publishedAt: '2026-06-01T11:00:00Z',
      seriesId: '../bad',
    });
    expect(audioFallback?.audio).toBeNull();
    expect(notificationFromNotice(audioFallback!).route).toBe('/audio');
  });
});
