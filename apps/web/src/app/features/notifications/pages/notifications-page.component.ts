import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { CaSwitchComponent } from '../../../shared/ui/inputs/ca-switch.component';
import {
  UserNotificationItem,
  formatRelativeTime,
} from '../models/notification.models';
import { NotificationsService } from '../services/notifications.service';

@Component({
  selector: 'app-notifications-page',
  standalone: true,
  imports: [RouterLink, CaSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="notifications-page">
      <header class="page-head">
        <div class="head-title-row">
          <h1 class="font-display">Notifications</h1>
          @if (service.unreadCount() > 0 && service.preferences().inAppBadges) {
            <span class="unread-badge" aria-label="Unread count">
              {{ service.unreadCount() }}
            </span>
          }
        </div>

        <div class="head-actions">
          @if (service.unreadCount() > 0) {
            <button
              type="button"
              class="text-btn"
              [disabled]="service.markingAll()"
              (click)="markAllRead()"
            >
              Mark all read
            </button>
          }
          @if (auth.isAuthenticated()) {
            <button
              type="button"
              class="icon-action-btn"
              aria-label="Refresh notifications"
              [disabled]="service.loading()"
              (click)="refresh()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
            </button>
          }
        </div>
      </header>

      @if (service.error()) {
        <div class="error-banner" role="alert">
          <span>{{ service.error() }}</span>
          <button type="button" class="retry-link" (click)="refresh()">Retry</button>
        </div>
      }

      <section class="panel" aria-label="Notification inbox">
        @if (!auth.isAuthenticated()) {
          <div class="empty-state">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">
              notifications_none
            </span>
            <h2>Sign in to see your notifications</h2>
            <p>
              Follow channels to get notified when new videos, articles, or audio
              series are published.
            </p>
            <a class="cta-link" routerLink="/settings">Go to Settings</a>
          </div>
        } @else if (service.loading() && service.items().length === 0) {
          <div class="empty-state" role="status" aria-live="polite">
            Loading notifications&hellip;
          </div>
        } @else if (service.items().length === 0) {
          <div class="empty-state">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">
              notifications_none
            </span>
            <h2>Your notifications live here</h2>
            <p>Follow channels to get notified when new videos are uploaded.</p>
          </div>
        } @else {
          <ul class="inbox-list">
            @for (item of service.items(); track item.videoId) {
              <li>
                <button
                  type="button"
                  class="inbox-item"
                  [class.unread]="!item.isRead"
                  (click)="openItem(item)"
                >
                  <span class="unread-dot-slot" aria-hidden="true">
                    @if (!item.isRead) {
                      <span class="unread-dot"></span>
                    }
                  </span>

                  <span class="item-avatar" aria-hidden="true">
                    @if (item.channelThumbnail) {
                      <img [src]="item.channelThumbnail" alt="" loading="lazy" />
                    } @else if (item.notice) {
                      <span class="material-symbols-rounded">
                        {{ item.notice.kind === 'article_added' ? 'article' : 'notifications' }}
                      </span>
                    } @else {
                      {{ item.channelName ? item.channelName[0].toUpperCase() : 'C' }}
                    }
                  </span>

                  <span class="item-copy">
                    <span class="item-title">
                      @if (item.notice) {
                        {{ item.notice.title }}
                      } @else {
                        {{ item.channelName }}: {{ item.title }}
                      }
                    </span>
                    @if (item.notice?.body) {
                      <span class="item-body">{{ item.notice?.body }}</span>
                    }
                    <span class="item-time">{{ formatTime(item.publishedAt) }}</span>
                  </span>

                  @if (item.thumbnail) {
                    <span class="item-thumb" aria-hidden="true">
                      <img [src]="item.thumbnail" alt="" loading="lazy" />
                      @if (item.duration && item.duration !== '0:00') {
                        <span class="duration-chip">{{ item.duration }}</span>
                      }
                    </span>
                  }
                </button>
              </li>
            }
          </ul>
        }
      </section>

      <section class="panel prefs-panel" aria-labelledby="prefs-heading">
        <div class="prefs-head">
          <div>
            <h2 id="prefs-heading">Web Notification Preferences</h2>
            <p class="prefs-note">
              Saved locally in this browser. Browser push notifications are not
              enabled yet.
            </p>
          </div>
          <button
            type="button"
            class="text-btn muted-btn"
            (click)="service.resetPreferences()"
          >
            Reset
          </button>
        </div>

        <div class="prefs-list">
          <ca-switch
            label="New video uploads"
            description="Show updates from channels you follow."
            [checked]="service.preferences().channelUploads"
            (changed)="service.updatePreferences({ channelUploads: $event })"
          />
          <ca-switch
            label="Articles, audio & channel notices"
            description="Show announcements when new library content is added."
            [checked]="service.preferences().contentNotices"
            (changed)="service.updatePreferences({ contentNotices: $event })"
          />
          <ca-switch
            label="Daily Word Feed reminders"
            description="Remember your preference for daily scripture reminders."
            [checked]="service.preferences().wordFeedReminders"
            (changed)="service.updatePreferences({ wordFeedReminders: $event })"
          />
          <ca-switch
            label="Unread badge indicators"
            description="Display unread counts inside the web app."
            [checked]="service.preferences().inAppBadges"
            (changed)="service.updatePreferences({ inAppBadges: $event })"
          />
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .notifications-page {
        width: 100%;
        max-width: 720px;
        margin: 0 auto;
        padding: var(--space-6) var(--space-4) var(--space-10);
        display: grid;
        gap: var(--space-5);
      }

      .page-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .head-title-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .head-title-row h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        line-height: 1.2;
        color: var(--on-surface);
      }

      .unread-badge {
        min-width: 24px;
        height: 24px;
        padding: 0 8px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-label-md);
        font-weight: 700;
      }

      .head-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .text-btn {
        min-height: 36px;
        padding: 0 12px;
        border: 0;
        border-radius: 10px;
        background: transparent;
        color: var(--accent);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
      }

      .text-btn.muted-btn {
        color: var(--on-surface-muted);
      }

      .text-btn:disabled,
      .icon-action-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .icon-action-btn {
        width: 36px;
        height: 36px;
        border: 1px solid var(--surface-border);
        border-radius: 999px;
        background: var(--surface);
        color: var(--on-surface);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .error-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 14px;
        border-radius: 12px;
        background: var(--error-soft);
        color: var(--error);
        font-size: var(--text-body-sm);
      }

      .retry-link {
        border: 0;
        background: transparent;
        color: var(--error);
        font-weight: 700;
        cursor: pointer;
        text-decoration: underline;
      }

      .panel {
        border: 1px solid var(--surface-border);
        border-radius: 16px;
        background: var(--surface);
        overflow: hidden;
      }

      .empty-state {
        display: grid;
        justify-items: center;
        gap: 10px;
        padding: var(--space-8) var(--space-4);
        text-align: center;
        color: var(--on-surface-muted);
      }

      .empty-state h2 {
        margin: 0;
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .empty-state p {
        margin: 0;
        max-width: 380px;
        font-size: var(--text-body-md);
        line-height: 1.45;
      }

      .empty-icon {
        font-size: 48px;
        color: var(--on-surface-muted);
      }

      .cta-link {
        display: inline-flex;
        align-items: center;
        min-height: 38px;
        padding: 0 16px;
        border-radius: 999px;
        background: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-label-lg);
        font-weight: 600;
        text-decoration: none;
      }

      .inbox-list {
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .inbox-list li + li {
        border-top: 1px solid var(--surface-border);
      }

      .inbox-item {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        padding: 12px 14px;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: start;
        cursor: pointer;
      }

      .inbox-item.unread {
        background: var(--accent-soft);
      }

      .inbox-item:hover {
        background: var(--surface-hover);
      }

      .inbox-item:focus-visible,
      .text-btn:focus-visible,
      .icon-action-btn:focus-visible,
      .cta-link:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: -2px;
      }

      .unread-dot-slot {
        width: 8px;
        padding-top: 14px;
        flex-shrink: 0;
      }

      .unread-dot {
        display: block;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--accent);
      }

      .item-avatar {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: var(--surface-variant);
        color: var(--on-surface);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        flex-shrink: 0;
        font-weight: 600;
        font-size: var(--text-title-sm);
      }

      .item-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .item-copy {
        flex: 1 1 auto;
        min-width: 0;
        display: grid;
        gap: 4px;
      }

      .item-title {
        color: var(--on-surface);
        font-size: var(--text-body-md);
        line-height: 1.4;
      }

      .inbox-item.unread .item-title {
        font-weight: 600;
      }

      .item-body {
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.4;
      }

      .item-time {
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
      }

      .item-thumb {
        position: relative;
        width: 96px;
        height: 54px;
        border-radius: 8px;
        overflow: hidden;
        background: var(--surface-variant);
        flex-shrink: 0;
      }

      .item-thumb img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .duration-chip {
        position: absolute;
        right: 4px;
        bottom: 4px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--scrim);
        color: var(--on-scrim);
        font-size: 10px;
        font-weight: 600;
      }

      .prefs-panel {
        padding: var(--space-4);
        display: grid;
        gap: var(--space-4);
      }

      .prefs-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }

      .prefs-head h2 {
        margin: 0;
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .prefs-note {
        margin: 4px 0 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.45;
      }

      .prefs-list {
        display: grid;
        gap: var(--space-3);
      }
    `,
  ],
})
export class NotificationsPageComponent implements OnInit {
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly service = inject(NotificationsService);

  ngOnInit(): void {
    void this.refresh();
  }

  refresh(): Promise<void> {
    return this.service.refresh();
  }

  markAllRead(): void {
    void this.service.markRead(undefined, true);
  }

  openItem(item: UserNotificationItem): void {
    void this.service.markRead(item.videoId);
    if (item.route && item.route.startsWith('/') && !item.route.startsWith('//')) {
      void this.router.navigateByUrl(item.route);
    }
  }

  formatTime(iso: string): string {
    return formatRelativeTime(iso);
  }
}
