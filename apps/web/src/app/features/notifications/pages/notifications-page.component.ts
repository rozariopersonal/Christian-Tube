import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { GoogleSignInButtonComponent } from '../../../core/auth/google-sign-in-button.component';
import { Video } from '../../videos/models/video.model';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { CaSwitchComponent } from '../../../shared/ui/inputs/ca-switch.component';
import {
  UserNotificationItem,
  formatRelativeTime,
} from '../models/notification.models';
import { NotificationsService } from '../services/notifications.service';

@Component({
  selector: 'app-notifications-page',
  standalone: true,
  imports: [RouterLink, CaSwitchComponent, GoogleSignInButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="notifications-page">
      <header class="page-head">
        <div class="head-title-row">
          <h1 class="font-display">Notifications</h1>
          @if (service.unreadCount() > 0 && service.preferences().inAppBadges) {
            <span class="unread-badge" [attr.aria-label]="service.unreadCount() + ' unread notifications'">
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
              [attr.aria-busy]="service.markingAll()"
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
              [attr.aria-busy]="service.loading()"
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
            <div class="empty-ctas">
              <app-google-sign-in-button />
              <a class="cta-secondary" routerLink="/settings">Go to Settings</a>
            </div>
          </div>
        } @else if (service.loading() && service.items().length === 0) {
          <div class="empty-state" role="status" aria-live="polite" aria-busy="true">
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
              <li class="inbox-row" [class.unread]="!item.isRead">
                <button
                  type="button"
                  class="inbox-item"
                  (click)="openItem(item)"
                >
                  <span class="unread-dot-slot" aria-hidden="true">
                    @if (!item.isRead) {
                      <span class="unread-dot"></span>
                    }
                  </span>

                  <span class="item-avatar" aria-hidden="true">
                    @if (item.channelThumbnail) {
                      <img [src]="item.channelThumbnail" alt="" loading="lazy" (error)="$any($event.target).style.display='none'" />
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
                      <img [src]="item.thumbnail" alt="" loading="lazy" (error)="$any($event.target).style.display='none'" />
                      @if (item.duration && item.duration !== '0:00') {
                        <span class="duration-chip">{{ item.duration }}</span>
                      }
                    </span>
                  }
                </button>
                @if (isVideoItem(item)) {
                  <div class="row-actions">
                    <button
                      type="button"
                      class="quick-action-btn primary"
                      (click)="openItem(item)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                      <span>Play now</span>
                    </button>
                    <button
                      type="button"
                      class="quick-action-btn"
                      [class.saved]="isInWatchLater(item.videoId)"
                      [attr.aria-pressed]="isInWatchLater(item.videoId)"
                      (click)="toggleWatchLater(item)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">
                        {{ isInWatchLater(item.videoId) ? 'check' : 'watch_later' }}
                      </span>
                      <span>{{ isInWatchLater(item.videoId) ? 'Saved' : 'Save to Watch Later' }}</span>
                    </button>
                  </div>
                }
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
        min-width: 0;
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
        min-width: 0;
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
        padding: 0 var(--space-2);
        border-radius: var(--radius-pill);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--accent-text);
        color: var(--on-accent);
        font-size: var(--text-label-md);
        font-weight: 700;
      }

      .head-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .text-btn {
        min-height: 36px;
        padding: 0 var(--space-3);
        border: 0;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--accent-text);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .text-btn:active:not(:disabled) {
        background: var(--surface-border);
      }

      @media (hover: hover) {
        .text-btn:hover:not(:disabled) {
          background: var(--surface-hover);
        }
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
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--on-surface);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .icon-action-btn:active:not(:disabled) {
        background: var(--surface-border);
      }

      @media (hover: hover) {
        .icon-action-btn:hover:not(:disabled) {
          background: var(--surface-hover);
          border-color: color-mix(in srgb, var(--accent) 40%, var(--surface-border));
        }
      }

      .error-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: 10px 14px;
        border: 1px solid color-mix(in srgb, var(--error) 30%, transparent);
        border-radius: var(--radius-md);
        background: var(--error-soft);
        color: var(--error);
        font-size: var(--text-body-sm);
        overflow-wrap: anywhere;
      }

      .retry-link {
        border: 0;
        border-radius: var(--radius-xs);
        padding: 2px 6px;
        background: transparent;
        color: var(--error);
        font-weight: 700;
        cursor: pointer;
        text-decoration: underline;
      }

      .panel {
        min-width: 0;
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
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

      .empty-ctas {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }

      .cta-secondary {
        display: inline-flex;
        align-items: center;
        min-height: 36px;
        padding: 0 var(--space-4);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-label-lg);
        font-weight: 600;
        text-decoration: none;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .cta-secondary:active {
        background: var(--surface-border);
      }

      @media (hover: hover) {
        .cta-secondary:hover {
          background: var(--surface-hover);
        }
      }

      .inbox-list {
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .inbox-list li + li {
        border-top: 1px solid var(--surface-border);
      }

      .inbox-row.unread {
        background: var(--accent-soft);
      }

      .inbox-item {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        padding: var(--space-3) 14px;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: start;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .row-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        padding: 0 14px var(--space-3) 78px;
      }

      .quick-action-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        min-height: 32px;
        padding: 0 var(--space-3);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .quick-action-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .quick-action-btn.primary {
        background: var(--accent-text);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .quick-action-btn.saved {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .quick-action-btn:hover {
          background: var(--surface-hover);
        }

        .quick-action-btn.primary:hover {
          background: var(--accent-hover);
          border-color: var(--accent-hover);
        }
      }

      .inbox-item:active {
        background: var(--surface-border);
      }

      @media (hover: hover) {
        .inbox-item:hover {
          background: var(--surface-hover);
        }
      }

      .inbox-item:focus-visible,
      .text-btn:focus-visible,
      .icon-action-btn:focus-visible,
      .cta-secondary:focus-visible,
      .quick-action-btn:focus-visible,
      .retry-link:focus-visible {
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
        border-radius: var(--radius-pill);
        background: var(--accent);
      }

      .item-avatar {
        width: 36px;
        height: 36px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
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
        gap: var(--space-1);
      }

      .item-title {
        color: var(--on-surface);
        font-size: var(--text-body-md);
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .inbox-row.unread .item-title {
        font-weight: 600;
      }

      .item-body {
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.4;
        overflow-wrap: anywhere;
      }

      .item-time {
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
      }

      .item-thumb {
        position: relative;
        width: 96px;
        height: 54px;
        border-radius: var(--radius-sm);
        overflow: hidden;
        background: var(--surface-variant);
        border: 1px solid var(--surface-border);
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
        border-radius: var(--radius-xs);
        background: var(--scrim);
        color: var(--on-scrim);
        font-size: var(--text-label-sm);
        font-weight: 600;
      }

      .prefs-panel {
        padding: var(--space-4);
        display: grid;
        gap: var(--space-3);
      }

      .prefs-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .prefs-head > div {
        min-width: 0;
        flex: 1 1 200px;
      }

      .prefs-head h2 {
        margin: 0;
        font-size: var(--text-title-sm);
        font-weight: 700;
        letter-spacing: 0.01em;
        color: var(--accent-text);
      }

      .prefs-note {
        margin: 4px 0 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.45;
      }

      .prefs-list {
        display: grid;
        border-top: 1px solid var(--surface-border);
      }

      .prefs-list ca-switch {
        padding-block: var(--space-2);
      }

      .prefs-list ca-switch + ca-switch {
        border-top: 1px solid var(--surface-border);
      }

      @media (max-width: 420px) {
        .item-thumb {
          width: 76px;
          height: 43px;
        }
      }

      @media (pointer: coarse) {
        .text-btn,
        .cta-secondary,
        .quick-action-btn,
        .retry-link,
        .inbox-item {
          min-height: 44px;
        }

        .icon-action-btn {
          width: 44px;
          height: 44px;
        }
      }
    `,
  ],
})
export class NotificationsPageComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly videoLibrary = inject(VideoLibraryService);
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

  isVideoItem(item: UserNotificationItem): boolean {
    return !item.notice && item.mediaKind !== 'NOTICE' && Boolean(item.route);
  }

  isInWatchLater(videoId: string): boolean {
    return this.videoLibrary.isWatchLater(videoId);
  }

  toggleWatchLater(item: UserNotificationItem): void {
    const video: Video = {
      id: item.videoId,
      title: item.title,
      channelId: item.channelId ?? '',
      channelTitle: item.channelName,
      thumbnailUrl: item.thumbnail ?? '',
      duration: item.duration ?? undefined,
      publishedAt: item.publishedAt,
      viewCount: 0,
      isLive: false,
      type: item.type,
      mediaKind: item.mediaKind,
      channelAvatarUrl: item.channelThumbnail ?? undefined,
    };
    this.videoLibrary.toggleWatchLater(video);
  }

  formatTime(iso: string): string {
    return formatRelativeTime(iso);
  }
}
