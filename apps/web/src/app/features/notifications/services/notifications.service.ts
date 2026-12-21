import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/api/api.service';
import { AuthService } from '../../../core/auth/auth.service';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NotificationPreferences,
  UserNotificationItem,
  notificationFromNotice,
  parseContentNotice,
  parseNotificationItem,
} from '../models/notification.models';

export const NOTIFICATION_PREFERENCES_KEY = 'web_notification_preferences_v1';
export const NOTIFICATION_READ_IDS_KEY = 'web_notification_read_ids_v1';

interface NotificationsApiResponse {
  items?: unknown[];
}

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  private readonly rawItems = signal<readonly UserNotificationItem[]>([]);
  private readonly readIds = signal<ReadonlySet<string>>(this.readLocalReadIds());

  readonly loading = signal<boolean>(false);
  readonly markingAll = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly preferences = signal<NotificationPreferences>(this.readPreferences());

  readonly items = computed<readonly UserNotificationItem[]>(() => {
    const read = this.readIds();
    return this.rawItems().map((item) => ({
      ...item,
      isRead: item.isRead || read.has(item.videoId),
    }));
  });

  readonly unreadCount = computed<number>(
    () => this.items().filter((item) => !item.isRead).length,
  );

  async refresh(limit = 40): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      this.rawItems.set([]);
      this.error.set(null);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    try {
      const [feedResult, noticesResult] = await Promise.allSettled([
        firstValueFrom(
          this.api.get<NotificationsApiResponse>('/api/notifications', {
            limit: Math.min(Math.max(limit, 1), 60),
            includeReadState: 'false',
          }),
        ),
        firstValueFrom(this.api.get<unknown[]>('/notifications/notices')),
      ]);

      const merged = new Map<string, UserNotificationItem>();

      if (feedResult.status === 'fulfilled' && Array.isArray(feedResult.value?.items)) {
        for (const entry of feedResult.value.items) {
          const parsed = parseNotificationItem(entry);
          if (parsed) merged.set(parsed.videoId, parsed);
        }
      }

      if (noticesResult.status === 'fulfilled' && Array.isArray(noticesResult.value)) {
        for (const entry of noticesResult.value) {
          const notice = parseContentNotice(entry);
          if (notice) {
            const item = notificationFromNotice(notice);
            merged.set(item.videoId, item);
          }
        }
      }

      if (feedResult.status === 'rejected' && noticesResult.status === 'rejected') {
        this.error.set('Could not refresh notifications. Please try again.');
      } else {
        const sorted = Array.from(merged.values()).sort(
          (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
        );
        this.rawItems.set(sorted);
      }
    } finally {
      this.loading.set(false);
    }
  }

  async markRead(videoId?: string, markAll = false): Promise<void> {
    const ids = markAll
      ? this.items().map((item) => item.videoId)
      : videoId && videoId.trim()
        ? [videoId.trim()]
        : [];
    if (ids.length === 0) return;

    if (markAll) this.markingAll.set(true);
    try {
      const next = new Set(this.readIds());
      for (const id of ids) next.add(id);
      this.readIds.set(next);
      this.writeLocalReadIds(next);

      if (this.auth.isAuthenticated()) {
        await firstValueFrom(
          this.api.post('/api/notifications/read', markAll ? { markAll: true } : { videoId }),
        ).catch(() => null);
      }
    } finally {
      if (markAll) this.markingAll.set(false);
    }
  }

  updatePreferences(patch: Partial<NotificationPreferences>): void {
    const next: NotificationPreferences = {
      ...this.preferences(),
      ...patch,
    };
    this.preferences.set(next);
    this.writePreferences(next);
  }

  resetPreferences(): void {
    this.preferences.set(DEFAULT_NOTIFICATION_PREFERENCES);
    this.writePreferences(DEFAULT_NOTIFICATION_PREFERENCES);
  }

  private readPreferences(): NotificationPreferences {
    try {
      const raw = localStorage.getItem(NOTIFICATION_PREFERENCES_KEY);
      if (!raw) return DEFAULT_NOTIFICATION_PREFERENCES;
      const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
      return {
        channelUploads:
          typeof parsed.channelUploads === 'boolean'
            ? parsed.channelUploads
            : DEFAULT_NOTIFICATION_PREFERENCES.channelUploads,
        contentNotices:
          typeof parsed.contentNotices === 'boolean'
            ? parsed.contentNotices
            : DEFAULT_NOTIFICATION_PREFERENCES.contentNotices,
        wordFeedReminders:
          typeof parsed.wordFeedReminders === 'boolean'
            ? parsed.wordFeedReminders
            : DEFAULT_NOTIFICATION_PREFERENCES.wordFeedReminders,
        inAppBadges:
          typeof parsed.inAppBadges === 'boolean'
            ? parsed.inAppBadges
            : DEFAULT_NOTIFICATION_PREFERENCES.inAppBadges,
      };
    } catch {
      return DEFAULT_NOTIFICATION_PREFERENCES;
    }
  }

  private writePreferences(prefs: NotificationPreferences): void {
    try {
      localStorage.setItem(NOTIFICATION_PREFERENCES_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }

  private readLocalReadIds(): ReadonlySet<string> {
    try {
      const raw = localStorage.getItem(NOTIFICATION_READ_IDS_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0))
        : new Set();
    } catch {
      return new Set();
    }
  }

  private writeLocalReadIds(ids: ReadonlySet<string>): void {
    try {
      const trimmed = Array.from(ids).slice(-500);
      localStorage.setItem(NOTIFICATION_READ_IDS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
  }
}
