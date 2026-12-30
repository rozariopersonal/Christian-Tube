import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { UserSyncService } from '../../core/services/user-sync.service';
import {
  Video,
  formatTimeAgo,
  formatViewCount,
} from '../../features/videos/models/video.model';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { WatchQueueService } from '../../features/videos/services/watch-queue.service';
import { SaveToPlaylistModalService } from './save-to-playlist-modal.service';
import { CaToastService } from './feedback/ca-toast.service';
import { CaAvatarComponent } from './primitives/ca-avatar.component';
import { CaBadgeComponent } from './primitives/ca-badge.component';
import { VideoWatchedOverlaysComponent } from './video-watched-overlays.component';

@Component({
  selector: 'app-video-card',
  standalone: true,
  imports: [RouterLink, VideoWatchedOverlaysComponent, CaAvatarComponent, CaBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="video-card" (mouseleave)="dismissActionsOnPointerExit($event)">
      <a class="thumb-wrap" [routerLink]="['/watch', video().id]">
        <img
          class="thumb"
          [src]="video().thumbnailUrl"
          [alt]="video().title"
          loading="lazy"
        />
        @if (video().isLive) {
          <ca-badge class="badge live-badge" variant="live" label="LIVE" />
        } @else if (durationLabel() && durationLabel() !== '0:00') {
          <ca-badge class="badge duration-badge" variant="duration" [label]="durationLabel()" />
        }

        <app-video-watched-overlays [videoId]="video().id" />
      </a>

      <div class="meta-row">
        <a
          class="avatar-link"
          [routerLink]="['/channels', video().channelId]"
          [attr.aria-label]="video().channelTitle"
        >
          <ca-avatar
            size="card"
            [name]="video().channelTitle"
            [imageUrl]="video().channelAvatarUrl"
            aria-hidden="true"
          />
        </a>

        <div class="meta-text">
          <a class="title-link" [routerLink]="['/watch', video().id]">
            <h3 class="title">{{ video().title }}</h3>
          </a>
          <div class="meta-bottom">
            <div class="meta-sub-lines">
              <p class="sub">
                @if (video().channelId) {
                  <a class="channel-link" [routerLink]="['/channels', video().channelId]">
                    {{ video().channelTitle }}
                  </a>
                } @else {
                  <span>{{ video().channelTitle }}</span>
                }
                @if (video().groupName) {
                  <span> · {{ video().groupName }}</span>
                }
              </p>
              <p class="sub stats">
                @if (video().viewCount > 0) {
                  <span>{{ viewsLabel() }}</span>
                }
                @if (video().viewCount > 0 && timeLabel()) {
                  <span> · </span>
                }
                @if (timeLabel()) {
                  <span>{{ timeLabel() }}</span>
                }
                @if (isWatched()) {
                  @if (video().viewCount > 0 || timeLabel()) {
                    <span> · </span>
                  }
                  <span class="watched-status">Watched</span>
                }
                @if (isInProgress()) {
                  @if (video().viewCount > 0 || timeLabel() || isWatched()) {
                    <span> · </span>
                  }
                  <span class="progress-status">{{ progressPct() }}% watched</span>
                }
              </p>
            </div>

            @if (showActions()) {
              <div class="card-actions">
                <button
                  type="button"
                  class="quick-btn favourite-btn"
                  [class.active]="isFavourite()"
                  [attr.aria-pressed]="isFavourite()"
                  [attr.aria-label]="isFavourite() ? 'Remove from Favourites' : 'Save to Favourites'"
                  [title]="isFavourite() ? 'Remove from Favourites' : 'Save to Favourites'"
                  (click)="$event.stopPropagation(); toggleFavourite()"
                >
                  <span class="material-symbols-rounded" [class.filled]="isFavourite()" aria-hidden="true">
                    {{ isFavourite() ? 'favorite' : 'favorite_border' }}
                  </span>
                </button>

                <button
                  type="button"
                  class="quick-btn watch-later-btn"
                  [class.active]="isSaved()"
                  [attr.aria-pressed]="isSaved()"
                  [attr.aria-label]="isSaved() ? 'Remove from Watch Later' : 'Save to Watch Later'"
                  [title]="isSaved() ? 'Remove from Watch Later' : 'Save to Watch Later'"
                  (click)="$event.stopPropagation(); toggleWatchLater()"
                >
                  <span class="material-symbols-rounded" [class.filled]="isSaved()" aria-hidden="true">
                    watch_later
                  </span>
                </button>

                <div class="card-menu-wrap" (keydown.escape)="closeActions($event, menuTrigger)"
                  (focusout)="dismissActionsOnFocusOut($event)">
                  <button
                    type="button"
                    #menuTrigger
                    class="more-btn"
                    aria-haspopup="menu"
                    [attr.aria-expanded]="menuOpen()"
                    aria-label="Video actions"
                    (click)="$event.stopPropagation(); menuOpen.set(!menuOpen())"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">more_vert</span>
                  </button>

                  @if (menuOpen()) {
                    <div class="card-menu" role="menu" aria-label="Video actions" (click)="$event.stopPropagation()">
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); playNow()">
                        <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                        Play now
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); playNext()">
                        <span class="material-symbols-rounded" aria-hidden="true">queue_play_next</span>
                        Play next
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); addToQueue()">
                        <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
                        Add to queue
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); toggleWatchLater()">
                        <span class="material-symbols-rounded" aria-hidden="true">
                          {{ isSaved() ? 'bookmark_remove' : 'watch_later' }}
                        </span>
                        {{ isSaved() ? 'Remove from Watch Later' : 'Save to Watch Later' }}
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); saveToPlaylist()">
                        <span class="material-symbols-rounded" aria-hidden="true">playlist_add</span>
                        Save to playlist
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); toggleWatched()">
                        <span class="material-symbols-rounded" aria-hidden="true">
                          {{ isWatched() ? 'visibility_off' : 'check_circle' }}
                        </span>
                        {{ isWatched() ? 'Mark as unwatched' : 'Mark as watched' }}
                      </button>
                      <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); share()">
                        <span class="material-symbols-rounded" aria-hidden="true">share</span>
                        Share
                      </button>
                      @if (video().channelId) {
                        <button type="button" role="menuitem" class="card-menu-item" (click)="menuTrigger.focus(); goToChannel()">
                          <span class="material-symbols-rounded" aria-hidden="true">tv</span>
                          Go to channel
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    </article>
  `,
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        max-width: 100%;
      }

      .video-card {
        display: flex;
        flex-direction: column;
        gap: 10px;
        position: relative;
        min-width: 0;
        max-width: 100%;
      }

      .thumb-wrap {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
        display: block;
      }

      .thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        transition: transform var(--dur-normal) var(--ease-standard);
      }

      @media (hover: hover) {
        .video-card:hover .thumb {
          transform: scale(1.03);
        }
      }

      .thumb-wrap:focus-visible .thumb {
        transform: scale(1.03);
      }

      .thumb-wrap:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .badge {
        position: absolute;
        inset-inline-end: 8px;
        inset-block-end: 8px;
      }

      .meta-row {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        min-width: 0;
      }

      .avatar-link {
        flex-shrink: 0;
        display: inline-flex;
        border-radius: var(--radius-pill);
      }

      .avatar-link:focus-visible,
      .title-link:focus-visible,
      .channel-link:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .meta-text {
        min-inline-size: 0;
        flex: 1;
      }

      .meta-bottom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .meta-sub-lines {
        min-inline-size: 0;
        flex: 1;
      }

      .title-link {
        display: block;
        border-radius: var(--radius-xs);
      }

      .title {
        margin: 0 0 3px;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.35;
        display: -webkit-box;
        overflow-wrap: anywhere;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .sub {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (hover: hover) {
        .channel-link:hover {
          color: var(--on-surface);
        }
      }

      .watched-status {
        color: var(--accent-text);
        font-weight: 600;
      }

      .progress-status {
        color: var(--on-surface-muted);
        font-weight: 500;
      }

      .card-actions {
        display: inline-flex;
        align-items: center;
        gap: 0;
        flex-shrink: 0;
      }

      .quick-btn,
      .more-btn {
        width: var(--control-sm);
        height: var(--control-sm);
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        opacity: 0.78;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      .quick-btn:focus-visible,
      .more-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        opacity: 1;
      }

      @media (hover: hover) {
        .quick-btn:hover,
        .more-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
          opacity: 1;
        }
      }

      .quick-btn:active,
      .more-btn:active {
        background-color: var(--surface-hover);
        opacity: 1;
      }

      .favourite-btn.active {
        color: var(--favourite);
        opacity: 1;
      }

      .watch-later-btn.active {
        color: var(--watch-later);
        opacity: 1;
      }

      .quick-btn .material-symbols-rounded,
      .more-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .card-menu-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .card-menu {
        position: absolute;
        right: 0;
        top: 32px;
        min-width: 200px;
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-1);
        box-shadow: var(--shadow-2);
        z-index: var(--z-dropdown);
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
      }

      .card-menu-item {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: 36px;
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        font-size: var(--text-body-sm);
        color: var(--on-surface);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .card-menu-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      @media (hover: hover) {
        .card-menu-item:hover {
          background-color: var(--surface-variant);
        }
      }

      .card-menu-item:active {
        background-color: var(--surface-hover);
      }

      .card-menu-item .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      @media (pointer: coarse) {
        .quick-btn,
        .more-btn {
          width: var(--touch-desktop);
          height: var(--touch-desktop);
        }

        .card-menu-item {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class VideoCardComponent {
  readonly video = input.required<Video>();
  readonly showActions = input<boolean>(true);
  private readonly library = inject(VideoLibraryService);
  private readonly watchQueue = inject(WatchQueueService);
  private readonly userSync = inject(UserSyncService);
  private readonly saveModal = inject(SaveToPlaylistModalService);
  private readonly toast = inject(CaToastService);
  private readonly router = inject(Router);

  readonly durationLabel = computed(() => this.video().duration?.trim() ?? '');
  readonly menuOpen = signal<boolean>(false);
  readonly isSaved = computed(() =>
    typeof this.library.isWatchLater === 'function'
      ? this.library.isWatchLater(this.video().id)
      : false,
  );
  readonly isFavourite = computed(() => {
    const remote = this.userSync.remoteState();
    const pendingOps = this.userSync.pendingOps();
    const id = this.video().id;
    const localFav =
      typeof this.library.isFavourite === 'function'
        ? this.library.isFavourite(id)
        : false;
    const pendingOp = pendingOps[`favourite_video:${id}`];
    if (pendingOp?.kind === 'watch_item' && pendingOp.isDeleted === true) {
      return false;
    }
    const tombstoned = Boolean(remote?.favouriteVideoTombstones?.[id]);
    return this.userSync.isFavourite('favourite_video', id) || (!tombstoned && localFav);
  });
  readonly watchStatus = computed(() => this.library.watchStatus(this.video().id));
  readonly isWatched = computed(() => this.watchStatus() === 'watched');
  readonly isInProgress = computed(() => this.library.isInProgress(this.video().id));
  readonly progressPct = computed(() =>
    Math.round(this.library.progressFraction(this.video().id) * 100),
  );

  viewsLabel(): string {
    return formatViewCount(this.video().viewCount);
  }

  timeLabel(): string {
    return formatTimeAgo(this.video().publishedAt);
  }

  dismissActionsOnPointerExit(event: MouseEvent): void {
    const card = event.currentTarget as HTMLElement;
    if (!card.querySelector('.card-menu:focus-within')) this.menuOpen.set(false);
  }

  closeActions(event: Event, trigger: HTMLButtonElement): void {
    if (!this.menuOpen()) return;
    event.stopPropagation();
    this.menuOpen.set(false);
    trigger.focus();
  }

  dismissActionsOnFocusOut(event: FocusEvent): void {
    const wrap = event.currentTarget as HTMLElement;
    if (!(event.relatedTarget instanceof Node) || !wrap.contains(event.relatedTarget)) {
      this.menuOpen.set(false);
    }
  }

  playNow(): void {
    const v = this.video();
    this.menuOpen.set(false);
    this.watchQueue.setCurrentVideo(v.id);
    void this.router.navigate(['/watch', v.id]);
  }

  playNext(): void {
    this.watchQueue.playNext(this.video());
    this.toast.show('Playing next', 'success');
    this.menuOpen.set(false);
  }

  addToQueue(): void {
    this.library.addToQueue(this.video());
    this.toast.show('Added to queue', 'success');
    this.menuOpen.set(false);
  }

  toggleFavourite(): void {
    const v = this.video();
    const nextFavourite = !this.isFavourite();
    const synced = this.userSync.setFavourite({
      itemType: 'favourite_video',
      itemId: v.id,
      favourite: nextFavourite,
      payloadSnapshot: {
        id: v.id,
        title: v.title,
        thumbnailUrl: v.thumbnailUrl,
        channelId: v.channelId,
        channelTitle: v.channelTitle,
        channelAvatarUrl: v.channelAvatarUrl,
        duration: v.duration,
        viewCount: v.viewCount,
        publishedAt: v.publishedAt,
        isLive: v.isLive,
        type: v.type ?? 'VIDEO',
      },
    });
    if (!synced) {
      this.library.toggleFavourite(v.id);
    } else if (
      !nextFavourite &&
      typeof this.library.isFavourite === 'function' &&
      this.library.isFavourite(v.id)
    ) {
      this.library.toggleFavourite(v.id);
    }
    this.toast.show(
      nextFavourite ? 'Saved to Favourites' : 'Removed from Favourites',
      'success',
    );
  }

  toggleWatchLater(): void {
    const added = this.library.toggleWatchLater(this.video());
    this.toast.show(
      added ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
    this.menuOpen.set(false);
  }

  saveToPlaylist(): void {
    this.menuOpen.set(false);
    this.saveModal.open(this.video());
  }

  toggleWatched(): void {
    const v = this.video();
    if (this.isWatched()) {
      this.library.markUnwatched(v.id);
    } else {
      this.library.markWatched(v);
    }
    this.menuOpen.set(false);
  }

  share(): void {
    this.menuOpen.set(false);
    const v = this.video();
    const url = `${window.location.origin}/watch/${v.id}`;
    if (navigator.share) {
      void navigator.share({ title: v.title, url });
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      this.toast.show('Link copied', 'success');
    }
  }

  goToChannel(): void {
    this.menuOpen.set(false);
    const chId = this.video().channelId;
    if (chId) {
      void this.router.navigate(['/channels', chId]);
    }
  }
}
