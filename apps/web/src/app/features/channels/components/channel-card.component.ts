import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { Channel, channelLanguageCodes } from '../models/channel.model';

@Component({
  selector: 'app-channel-card',
  standalone: true,
  imports: [RouterLink, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="channel-card">
      <a
        [routerLink]="['/channels', channel().id]"
        class="banner-stack"
        [attr.aria-label]="channel().title"
      >
        @if (showBanner()) {
          <img
            class="banner"
            [src]="channel().bannerUrl"
            alt=""
            loading="lazy"
            (error)="onBannerError(channel().bannerUrl)"
          />
        } @else {
          <div class="banner fallback" aria-hidden="true"></div>
        }
        <div class="banner-scrim" aria-hidden="true"></div>
        <div class="overlapping-avatar" aria-hidden="true">
          @if (showAvatar()) {
            <img
              class="avatar"
              [src]="channel().avatarUrl"
              alt=""
              loading="lazy"
              (error)="onAvatarError(channel().avatarUrl)"
            />
          } @else {
            <span class="avatar fallback">
              {{ channel().title.slice(0, 1).toUpperCase() }}
            </span>
          }
        </div>
      </a>

      <div class="card-body">
        <a
          [routerLink]="['/channels', channel().id]"
          class="compact-avatar-link"
          [attr.aria-label]="channel().title"
          tabindex="-1"
        >
          @if (showAvatar()) {
            <img
              class="avatar compact-avatar"
              [src]="channel().avatarUrl"
              [alt]="channel().title"
              loading="lazy"
              (error)="onAvatarError(channel().avatarUrl)"
            />
          } @else {
            <span class="avatar fallback compact-avatar" aria-hidden="true">
              {{ channel().title.slice(0, 1).toUpperCase() }}
            </span>
          }
        </a>

        <div class="card-info">
          <a [routerLink]="['/channels', channel().id]" class="title-link">
            <h2 class="ch-title">{{ channel().title }}</h2>
          </a>

          <p class="ch-meta">
            @if (channel().subscriberCount > 0) {
              <span>{{ formatCount(channel().subscriberCount) }} followers · </span>
            }
            <span>{{ channel().videoCount }} {{ channel().videoCount === 1 ? 'video' : 'videos' }}</span>
            @for (code of languageCodes(); track code) {
              <span class="lang-tag">{{ code.toUpperCase() }}</span>
            }
            @if (!channel().isActive) {
              <span class="suspended-badge">Suspended</span>
            }
          </p>

          @if (channel().description) {
            <p class="ch-desc">{{ channel().description }}</p>
          }
        </div>

        <div class="card-footer">
          <div class="primary-actions">
            <ca-button
              class="follow-btn"
              [class.active]="!channel().isSubscribed"
              [variant]="channel().isSubscribed ? 'outlined' : 'filled'"
              size="sm"
              [leadingIcon]="channel().isSubscribed ? 'check' : 'add'"
              [attr.data-subscribed]="channel().isSubscribed ? 'true' : 'false'"
              (clicked)="subscribeToggled.emit(channel().id)"
            >
              {{ channel().isSubscribed ? 'Following' : 'Follow' }}
            </ca-button>
            <button
              type="button"
              class="fav-btn"
              [class.active]="isFavourite()"
              [attr.aria-label]="isFavourite() ? 'Remove from favourites' : 'Add to favourites'"
              [attr.aria-pressed]="isFavourite()"
              [title]="isFavourite() ? 'Remove from favourites' : 'Add to favourites'"
              (click)="favouriteToggled.emit(channel().id)"
            >
              <span class="material-symbols-rounded fav-icon" aria-hidden="true">{{ isFavourite() ? 'favorite' : 'favorite_border' }}</span>
            </button>
          </div>

          @if (isAdmin()) {
            <div class="admin-actions">
              <ca-button
                variant="outlined"
                size="sm"
                [ariaLabel]="(channel().isActive ? 'Suspend ' : 'Activate ') + channel().title"
                (clicked)="suspendToggled.emit(channel())"
              >
                {{ channel().isActive ? 'Suspend' : 'Activate' }}
              </ca-button>
              <ca-button
                variant="danger"
                size="sm"
                [ariaLabel]="'Delete ' + channel().title"
                (clicked)="deleteRequested.emit(channel())"
              >
                Delete
              </ca-button>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .channel-card {
        position: relative;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        overflow: hidden;
        display: flex;
        flex-direction: column;
        height: 100%;
        min-width: 0;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .channel-card:hover {
          border-color: var(--surface-border-strong);
        }

        .fav-btn:hover:not(:disabled) {
          color: var(--favourite);
          border-color: color-mix(in srgb, var(--favourite) 40%, var(--surface-border));
          background-color: var(--favourite-soft);
        }

        .danger-chip:hover:not(:disabled) {
          background-color: var(--error-soft);
        }
      }

      .banner-stack {
        position: relative;
        height: 80px;
        display: block;
        background-color: var(--surface-variant);
      }
.banner-stack:focus-visible,
.title-link:focus-visible,
.follow-btn:focus-visible,
.fav-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .title-link {
        display: block;
        border-radius: var(--radius-xs);
        min-width: 0;
      }

      .compact-avatar-link {
        display: none;
        flex-shrink: 0;
        border-radius: var(--radius-pill);
      }

      .compact-avatar {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
      }

      .card-info {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        flex: 1;
      }

      .banner {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .banner.fallback {
        background: linear-gradient(135deg, var(--accent-soft), var(--surface-variant));
      }

      .banner-scrim {
        position: absolute;
        inset: 0;
        background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--scrim) 30%, transparent));
      }

      .overlapping-avatar {
        position: absolute;
        left: 16px;
        bottom: -20px;
        width: 52px;
        height: 52px;
        border-radius: var(--radius-pill);
        border: 3px solid var(--surface);
        background-color: var(--surface);
        overflow: hidden;
      }

      .avatar {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .avatar.fallback {
        display: grid;
        place-items: center;
        font-weight: 700;
        font-size: 18px;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .card-body {
        padding: 26px 16px 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        flex: 1;
      }

      .ch-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ch-meta {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
      }

      .lang-tag {
        padding: 1px 6px;
        border-radius: var(--radius-xs);
        background-color: var(--surface-variant);
        font-size: 11px;
        font-weight: 600;
      }

      .ch-desc {
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .card-footer {
        margin-top: auto;
        padding-top: 8px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .primary-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .follow-btn {
        min-height: 34px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
      }

      .follow-btn.active {
        background-color: var(--accent-text);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .follow-icon {
        font-size: 16px;
      }

      .fav-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        padding: 0;
        transition:
          color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }
.follow-btn:active:not(:disabled),
.fav-btn:active:not(:disabled) {
        transform: scale(0.97);
      }
.follow-btn:disabled,
.fav-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .fav-btn.active {
        color: var(--favourite);
        border-color: color-mix(in srgb, var(--favourite) 45%, transparent);
        background-color: var(--favourite-soft);
      }

      .fav-icon {
        font-size: 18px;
      }

      .fav-btn.active .fav-icon {
        font-variation-settings: 'FILL' 1;
      }

      .admin-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .danger-chip {
        color: var(--error);
        border-color: color-mix(in srgb, var(--error) 45%, transparent);
      }

      .suspended-badge {
        position: absolute;
        top: 10px;
        right: 10px;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: 11px;
        font-weight: 700;
        line-height: 1.4;
      }

      @media (max-width: 599px) {
        .channel-card {
          border-radius: var(--radius-md);
        }

        .banner-stack,
        .ch-desc {
          display: none;
        }

        .compact-avatar-link {
          display: block;
        }

        .card-body {
          padding: 12px;
          flex-direction: row;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }

        .card-info {
          gap: 2px;
        }

        .ch-title {
          font-size: 15px;
        }

        .suspended-badge {
          position: static;
          padding: 1px 6px;
          font-size: 10px;
        }

        .card-footer {
          margin-top: 0;
          padding-top: 0;
          flex-shrink: 0;
        }
      }
    `,
  ],
})
export class ChannelCardComponent {
  readonly channel = input.required<Channel>();
  readonly isAdmin = input<boolean>(false);
  readonly isFavourite = input<boolean>(false);
  readonly subscribeToggled = output<string>();
  readonly favouriteToggled = output<string>();
  readonly suspendToggled = output<Channel>();
  readonly deleteRequested = output<Channel>();

  readonly languageCodes = computed(() => channelLanguageCodes(this.channel()));
  private readonly failedBannerUrl = signal<string | null>(null);
  private readonly failedAvatarUrl = signal<string | null>(null);

  readonly showBanner = computed(() => {
    const url = this.channel().bannerUrl;
    return Boolean(url) && this.failedBannerUrl() !== url;
  });

  readonly showAvatar = computed(() => {
    const url = this.channel().avatarUrl;
    return Boolean(url) && this.failedAvatarUrl() !== url;
  });

  onBannerError(url?: string): void {
    if (url) this.failedBannerUrl.set(url);
  }

  onAvatarError(url?: string): void {
    if (url) this.failedAvatarUrl.set(url);
  }

  formatCount(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  }
}
