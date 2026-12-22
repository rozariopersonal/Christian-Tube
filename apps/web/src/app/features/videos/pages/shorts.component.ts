import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Location } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppConfig } from '../../../core/config/app-config';
import {
  ContentFilterGroupOption,
  ContentFilterSelection,
  ContentFilterSheetComponent,
  ContentFilterWatchStatus,
} from '../../../shared/ui/content-filter-sheet.component';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { NoteEditorModalComponent } from '../../../shared/ui/note-editor-modal.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoWatchedOverlaysComponent } from '../../../shared/ui/video-watched-overlays.component';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AudioPlayerService } from '../../audio/services/audio-player.service';
import { ChannelService } from '../../channels/services/channel.service';
import { CuratedVideosService } from '../../curated/services/curated-videos.service';
import { Video, formatViewCount } from '../models/video.model';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoNotesService } from '../services/video-notes.service';
import { VideoPlayerService } from '../services/video-player.service';
import { VideoService } from '../services/video.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { ShellVisibilityService } from '../../../core/services/shell-visibility.service';
import { normalizeVideo } from '../models/video.model';

@Component({
  selector: 'app-shorts-page',
  standalone: true,
  imports: [
    RouterLink,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    ContentFilterSheetComponent,
    GroupAvatarComponent,
    InfiniteScrollTriggerDirective,
    NoteEditorModalComponent,
    VideoWatchedOverlaysComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (activeShort(); as current) {
      <div
        class="shorts-stage"
        (wheel)="onStageWheel($event)"
        (touchstart)="onTouchStart($event)"
        (touchend)="onTouchEnd($event)"
      >
        <div class="stage-top">
          <button
            type="button"
            class="stage-pill"
            aria-label="Back to Shorts grid"
            (click)="exitStage()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">grid_view</span>
            Shorts
          </button>
          <span class="stage-counter" aria-live="polite">
            {{ activeIndex()! + 1 }} / {{ visibleShorts().length }}
          </span>
        </div>

        <div
          class="stage-center"
          [class.transition-exit-next]="transitionPhase() === 'exit' && transitionDirection() === 'next'"
          [class.transition-exit-prev]="transitionPhase() === 'exit' && transitionDirection() === 'prev'"
          [class.transition-enter-next]="transitionPhase() === 'enter' && transitionDirection() === 'next'"
          [class.transition-enter-prev]="transitionPhase() === 'enter' && transitionDirection() === 'prev'"
          (animationend)="onPlayerAnimationEnd($event)"
        >
          <div
            class="vertical-player"
            (wheel)="onPlayerWheel($event)"
            (touchstart)="onPlayerTouchStart($event)"
            (touchend)="onPlayerTouchEnd($event)"
          >
            @if (playbackError(); as errMsg) {
              <div class="player-error-overlay" role="alert">
                <span class="material-symbols-rounded player-error-icon" aria-hidden="true">error_outline</span>
                <p class="player-error-title">Couldn't play this Short</p>
                <p class="player-error-message">{{ errMsg }}</p>
                <div class="player-error-actions">
                  <button
                    type="button"
                    class="player-recovery-btn primary"
                    (click)="retryPlayback()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
                    Retry
                  </button>
                  @if (activeIndex()! < visibleShorts().length - 1) {
                    <button
                      type="button"
                      class="player-recovery-btn"
                      (click)="next()"
                    >
                      Next Short
                    </button>
                  }
                  <a
                    class="player-recovery-btn"
                    [routerLink]="['/watch', current.id]"
                  >
                    Open Watch Page
                  </a>
                </div>
              </div>
            } @else if (current.streamUrl) {
              <video
                #shortVideo
                class="short-media"
                [src]="current.streamUrl"
                [muted]="isMuted()"
                controls
                autoplay
                playsinline
                loop
                (play)="isPaused.set(false)"
                (pause)="isPaused.set(true)"
                (volumechange)="onShortVolumeChange($event)"
                (loadedmetadata)="onShortLoadedMetadata($event)"
                (error)="onShortMediaError()"
                (timeupdate)="onShortVideoTimeUpdate($event, current)"
              ></video>
            } @else if (activeEmbedUrl(); as safeUrl) {
              <iframe
                class="short-media"
                [src]="safeUrl"
                [title]="current.title"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
              ></iframe>
              <div
                class="embed-gesture-surface"
                aria-hidden="true"
                (wheel)="onPlayerWheel($event)"
                (touchstart)="onPlayerTouchStart($event)"
                (touchend)="onPlayerTouchEnd($event, current)"
                (dblclick)="onEmbedDoubleTap(current)"
              >
                <span class="gesture-zone gesture-zone-top"></span>
                <span class="gesture-zone gesture-zone-left"></span>
                <span class="gesture-zone gesture-zone-right"></span>
              </div>
            }

            @if (heartBurstVisible()) {
              <div class="heart-burst" aria-hidden="true">
                <span class="material-symbols-rounded filled">favorite</span>
              </div>
            }

            <div class="bottom-overlay">
              <div class="channel-row">
                @if (current.channelAvatarUrl) {
                  <img
                    class="overlay-avatar"
                    [src]="current.channelAvatarUrl"
                    [alt]="current.channelTitle"
                  />
                } @else {
                  <span class="overlay-avatar fallback" aria-hidden="true">
                    {{ (current.channelTitle || 'C').slice(0, 1).toUpperCase() }}
                  </span>
                }
                <a
                  class="channel-link"
                  [routerLink]="['/channels', current.channelId]"
                >
                  &#64;{{ current.channelTitle }}@if (current.groupName) { · {{ current.groupName }} }
                </a>
                @if (current.channelId) {
                  <button
                    type="button"
                    class="follow-btn"
                    [class.active]="!isFollowing(current.channelId)"
                    [attr.aria-pressed]="isFollowing(current.channelId)"
                    (click)="channelService.toggleSubscribe(current.channelId)"
                  >
                    {{ isFollowing(current.channelId) ? 'Following' : 'Follow' }}
                  </button>
                }
              </div>
              <p class="overlay-title">{{ current.title }}</p>
              @if (current.sourceVideoId) {
                <a
                  class="watch-sermon-cta"
                  [routerLink]="['/watch', current.sourceVideoId]"
                  [queryParams]="sermonStartParam(current)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">play_circle</span>
                  Watch Full Sermon
                </a>
              }
              @if (current.streamUrl && shortDuration() > 0) {
                <div class="playback-progress-wrap">
                  <div
                    class="playback-progress-track"
                    role="progressbar"
                    aria-label="Short playback progress"
                    [attr.aria-valuenow]="shortProgressPercent()"
                    aria-valuemin="0"
                    aria-valuemax="100"
                  >
                    <div
                      class="playback-progress-fill"
                      [style.width.%]="shortProgressPercent()"
                    ></div>
                  </div>
                  <div class="playback-time-row">
                    <span>{{ formatShortTime(shortCurrentTime()) }}</span>
                    <span>{{ formatShortTime(shortDuration()) }}</span>
                  </div>
                </div>
              }
            </div>

            <div
              class="feed-progress-rail"
              role="progressbar"
              aria-label="Shorts feed position"
              [attr.aria-valuenow]="activeIndex()! + 1"
              aria-valuemin="1"
              [attr.aria-valuemax]="visibleShorts().length"
            >
              <div
                class="feed-progress-fill"
                [style.height.%]="feedProgressPercent()"
              ></div>
            </div>
          </div>

          <div class="side-rail">
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn rail-favourite"
                [class.active]="isShortFavourite(current.id)"
                [attr.aria-pressed]="isShortFavourite(current.id)"
                [attr.aria-label]="isShortFavourite(current.id) ? 'Remove from favourites' : 'Favourite Short'"
                title="Favourite"
                (click)="toggleShortFavourite(current)"
              >
                <span class="material-symbols-rounded" aria-hidden="true" [class.filled]="isShortFavourite(current.id)">favorite</span>
              </button>
              <span class="rail-label" aria-hidden="true">Favourite</span>
            </div>
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn rail-watch-later"
                [class.active]="isShortSaved(current.id)"
                [attr.aria-pressed]="isShortSaved(current.id)"
                [attr.aria-label]="isShortSaved(current.id) ? 'Remove from Watch Later' : 'Save to Watch Later'"
                title="Save to Watch Later"
                (click)="toggleWatchLater(current)"
              >
                <span class="material-symbols-rounded" aria-hidden="true" [class.filled]="isShortSaved(current.id)">
                  {{ isShortSaved(current.id) ? 'bookmark_added' : 'bookmark' }}
                </span>
              </button>
              <span class="rail-label" aria-hidden="true">{{ isShortSaved(current.id) ? 'Saved' : 'Save' }}</span>
            </div>
            @if (current.streamUrl) {
              <div class="rail-item">
                <button
                  type="button"
                  class="rail-btn"
                  [class.active]="isPaused()"
                  [attr.aria-pressed]="isPaused()"
                  [attr.aria-label]="isPaused() ? 'Play Short' : 'Pause Short'"
                  [title]="isPaused() ? 'Play (Space)' : 'Pause (Space)'"
                  (click)="togglePlayPause()"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">{{ isPaused() ? 'play_arrow' : 'pause' }}</span>
                </button>
                <span class="rail-label" aria-hidden="true">{{ isPaused() ? 'Play' : 'Pause' }}</span>
              </div>
              <div class="rail-item">
                <button
                  type="button"
                  class="rail-btn"
                  [class.active]="isMuted()"
                  [attr.aria-pressed]="isMuted()"
                  [attr.aria-label]="isMuted() ? 'Unmute Short' : 'Mute Short'"
                  [title]="isMuted() ? 'Unmute (M)' : 'Mute (M)'"
                  (click)="toggleMute()"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">{{ isMuted() ? 'volume_off' : 'volume_up' }}</span>
                </button>
                <span class="rail-label" aria-hidden="true">{{ isMuted() ? 'Unmute' : 'Mute' }}</span>
              </div>
            }
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn"
                aria-label="Previous Short"
                title="Previous Short"
                [disabled]="activeIndex()! <= 0 || transitionPhase() !== 'idle'"
                (click)="prev()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">keyboard_arrow_up</span>
              </button>
              <span class="rail-label" aria-hidden="true">Prev</span>
            </div>
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn"
                aria-label="Next Short"
                title="Next Short"
                [disabled]="activeIndex()! >= visibleShorts().length - 1 || transitionPhase() !== 'idle'"
                (click)="next()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">keyboard_arrow_down</span>
              </button>
              <span class="rail-label" aria-hidden="true">Next</span>
            </div>
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn"
                [class.active]="hasShortNote(current.id)"
                [attr.aria-pressed]="hasShortNote(current.id)"
                aria-label="Personal Note"
                title="Personal Note"
                (click)="noteOpen.set(true)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">sticky_note_2</span>
              </button>
              <span class="rail-label" aria-hidden="true">Note</span>
            </div>
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn"
                aria-label="Share Short"
                title="Share Short"
                (click)="shareShort(current)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">share</span>
              </button>
              <span class="rail-label" aria-hidden="true">Share</span>
            </div>
            <div class="rail-item">
              <button
                type="button"
                class="rail-btn"
                aria-label="More details"
                title="More details"
                (click)="detailsOpen.set(true)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">more_horiz</span>
              </button>
              <span class="rail-label" aria-hidden="true">More</span>
            </div>
            <div class="rail-item">
              <a
                class="rail-btn"
                aria-label="Watch full video"
                title="Watch full video"
                [routerLink]="['/watch', current.id]"
              >
                <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
              </a>
              <span class="rail-label" aria-hidden="true">Watch</span>
            </div>
          </div>
        </div>
      </div>
      @if (detailsOpen()) {
        <div class="modal-backdrop details-backdrop" (click)="detailsOpen.set(false)">
          <div
            class="modal-panel details-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Short details"
            (click)="$event.stopPropagation()"
          >
            <div class="details-head">
              <h2>Short Details</h2>
              <button
                type="button"
                class="icon-btn"
                aria-label="Close details"
                (click)="detailsOpen.set(false)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </div>
            <div class="details-body">
              <h3 class="details-title">{{ current.title }}</h3>
              <p class="details-meta">
                {{ current.channelTitle }}
                @if (current.groupName) {
                  • {{ current.groupName }}
                }
                @if (current.viewCount > 0) {
                  • {{ formatViews(current.viewCount) }}
                }
              </p>
              @if (current.description) {
                <p class="details-desc">{{ current.description }}</p>
              } @else {
                <p class="details-desc muted">No description available for this Short.</p>
              }
              @if (current.sourceVideoId) {
                <a
                  class="details-source-link"
                  [routerLink]="['/watch', current.sourceVideoId]"
                  [queryParams]="sermonStartParam(current)"
                  (click)="detailsOpen.set(false)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">play_circle</span>
                  Watch Full Sermon
                </a>
              }
            </div>
          </div>
        </div>
      }
      @if (noteOpen()) {
        <app-note-editor-modal
          [title]="current.title"
          [contextText]="current.channelTitle"
          [initialText]="currentShortNote()?.text ?? ''"
          [hasExistingNote]="currentShortNote() !== null"
          (saveNote)="saveShortNote($event)"
          (deleteNote)="deleteShortNote()"
          (closeModal)="noteOpen.set(false)"
        />
      }
    } @else {
      <div class="shorts-page max-width-box">
        <header class="page-head">
          <div class="page-head-title">
            <h1 class="font-display">Shorts</h1>
            @if (!videos.shortsLoading() || visibleShorts().length > 0) {
              <span class="shorts-count">
                {{ visibleShorts().length }} {{ visibleShorts().length === 1 ? 'Short' : 'Shorts' }}
              </span>
            }
          </div>
          <div class="page-head-actions">
            <a
              class="icon-btn"
              routerLink="/search"
              [queryParams]="{ filter: 'shorts' }"
              aria-label="Search Shorts"
              title="Search Shorts"
            >
              <span class="material-symbols-rounded" aria-hidden="true">search</span>
            </a>
            <button
              type="button"
              class="icon-btn"
              [disabled]="videos.shortsLoading()"
              aria-label="Refresh Shorts"
              title="Refresh Shorts"
              (click)="refreshShorts()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
            </button>
          </div>
        </header>

        <div class="shorts-filter-bar">
          <button
            type="button"
            class="filters-trigger"
            [class.active]="activeSheetFilterCount() > 0"
            aria-label="Filters"
            title="Filters"
            (click)="filterSheetOpen.set(true)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">tune</span>
            @if (activeSheetFilterCount() > 0) {
              <span class="filter-count-badge">{{ activeSheetFilterCount() }}</span>
            }
          </button>
          <span class="filter-divider" aria-hidden="true"></span>
          <div class="shorts-filter-strip" role="group" aria-label="Filter shorts by channel or group">
            <button
              type="button"
              class="pill-chip"
              [class.active]="selectedChannelIds().size === 0 && selectedGroupIds().size === 0 && statusFilter() === 'all'"
              [attr.aria-pressed]="selectedChannelIds().size === 0 && selectedGroupIds().size === 0 && statusFilter() === 'all'"
              (click)="selectShortStatus('all')"
            >
              All
            </button>
            <button
              type="button"
              class="pill-chip chip-favourite"
              [class.active]="statusFilter() === 'favourite'"
              [attr.aria-pressed]="statusFilter() === 'favourite'"
              (click)="selectShortStatus('favourite')"
            >
              <span class="material-symbols-rounded" [class.filled]="statusFilter() === 'favourite'" aria-hidden="true">favorite</span> Favourite
            </button>
            @for (g of shortGroups(); track g.id) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedGroupIds().has(g.id)"
                [attr.aria-pressed]="selectedGroupIds().has(g.id)"
                (click)="selectShortGroup(g.id)"
              >
                <app-group-avatar
                  [iconName]="g.iconName"
                  [iconColor]="g.iconColor"
                  [label]="g.name"
                  [size]="16"
                />
                {{ g.name }}
              </button>
            }
            @for (ch of topShortChannels(); track ch.id) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedChannelIds().has(ch.id)"
                [attr.aria-pressed]="selectedChannelIds().has(ch.id)"
                (click)="selectShortChannel(ch.id)"
              >
                @if (ch.avatarUrl) {
                  <img class="chip-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                } @else {
                  <span class="chip-avatar fallback">
                    {{ ch.title.slice(0, 1).toUpperCase() }}
                  </span>
                }
                {{ ch.title }}
              </button>
            }
          </div>
        </div>

        @if (videos.shortsLoading() && videos.shorts().length === 0 && statusFilter() !== 'favourite') {
          <span class="sr-only" role="status">Loading shorts</span>
          <div class="shorts-grid" aria-busy="true" aria-hidden="true">
            @for (i of skeletonItems; track i) {
              <div class="short-skeleton"></div>
            }
          </div>
        } @else if (videos.shortsError() && videos.shorts().length === 0 && statusFilter() !== 'favourite') {
          <ca-error-state
            title="Could not load shorts"
            [message]="videos.shortsError() ?? ''"
            [retrying]="videos.shortsLoading()"
            (retry)="refreshShorts()"
          />
        } @else if (visibleShorts().length === 0 && !hasActiveFilter()) {
          <ca-empty-state
            icon="movie"
            [title]="'No ' + appName + ' Shorts available'"
            actionLabel="Refresh"
            (actionClick)="refreshShorts()"
          />
        } @else if (visibleShorts().length === 0) {
          <ca-empty-state
            icon="smart_display"
            title="No Shorts match the selected filters."
            actionLabel="Reset filters"
            (actionClick)="resetFilters()"
          />
        } @else {
          <div class="shorts-grid">
            @for (s of visibleShorts(); track s.id; let i = $index) {
              <button
                type="button"
                class="short-tile"
                (click)="openShort(i)"
              >
                <img
                  class="short-thumb"
                  [src]="s.thumbnailUrl"
                  [alt]="s.title"
                  loading="lazy"
                />
                <app-video-watched-overlays [videoId]="s.id" />
                <span class="short-view-pill">
                  <span class="material-symbols-rounded short-view-icon" aria-hidden="true">visibility</span>
                  {{ s.viewCount > 0 ? formatViewsCompact(s.viewCount) : 'Short' }}
                </span>
                @if (s.duration) {
                  <span class="short-duration">{{ s.duration }}</span>
                }
                <span class="short-play-affordance" aria-hidden="true">
                  <span class="material-symbols-rounded">play_arrow</span>
                </span>
                <div class="short-scrim">
                  <span class="short-title">{{ s.title }}</span>
                  <div class="short-meta-row">
                    @if (s.channelAvatarUrl) {
                      <img
                        class="tile-avatar"
                        [src]="s.channelAvatarUrl"
                        [alt]="s.channelTitle"
                        loading="lazy"
                      />
                    } @else {
                      <span class="tile-avatar fallback" aria-hidden="true">
                        {{ (s.channelTitle || 'C').slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <span class="short-meta">{{ s.channelTitle }}</span>
                  </div>
                </div>
              </button>
            }
          </div>

          @if (videos.shortsError() && statusFilter() !== 'favourite') {
            <div class="pagination-error-wrap">
              <ca-error-state
                variant="inline"
                title="Could not load more shorts"
                [message]="videos.shortsError() ?? ''"
                [retrying]="videos.shortsLoading()"
                (retry)="loadMoreShorts()"
              />
            </div>
          } @else if (videos.shortsHasMore() && statusFilter() !== 'favourite') {
            <div
              class="load-more-wrap"
              appInfiniteScrollTrigger
              [disabled]="videos.shortsLoading()"
              (triggered)="loadMoreShorts()"
            >
              @if (videos.shortsLoading()) {
                <span class="sr-only" role="status">Loading more shorts</span>
                <div class="shorts-grid load-more-skeletons" aria-busy="true" aria-hidden="true">
                  @for (i of loadMoreSkeletonItems; track i) {
                    <div class="short-skeleton"></div>
                  }
                </div>
              }
            </div>
          }
        }
      </div>
      <app-content-filter-sheet
        [open]="filterSheetOpen()"
        itemNoun="Shorts"
        [channelOptions]="shortChannels()"
        [groups]="filterGroupOptions()"
        [watchStatus]="sheetWatchStatus()"
        [selectedChannelIds]="selectedChannelIdList()"
        [selectedGroupIds]="selectedGroupIdList()"
        (closed)="filterSheetOpen.set(false)"
        (applied)="onFilterSheetApplied($event)"
      />
    }
  `,
  styles: [
    `
      .shorts-page {
        padding-top: 16px;
        padding-bottom: 32px;
      }

      .shorts-filter-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 0 12px;
      }

      .filters-trigger {
        position: relative;
        flex: 0 0 auto;
        width: 34px;
        height: 34px;
        padding: 0;
        display: grid;
        place-items: center;
        border-radius: 8px;
        border: none;
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        cursor: pointer;
        overflow: visible;
      }

      .filters-trigger .material-symbols-rounded {
        font-size: 18px;
      }

      .filters-trigger.active {
        background-color: var(--on-surface);
        color: var(--surface);
      }

      .filters-trigger:focus-visible {
        outline: var(--border-focus, 2px) solid var(--accent);
        outline-offset: 2px;
      }

      .filter-divider {
        flex: 0 0 auto;
        width: 1px;
        height: 20px;
        background-color: var(--surface-border);
      }

      .shorts-filter-strip {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        scroll-padding-inline: 8px;
        scrollbar-width: none;
        -ms-overflow-style: none;
        padding: 2px 2px;
      }

      .shorts-filter-strip::-webkit-scrollbar {
        display: none;
      }

      .shorts-filter-strip .pill-chip {
        flex: 0 0 auto;
        height: var(--control-sm, 32px);
        padding-inline: var(--space-3, 12px);
        font-size: var(--text-body-sm, 13px);
        font-weight: 500;
        line-height: 1.25;
      }

      @media (hover: hover) {
        .shorts-filter-strip .pill-chip:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong, var(--surface-border));
        }
      }

      .shorts-filter-strip .pill-chip.active,
      .shorts-filter-strip .pill-chip[aria-pressed='true'] {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
        font-weight: 600;
      }

      .filter-count-badge {
        position: absolute;
        top: -4px;
        right: -4px;
        display: inline-grid;
        place-items: center;
        min-width: 16px;
        height: 16px;
        padding-inline: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        border: 1.5px solid var(--bg);
        font-size: 10px;
        font-weight: 700;
        line-height: 1;
      }

      .shorts-filter-strip .pill-chip.chip-favourite.active,
      .shorts-filter-strip .pill-chip.chip-favourite[aria-pressed='true'] {
        background-color: var(--favourite-soft, color-mix(in srgb, var(--favourite) 14%, transparent));
        border-color: var(--favourite);
        color: var(--favourite);
      }

      .shorts-filter-strip .pill-chip .material-symbols-rounded {
        font-size: 16px;
      }

      .shorts-filter-strip .pill-chip:focus-visible,
      .icon-btn:focus-visible,
      .short-tile:focus-visible,
      .stage-pill:focus-visible,
      .rail-btn:focus-visible,
      .follow-btn:focus-visible,
      .channel-link:focus-visible,
      .player-recovery-btn:focus-visible {
        outline: var(--border-focus, 2px) solid var(--accent);
        outline-offset: 2px;
      }

      .chip-avatar {
        width: 18px;
        height: 18px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .chip-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 10px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }

      .page-head-title {
        display: flex;
        align-items: baseline;
        gap: 10px;
        min-width: 0;
      }

      .page-head h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .shorts-count {
        font-size: 13px;
        font-weight: 500;
        color: var(--on-surface-muted);
        white-space: nowrap;
      }

      .page-head-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .icon-btn {
        width: 38px;
        height: 38px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        text-decoration: none;
        cursor: pointer;
      }

      .icon-btn:active:not([disabled]) {
        transform: scale(0.94);
      }

      @media (hover: hover) {
        .icon-btn:hover:not([disabled]) {
          background-color: var(--surface-elevated);
          border-color: var(--accent);
          color: var(--accent-text);
        }
      }

      .icon-btn[disabled] {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .shorts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 14px;
      }

      .short-skeleton {
        aspect-ratio: 9 / 16;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background: linear-gradient(
          90deg,
          var(--surface-variant) 25%,
          var(--surface-elevated) 50%,
          var(--surface-variant) 75%
        );
        background-size: 200% 100%;
        animation: short-shimmer var(--dur-shimmer) var(--ease-standard) infinite;
      }

      @keyframes short-shimmer {
        0% {
          background-position: 200% 0;
        }
        100% {
          background-position: -200% 0;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .short-skeleton {
          animation: none;
        }
      }

      .short-tile {
        position: relative;
        aspect-ratio: 9 / 16;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        text-align: left;
        padding: 0;
        cursor: pointer;
      }

      .short-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .short-view-pill {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-start: 8px;
        z-index: calc(var(--z-raise) + 1);
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 7px;
        border-radius: var(--radius-xs);
        background: linear-gradient(
          135deg,
          color-mix(in srgb, var(--scrim) 46%, transparent),
          color-mix(in srgb, var(--scrim) 68%, transparent)
        );
        backdrop-filter: blur(var(--blur-sm));
        -webkit-backdrop-filter: blur(var(--blur-sm));
        border: var(--border-hairline) solid color-mix(in srgb, var(--on-scrim) 18%, transparent);
        box-shadow: var(--shadow-1);
        color: var(--on-scrim);
        font-size: 11px;
        font-weight: 700;
        line-height: 1.3;
        pointer-events: none;
      }

      .short-view-icon {
        font-size: 13px;
      }

      .short-duration {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-end: 8px;
        z-index: calc(var(--z-raise) + 1);
        padding: 2px 6px;
        border-radius: 6px;
        background-color: color-mix(in srgb, var(--scrim) 78%, transparent);
        color: var(--on-scrim);
        font-size: 11px;
        font-weight: 700;
        line-height: 1.3;
        pointer-events: none;
      }

      .short-play-affordance {
        position: absolute;
        inset: 50% auto auto 50%;
        transform: translate(-50%, -50%);
        z-index: calc(var(--z-raise) + 1);
        width: 40px;
        height: 40px;
        border-radius: var(--radius-pill);
        background-color: color-mix(in srgb, var(--scrim) 56%, transparent);
        color: var(--on-scrim);
        display: grid;
        place-items: center;
        pointer-events: none;
        opacity: 0.85;
        transition:
          opacity var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .short-tile:active .short-play-affordance {
        transform: translate(-50%, -50%) scale(0.94);
      }

      .short-tile:focus-visible .short-play-affordance {
        opacity: 1;
        transform: translate(-50%, -50%) scale(1.06);
      }

      @media (hover: hover) {
        .short-tile:hover .short-play-affordance {
          opacity: 1;
          transform: translate(-50%, -50%) scale(1.06);
        }
      }

      .short-scrim {
        position: absolute;
        inset: auto 0 0 0;
        padding: 32px 10px 12px;
        background: linear-gradient(
          to top,
          color-mix(in srgb, var(--scrim) 84%, transparent),
          transparent
        );
        color: var(--on-scrim);
        display: flex;
        flex-direction: column;
        gap: 4px;
        z-index: var(--z-raise);
      }

      .short-tile app-video-watched-overlays {
        z-index: calc(var(--z-raise) + 1);
      }

      .short-tile app-video-watched-overlays ::ng-deep .watched-badge {
        display: none;
      }

      .short-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .short-meta-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .tile-avatar {
        width: 16px;
        height: 16px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .tile-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 9px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .short-meta {
        font-size: 11px;
        color: var(--on-scrim-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }

      .pagination-error-wrap {
        margin-top: 16px;
      }

      .load-more-wrap {
        margin-top: 14px;
      }

      .load-more-skeletons {
        margin-top: 6px;
      }

      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }

      /* In-page Fullscreen Vertical Shorts Stage */
      .shorts-stage {
        height: calc(100dvh - var(--shell-bottom-offset, 0px) - var(--shell-top-offset));
        background-color: var(--bg);
        color: var(--on-surface);
        display: flex;
        flex-direction: column;
        padding: 10px 12px;
        gap: 8px;
        overflow: hidden;
        touch-action: none;
      }

      @media (min-width: 600px) {
        .shorts-stage {
          padding: 16px 24px;
          gap: 10px;
        }
      }

      .stage-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
        flex-wrap: nowrap;
      }

      .stage-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-body-sm, 13px);
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
        max-width: calc(100% - 76px);
        flex-shrink: 1;
      }

      .stage-pill:active {
        opacity: 0.82;
      }

      @media (hover: hover) {
        .stage-pill:hover {
          background-color: var(--surface-elevated);
        }
      }

      .stage-counter {
        font-size: var(--text-label-md, 12px);
        font-weight: 600;
        color: var(--on-surface-muted);
        white-space: nowrap;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .stage-center {
        flex: 1;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }

      @media (min-width: 600px) {
        .stage-center {
          gap: 14px;
        }
      }

      .stage-center.transition-exit-next,
      .stage-center.transition-exit-prev,
      .stage-center.transition-enter-next,
      .stage-center.transition-enter-prev {
        will-change: transform, opacity;
      }

      .stage-center.transition-exit-next {
        animation: shorts-exit-next 180ms var(--ease-accelerate) both;
      }

      .stage-center.transition-exit-prev {
        animation: shorts-exit-prev 180ms var(--ease-accelerate) both;
      }

      .stage-center.transition-enter-next {
        animation: shorts-enter-next 220ms var(--ease-decelerate) both;
      }

      .stage-center.transition-enter-prev {
        animation: shorts-enter-prev 220ms var(--ease-decelerate) both;
      }

      @keyframes shorts-exit-next {
        to {
          transform: translate3d(0, -110%, 0);
          opacity: 0.35;
        }
      }

      @keyframes shorts-exit-prev {
        to {
          transform: translate3d(0, 110%, 0);
          opacity: 0.35;
        }
      }

      @keyframes shorts-enter-next {
        from {
          transform: translate3d(0, 110%, 0);
          opacity: 0.35;
        }
        to {
          transform: translate3d(0, 0, 0);
          opacity: 1;
        }
      }

      @keyframes shorts-enter-prev {
        from {
          transform: translate3d(0, -110%, 0);
          opacity: 0.35;
        }
        to {
          transform: translate3d(0, 0, 0);
          opacity: 1;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .stage-center.transition-exit-next,
        .stage-center.transition-exit-prev,
        .stage-center.transition-enter-next,
        .stage-center.transition-enter-prev {
          animation-duration: 1ms;
        }
      }

      .vertical-player {
        position: relative;
        width: min(
          calc(100% - 48px),
          calc((100dvh - var(--shell-bottom-offset, 0px) - var(--shell-top-offset) - 84px) * 9 / 16),
          440px
        );
        height: auto;
        max-height: 780px;
        aspect-ratio: 9 / 16;
        background-color: var(--scrim);
        border-radius: var(--radius-lg);
        overflow: hidden;
        box-shadow: var(--shadow-3);
      }

      @media (min-width: 600px) {
        .vertical-player {
          width: min(
            calc(100% - 60px),
            calc((100dvh - var(--shell-bottom-offset, 0px) - var(--shell-top-offset) - 84px) * 9 / 16),
            440px
          );
        }
      }

      .player-error-overlay {
        position: absolute;
        inset: 0;
        z-index: calc(var(--z-raise) + 2);
        background-color: color-mix(in srgb, var(--scrim) 90%, transparent);
        color: var(--on-scrim);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 24px;
        text-align: center;
      }

      .player-error-icon {
        font-size: 40px;
        color: var(--error);
      }

      .player-error-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .player-error-message {
        margin: 0;
        font-size: 13px;
        color: var(--on-scrim-muted);
      }

      .player-error-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        margin-top: 6px;
      }

      .player-recovery-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: var(--radius-pill);
        border: 1px solid color-mix(in srgb, var(--on-scrim) 28%, transparent);
        background-color: color-mix(in srgb, var(--on-scrim) 12%, transparent);
        color: var(--on-scrim);
        font-size: 13px;
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
      }

      .player-recovery-btn.primary {
        background-color: var(--accent);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .feed-progress-rail {
        position: absolute;
        top: 12px;
        bottom: 12px;
        right: 4px;
        width: 3px;
        border-radius: var(--radius-pill);
        background-color: color-mix(in srgb, var(--on-scrim) 24%, transparent);
        pointer-events: none;
        z-index: calc(var(--z-raise) + 1);
        overflow: hidden;
      }

      .feed-progress-fill {
        width: 100%;
        background-color: var(--accent);
        border-radius: var(--radius-pill);
        transition: height var(--dur-normal) var(--ease-standard);
      }

      .short-media {
        width: 100%;
        height: 100%;
        border: none;
        display: block;
      }

      .embed-gesture-surface {
        position: absolute;
        inset: 0 0 96px;
        z-index: var(--z-raise);
        pointer-events: none;
      }

      .gesture-zone {
        position: absolute;
        display: block;
        background: transparent;
        pointer-events: auto;
        touch-action: none;
      }

      .gesture-zone-top {
        inset: 0 0 auto;
        height: 16%;
      }

      .gesture-zone-left,
      .gesture-zone-right {
        top: 16%;
        bottom: 0;
        width: 18%;
      }

      .gesture-zone-left {
        left: 0;
      }

      .gesture-zone-right {
        right: 0;
      }

      .heart-burst {
        position: absolute;
        inset: 50% auto auto 50%;
        transform: translate(-50%, -50%);
        z-index: calc(var(--z-raise) + 3);
        pointer-events: none;
        animation: heart-burst-pop 650ms var(--ease-decelerate) forwards;
      }

      .heart-burst .material-symbols-rounded {
        font-size: 84px;
        color: var(--favourite);
        filter: drop-shadow(0 4px 16px color-mix(in srgb, var(--scrim) 55%, transparent));
      }

      @keyframes heart-burst-pop {
        0% {
          opacity: 0;
          transform: translate(-50%, -50%) scale(0.4);
        }
        25% {
          opacity: 1;
          transform: translate(-50%, -50%) scale(1.15);
        }
        60% {
          opacity: 1;
          transform: translate(-50%, -50%) scale(0.95);
        }
        100% {
          opacity: 0;
          transform: translate(-50%, -50%) scale(1.25);
        }
      }

      .bottom-overlay {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: calc(var(--z-raise) + 1);
        padding: 36px 14px 14px;
        background: linear-gradient(
          to top,
          color-mix(in srgb, var(--scrim) 88%, transparent),
          transparent
        );
        color: var(--on-scrim);
        pointer-events: none;
      }

      .channel-row,
      .follow-btn,
      .channel-link {
        pointer-events: auto;
      }

      .channel-row {
        display: flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: 6px;
        margin-bottom: 6px;
        min-width: 0;
      }

      .overlay-avatar {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
        border: 1px solid color-mix(in srgb, var(--on-scrim) 24%, transparent);
      }

      .overlay-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: 12px;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .channel-link {
        flex: 1 1 auto;
        font-size: var(--text-body-sm, 13px);
        font-weight: 700;
        color: var(--on-scrim);
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-decoration: none;
      }

      .follow-btn {
        padding: 4px 10px;
        border-radius: var(--radius-pill);
        background-color: color-mix(in srgb, var(--scrim) 48%, transparent);
        border: 1px solid color-mix(in srgb, var(--on-scrim) 24%, transparent);
        color: var(--on-scrim);
        font-size: var(--text-label-md, 12px);
        font-weight: 600;
        white-space: nowrap;
        flex-shrink: 0;
      }

      .follow-btn.active {
        background-color: var(--accent);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .overlay-title {
        margin: 0;
        font-size: 13px;
        line-height: 1.35;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .watch-sermon-cta {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-top: 8px;
        padding: 6px 12px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
        pointer-events: auto;
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .watch-sermon-cta .material-symbols-rounded {
        font-size: 16px;
      }

      .watch-sermon-cta:focus-visible {
        outline: var(--border-focus) solid var(--on-scrim);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .watch-sermon-cta:hover {
          opacity: 0.92;
        }
      }

      .playback-progress-wrap {
        margin-top: 10px;
      }

      .playback-progress-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background-color: color-mix(in srgb, var(--on-scrim) 25%, transparent);
        overflow: hidden;
      }

      .playback-progress-fill {
        height: 100%;
        background-color: var(--accent);
        border-radius: var(--radius-pill);
        transition: width 120ms linear;
      }

      .playback-time-row {
        display: flex;
        justify-content: space-between;
        margin-top: 4px;
        font-size: 11px;
        font-weight: 600;
        color: var(--on-scrim-muted);
      }

      .side-rail {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        max-height: 100%;
        overflow-y: auto;
        scrollbar-width: none;
        padding: 2px;
        flex-shrink: 0;
      }

      .side-rail::-webkit-scrollbar {
        display: none;
      }

      .rail-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .rail-label {
        font-size: 10px;
        font-weight: 600;
        line-height: 1.15;
        color: var(--on-surface-muted);
        text-align: center;
        white-space: nowrap;
      }

      .rail-btn {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (min-width: 600px) {
        .side-rail {
          gap: 10px;
        }

        .rail-btn {
          width: 44px;
          height: 44px;
        }
      }

      .rail-btn.active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        border-color: var(--accent);
      }

      .rail-btn.rail-favourite.active {
        background-color: var(--favourite-soft, color-mix(in srgb, var(--favourite) 16%, transparent));
        color: var(--favourite);
        border-color: var(--favourite);
      }

      .rail-btn.rail-watch-later.active {
        background-color: var(--watch-later-soft, color-mix(in srgb, var(--watch-later) 16%, transparent));
        color: var(--watch-later);
        border-color: var(--watch-later);
      }

      .rail-btn:active:not([disabled]),
      .follow-btn:active,
      .player-recovery-btn:active {
        transform: scale(0.95);
      }

      @media (hover: hover) {
        .rail-btn:hover:not([disabled]) {
          background-color: var(--accent-soft);
          color: var(--accent-text);
          border-color: var(--accent);
        }

        .rail-btn.rail-favourite:hover:not([disabled]) {
          background-color: var(--favourite-soft, color-mix(in srgb, var(--favourite) 16%, transparent));
          color: var(--favourite);
          border-color: var(--favourite);
        }

        .rail-btn.rail-watch-later:hover:not([disabled]) {
          background-color: var(--watch-later-soft, color-mix(in srgb, var(--watch-later) 16%, transparent));
          color: var(--watch-later);
          border-color: var(--watch-later);
        }
      }

      @media (pointer: coarse) {
        .rail-btn,
        .icon-btn {
          min-width: var(--touch-min);
          min-height: var(--touch-min);
        }

        .stage-pill,
        .shorts-filter-strip .pill-chip {
          min-height: var(--control-md);
        }

        .follow-btn {
          min-height: var(--control-sm);
        }
      }

      .rail-btn[disabled] {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .status-msg {
        text-align: center;
        padding: 36px 0;
        color: var(--on-surface-muted);
      }

      .empty-state {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 36px 24px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        text-align: center;
      }

      .empty-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .muted {
        margin: 0;
        color: var(--on-surface-muted);
      }

      .details-backdrop {
        z-index: var(--z-modal-backdrop);
      }

      .details-modal {
        max-width: 460px;
        width: calc(100% - 32px);
        padding: 16px;
        gap: 12px;
        z-index: var(--z-modal);
      }

      .details-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .details-head h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .details-body {
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: 60vh;
        overflow-y: auto;
      }

      .details-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        line-height: 1.35;
      }

      .details-meta {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .details-desc {
        margin: 0;
        font-size: 13px;
        line-height: 1.5;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .details-source-link {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        margin-top: 4px;
        padding: 10px 16px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 13px;
        font-weight: 700;
        text-decoration: none;
      }
    `,
  ],
})
export class ShortsComponent implements OnInit, OnDestroy {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  readonly appName = AppConfig.appName;
  readonly videos = inject(VideoService);
  readonly library = inject(VideoLibraryService);
  readonly notes = inject(VideoNotesService);
  private readonly audioPlayer = inject(AudioPlayerService);
  private readonly playerService = inject(VideoPlayerService);
  private readonly toast = inject(ToastService);
  private readonly analytics = inject(WebAnalyticsService);
  @ViewChild('shortVideo') private shortVideoRef?: ElementRef<HTMLVideoElement>;
  private readonly shellVisibility = inject(ShellVisibilityService);
  private lastShortSavedSec = -1;

  readonly isMuted = signal<boolean>(false);
  readonly isPaused = signal<boolean>(false);
  readonly playbackError = signal<string | null>(null);
  readonly shortCurrentTime = signal<number>(0);
  readonly shortDuration = signal<number>(0);
  readonly shortProgressPercent = computed(() => {
    const dur = this.shortDuration();
    if (!Number.isFinite(dur) || dur <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((this.shortCurrentTime() / dur) * 100)));
  });
  readonly feedProgressPercent = computed(() => {
    const total = this.visibleShorts().length;
    const idx = this.activeIndex();
    if (total <= 0 || idx === null) return 0;
    return Math.min(100, Math.max(0, Math.round(((idx + 1) / total) * 100)));
  });

  formatShortTime(seconds: number): string {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  private resetPlaybackState(): void {
    this.isPaused.set(false);
    this.playbackError.set(null);
    this.shortCurrentTime.set(0);
    this.shortDuration.set(0);
    this.lastShortSavedSec = -1;
  }

  onShortLoadedMetadata(event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    this.shortDuration.set(el.duration);
    this.playbackError.set(null);
  }

  onShortVolumeChange(event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    if (!el) return;
    this.isMuted.set(el.muted);
  }

  onShortMediaError(): void {
    this.isPaused.set(true);
    this.playbackError.set('The video stream could not be loaded. Please try again or skip to the next Short.');
  }

  retryPlayback(): void {
    this.playbackError.set(null);
    this.isPaused.set(false);
    const el = this.shortVideoRef?.nativeElement;
    if (el) {
      el.load();
      void el.play()?.catch(() => {});
    }
  }

  toggleMute(): void {
    const next = !this.isMuted();
    this.isMuted.set(next);
    const el = this.shortVideoRef?.nativeElement;
    if (el) {
      el.muted = next;
    }
  }

  togglePlayPause(): void {
    const el = this.shortVideoRef?.nativeElement;
    if (!el) {
      this.isPaused.set(!this.isPaused());
      return;
    }
    if (el.paused) {
      this.isPaused.set(false);
      void el.play()?.catch(() => {});
    } else {
      el.pause();
      this.isPaused.set(true);
    }
  }

  onShortVideoTimeUpdate(event: Event, short: Video): void {
    const el = event.target as HTMLVideoElement | null;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    this.shortCurrentTime.set(el.currentTime);
    this.shortDuration.set(el.duration);
    const pos = Math.floor(el.currentTime);
    const dur = Math.floor(el.duration);
    if (pos !== this.lastShortSavedSec && (pos % 2 === 0 || pos >= dur - 10)) {
      this.lastShortSavedSec = pos;
      this.library.recordProgress(short, pos, dur);
    }
  }
  readonly noteOpen = signal(false);
  readonly detailsOpen = signal(false);
  readonly filterSheetOpen = signal(false);
  readonly heartBurstVisible = signal(false);
  private heartBurstTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTapAt = 0;

  readonly currentShortNote = computed(() => {
    const s = this.activeShort();
    return s ? this.notes.getNote('short', s.id) : null;
  });

  hasShortNote(id: string): boolean {
    return this.notes.hasNote('short', id);
  }

  saveShortNote(text: string): void {
    const s = this.activeShort();
    if (!s) return;
    this.notes.saveNote('short', s.id, text, s.channelTitle);
    this.noteOpen.set(false);
  }

  deleteShortNote(): void {
    const s = this.activeShort();
    if (!s) return;
    this.notes.deleteNote('short', s.id);
    this.noteOpen.set(false);
  }
  readonly channelService = inject(ChannelService);
  readonly curated = inject(CuratedVideosService);
  readonly userSync = inject(UserSyncService);

  readonly skeletonItems = [1, 2, 3, 4, 5, 6, 7, 8];
  readonly loadMoreSkeletonItems = [1, 2, 3, 4];

  readonly activeIndex = signal<number | null>(null);
  readonly selectedChannelIds = signal<Set<string>>(new Set());
  readonly selectedGroupIds = signal<Set<string>>(new Set());
  readonly selectedChannelIdList = computed(() => [...this.selectedChannelIds()]);
  readonly selectedGroupIdList = computed(() => [...this.selectedGroupIds()]);
  readonly statusFilter = signal<'all' | 'watched' | 'unwatched' | 'in_progress' | 'favourite'>('all');
  private readonly playerShorts = signal<Video[] | null>(null);
  private openedFromSearch = false;
  readonly hasActiveFilter = computed(
    () =>
      this.statusFilter() !== 'all' ||
      this.selectedChannelIds().size > 0 ||
      this.selectedGroupIds().size > 0,
  );
  readonly activeSheetFilterCount = computed(() => {
    let count = this.selectedChannelIds().size + this.selectedGroupIds().size;
    const status = this.statusFilter();
    if (status === 'watched' || status === 'unwatched' || status === 'in_progress') count++;
    return count;
  });
  readonly sheetWatchStatus = computed<ContentFilterWatchStatus>(() => {
    const s = this.statusFilter();
    if (s === 'watched' || s === 'unwatched' || s === 'in_progress') return s;
    return 'all';
  });
  readonly shortGroups = computed(() =>
    this.curated.publicGroups().filter((g) => g.shortCount > 0),
  );
  readonly filterGroupOptions = computed<ContentFilterGroupOption[]>(() =>
    this.shortGroups().map((g) => ({
      id: g.id,
      name: g.name,
      iconName: g.iconName,
      iconColor: g.iconColor,
      videoCount: g.shortCount,
    })),
  );
  readonly shortChannels = computed(() => {
    const subscribed = this.channelService.subscribedChannels();
    const anyHasShortsFlag = subscribed.some((ch) => ch.hasShorts === true);
    const channelsWithLoadedShorts = new Set(
      this.videos.shorts().map((short) => short.channelId),
    );
    if (anyHasShortsFlag) {
      return subscribed.filter(
        (channel) => channel.hasShorts || channelsWithLoadedShorts.has(channel.id),
      );
    }
    return subscribed.filter((channel) =>
      channelsWithLoadedShorts.has(channel.id),
    );
  });
  readonly topShortChannels = computed(() => this.shortChannels().slice(0, 3));
  readonly visibleShorts = computed(() => {
    const channelIds = this.selectedChannelIds();
    const status = this.statusFilter();
    this.userSync.remoteState();
    this.userSync.pendingOps();
    const active = this.activeIndex() !== null ? this.playerShorts() : null;
    let shorts = active;
    if (!shorts && status === 'favourite') {
      const byId = new Map<string, Video>();
      for (const item of this.userSync.favouriteItems('favourite_short')) {
        const short = normalizeVideo(item);
        if (short.id && short.title) byId.set(short.id, short);
      }
      const ids = this.userSync.favouriteIds('favourite_short');
      for (const short of this.videos.shorts()) if (ids.has(short.id)) byId.set(short.id, short);
      shorts = [...byId.values()];
    }
    shorts ??= this.videos.shorts();
    if (channelIds.size > 0) {
      shorts = shorts.filter((short) => channelIds.has(short.channelId));
    }
    if (status === 'watched') {
      shorts = shorts.filter((short) => this.library.isWatched(short.id));
    } else if (status === 'unwatched') {
      shorts = shorts.filter((short) => !this.library.isWatched(short.id));
    } else if (status === 'in_progress') {
      shorts = shorts.filter((short) => this.library.isInProgress(short.id));
    }
    return shorts;
  });
  readonly transitionPhase = signal<'idle' | 'exit' | 'enter'>('idle');
  readonly transitionDirection = signal<'next' | 'prev'>('next');
  private readonly requestedShortId = signal<string | null>(
    this.extractRequestedShortId(this.route.snapshot.queryParamMap),
  );
  private accumulatedWheelDelta = 0;
  private wheelGestureLocked = false;
  private wheelGestureResetTimer: ReturnType<typeof setTimeout> | null = null;
  private touchStartY: number | null = null;
  private lastLoadedSubKey = [...this.channelService.subscribedIds()].sort().join(',');

  constructor() {
    this.applyNavigationState();

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = this.extractRequestedShortId(params);
      if (id) {
        this.requestedShortId.set(id);
      }
    });

    effect(() => {
      const playing = this.activeShort() !== null;
      untracked(() => {
        this.shellVisibility.setShortPlaying(playing);
      });
    });

    effect(() => {
      const shortId = this.requestedShortId();
      if (!shortId) return;
      if (this.openedFromSearch && this.playerShorts() !== null) {
        this.requestedShortId.set(null);
        return;
      }

      const currentVisible = this.visibleShorts();
      const visibleIndex = currentVisible.findIndex((short) => short.id === shortId);
      const targetList =
        visibleIndex >= 0 ? currentVisible : this.videos.shorts();
      const index =
        visibleIndex >= 0
          ? visibleIndex
          : targetList.findIndex((short) => short.id === shortId);

      if (index >= 0) {
        this.audioPlayer.pause();
        this.playerService.closeMiniPlayer();
        if (visibleIndex < 0) {
          this.selectedChannelIds.set(new Set());
          this.selectedGroupIds.set(new Set());
          this.statusFilter.set('all');
        }
        this.playerShorts.set([...targetList]);
        this.activeIndex.set(index);
        this.requestedShortId.set(null);
      }
    });

    effect(() => {
      const allShorts = this.videos.shorts();
      const isStageActive = this.activeIndex() !== null;
      if (!isStageActive) return;
      untracked(() => {
        if (this.openedFromSearch || this.statusFilter() === 'favourite') return;
        const current = this.playerShorts();
        if (!current) return;
        const seen = new Set(current.map((s) => s.id));
        const additions = allShorts.filter((s) => !seen.has(s.id));
        if (additions.length > 0) {
          this.playerShorts.set([...current, ...additions]);
        }
      });
    });

    effect(() => {
      const subKey = [...this.channelService.subscribedIds()].sort().join(',');
      if (subKey !== this.lastLoadedSubKey && this.activeIndex() === null) {
        this.lastLoadedSubKey = subKey;
        if (this.selectedChannelIds().size === 0 && this.selectedGroupIds().size === 0) {
          untracked(() => {
            void this.videos.fetchShorts(true);
          });
        }
      }
    });
  }

  private applyNavigationState(): void {
    const navState =
      this.router.getCurrentNavigation()?.extras?.state ??
      (typeof history !== 'undefined' ? (history.state as Record<string, unknown> | null) : null);
    if (!navState || typeof navState !== 'object') return;

    const rawList = navState['initialShorts'];
    if (!Array.isArray(rawList) || rawList.length === 0) return;

    const shorts = rawList
      .map((item) => normalizeVideo(item as Record<string, unknown>))
      .filter((v) => Boolean(v.id));
    if (shorts.length === 0) return;

    const rawIndex = navState['initialIndex'];
    const rawShortId = typeof navState['shortId'] === 'string' ? navState['shortId'].trim() : '';
    let idx = 0;
    if (typeof rawIndex === 'number' && Number.isFinite(rawIndex)) {
      idx = Math.max(0, Math.min(shorts.length - 1, Math.trunc(rawIndex)));
    } else if (rawShortId) {
      const match = shorts.findIndex(
        (s) => s.id === rawShortId || s.sourceVideoId === rawShortId,
      );
      if (match >= 0) idx = match;
    }

    this.openedFromSearch = true;
    this.audioPlayer.pause();
    this.playerService.closeMiniPlayer();
    this.playerShorts.set(shorts);
    this.activeIndex.set(idx);
    this.requestedShortId.set(null);
  }

  readonly activeShort = computed<Video | null>(() => {
    const idx = this.activeIndex();
    if (idx === null) return null;
    return this.visibleShorts()[idx] ?? null;
  });

  readonly activeEmbedUrl = computed<SafeResourceUrl | null>(() => {
    const v = this.activeShort();
    if (!v || v.streamUrl) return null;
    const id = encodeURIComponent(v.id);
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&playsinline=1&loop=1&playlist=${id}`,
    );
  });

  formatViews = formatViewCount;

  formatViewsCompact(views: number): string {
    if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M`;
    if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K`;
    return `${views}`;
  }

  sermonStartParam(short: Video): { start: number } | null {
    const start = short.clipStartTime;
    if (start !== undefined && Number.isFinite(start) && start > 0) {
      return { start: Math.floor(start) };
    }
    return null;
  }

  onEmbedDoubleTap(short: Video): void {
    this.triggerHeartBurst();
    if (!this.isShortFavourite(short.id)) {
      this.toggleShortFavourite(short);
    }
  }

  private triggerHeartBurst(): void {
    this.heartBurstVisible.set(false);
    if (this.heartBurstTimer !== null) {
      clearTimeout(this.heartBurstTimer);
    }
    queueMicrotask(() => {
      this.heartBurstVisible.set(true);
      this.heartBurstTimer = setTimeout(() => {
        this.heartBurstVisible.set(false);
        this.heartBurstTimer = null;
      }, 700);
    });
  }

  onFilterSheetApplied(selection: ContentFilterSelection): void {
    this.filterSheetOpen.set(false);
    const nextGroups = new Set(selection.groupIds);
    const nextChannels = new Set(selection.channelIds);
    this.selectedGroupIds.set(nextGroups);
    this.selectedChannelIds.set(nextChannels);
    this.statusFilter.set(selection.watchStatus);
    void this.videos.fetchShorts(
      true,
      [...nextGroups],
      nextChannels.size > 0 ? [...nextChannels] : undefined,
    );
  }

  openShort(index: number): void {
    const shorts = this.visibleShorts();
    if (index < 0 || index >= shorts.length) return;
    this.audioPlayer.pause();
    this.playerService.closeMiniPlayer();
    this.resetPlaybackState();
    this.playerShorts.set([...shorts]);
    this.activeIndex.set(index);
  }

  isShortFavourite(id: string): boolean { return this.userSync.isFavourite('favourite_short', id); }
  toggleShortFavourite(short: Video): void {
    const nextFavourite = !this.isShortFavourite(short.id);
    const applied = this.userSync.setFavourite({
      itemType: 'favourite_short',
      itemId: short.id,
      favourite: nextFavourite,
      payloadSnapshot: {
        id: short.id,
        title: short.title,
        thumbnailUrl: short.thumbnailUrl,
        channelId: short.channelId,
        channelTitle: short.channelTitle,
        duration: short.duration,
        viewCount: short.viewCount,
        publishedAt: short.publishedAt,
        type: short.type,
      },
    });
    if (!applied) {
      this.toast.show('Sign in to favourite Shorts', 'info');
      return;
    }
    this.toast.show(
      nextFavourite ? 'Saved to Favourites' : 'Removed from Favourites',
      'success',
    );
  }

  isShortSaved(id: string): boolean {
    return this.library.isWatchLater(id);
  }

  toggleWatchLater(short: Video): void {
    const saved = this.library.toggleWatchLater(short);
    this.toast.show(
      saved ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
  }
  toggleFavouriteFilter(): void {
    this.selectShortStatus('favourite');
    this.activeIndex.set(null);
    this.playerShorts.set(null);
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.detailsOpen()) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.detailsOpen.set(false);
      }
      return;
    }
    if (this.noteOpen()) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.noteOpen.set(false);
      }
      return;
    }
    if (this.activeIndex() === null) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.exitStage();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prev();
    } else if (event.key === 'm' || event.key === 'M') {
      if (this.activeShort()?.streamUrl) {
        event.preventDefault();
        this.toggleMute();
      }
    } else if (event.key === ' ' || event.key === 'k' || event.key === 'K') {
      if (this.activeShort()?.streamUrl) {
        event.preventDefault();
        this.togglePlayPause();
      }
    }
  }

  onStageWheel(event: WheelEvent): void {
    if (this.activeIndex() === null) return;

    const delta =
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY;
    if (delta === 0) return;

    event.preventDefault();
    this.armWheelGestureReset();

    if (this.wheelGestureLocked) return;
    if (this.transitionPhase() !== 'idle') {
      this.accumulatedWheelDelta = 0;
      this.wheelGestureLocked = true;
      return;
    }

    const normalizedDelta =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? delta * 40
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? delta * window.innerHeight
          : delta;
    this.accumulatedWheelDelta += normalizedDelta;
    if (Math.abs(this.accumulatedWheelDelta) < 48) return;

    const direction = this.accumulatedWheelDelta > 0 ? 'next' : 'prev';
    this.accumulatedWheelDelta = 0;
    this.wheelGestureLocked = true;
    this.navigateShort(direction);
  }

  private armWheelGestureReset(): void {
    if (this.wheelGestureResetTimer !== null) {
      clearTimeout(this.wheelGestureResetTimer);
    }
    this.wheelGestureResetTimer = setTimeout(() => {
      this.wheelGestureLocked = false;
      this.accumulatedWheelDelta = 0;
      this.wheelGestureResetTimer = null;
    }, 500);
  }

  onPlayerWheel(event: WheelEvent): void {
    event.stopPropagation();
    this.onStageWheel(event);
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartY = event.touches[0]?.clientY ?? null;
  }

  onPlayerTouchStart(event: TouchEvent): void {
    event.stopPropagation();
    this.onTouchStart(event);
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.transitionPhase() !== 'idle') return;
    if (this.touchStartY === null) return;
    const endY = event.changedTouches[0]?.clientY ?? this.touchStartY;
    const dy = endY - this.touchStartY;
    this.touchStartY = null;
    if (Math.abs(dy) < 40) return;
    if (dy < 0) {
      this.next();
    } else {
      this.prev();
    }
  }

  onPlayerTouchEnd(event: TouchEvent, short?: Video): void {
    event.stopPropagation();
    const startY = this.touchStartY;
    const endY = event.changedTouches[0]?.clientY ?? startY;
    const moved = startY !== null && Math.abs(endY! - startY) >= 12;
    if (short && !moved) {
      const now = Date.now();
      if (now - this.lastTapAt < 300) {
        this.lastTapAt = 0;
        this.touchStartY = null;
        this.onEmbedDoubleTap(short);
        return;
      }
      this.lastTapAt = now;
    }
    this.onTouchEnd(event);
  }

  ngOnInit(): void {
    this.audioPlayer.pause();
    this.playerService.closeMiniPlayer();
    void this.videos.fetchShorts();
    void this.channelService.loadSubscriptions();
    void this.channelService.fetchChannels();
    void this.curated.fetchPublicGroups().catch(() => {});
  }

  refreshShorts(): void {
    const groupIds = [...this.selectedGroupIds()];
    const channelIds = [...this.selectedChannelIds()];
    void this.videos.fetchShorts(
      true,
      groupIds,
      channelIds.length > 0 ? channelIds : undefined,
    );
  }

  loadMoreShorts(): void {
    const groupIds = [...this.selectedGroupIds()];
    const channelIds = [...this.selectedChannelIds()];
    void this.videos.fetchShorts(
      false,
      groupIds,
      channelIds.length > 0 ? channelIds : undefined,
    );
  }

  resetFilters(): void {
    const hadServerFilter =
      this.selectedChannelIds().size > 0 || this.selectedGroupIds().size > 0;
    this.statusFilter.set('all');
    this.selectedChannelIds.set(new Set());
    this.selectedGroupIds.set(new Set());
    this.resetStageGestures();
    if (hadServerFilter || this.videos.shorts().length === 0) {
      void this.videos.fetchShorts(true);
    }
  }

  ngOnDestroy(): void {
    this.shellVisibility.setShortPlaying(false);
    if (this.wheelGestureResetTimer !== null) {
      clearTimeout(this.wheelGestureResetTimer);
    }
    if (this.heartBurstTimer !== null) {
      clearTimeout(this.heartBurstTimer);
    }
  }

  exitStage(): void {
    this.noteOpen.set(false);
    this.detailsOpen.set(false);
    this.resetPlaybackState();
    if (this.openedFromSearch) {
      this.openedFromSearch = false;
      this.activeIndex.set(null);
      this.playerShorts.set(null);
      if (typeof window !== 'undefined' && window.history.length > 1) {
        this.location.back();
      } else {
        void this.router.navigateByUrl('/search');
      }
      return;
    }
    this.activeIndex.set(null);
    this.playerShorts.set(null);
    const subKey = [...this.channelService.subscribedIds()].sort().join(',');
    if (subKey !== this.lastLoadedSubKey) {
      this.lastLoadedSubKey = subKey;
      void this.videos.fetchShorts(true);
    }
  }

  isFollowing(channelId: string): boolean {
    return this.channelService.subscribedIds().includes(channelId);
  }

  selectShortStatus(status: 'all' | 'watched' | 'unwatched' | 'in_progress' | 'favourite'): void {
    const next =
      status !== 'all' && this.statusFilter() === status ? 'all' : status;
    this.statusFilter.set(next);
    if (next === 'all') {
      const hadServerFilter =
        this.selectedChannelIds().size > 0 || this.selectedGroupIds().size > 0;
      this.selectedChannelIds.set(new Set());
      this.selectedGroupIds.set(new Set());
      if (hadServerFilter) {
        void this.videos.fetchShorts(true);
      }
    }
  }

  selectShortGroup(groupId: string): void {
    const next = new Set(this.selectedGroupIds());
    if (!next.delete(groupId)) {
      next.add(groupId);
    }
    if (this.activeIndex() !== null) {
      this.playerShorts.set(null);
      this.transitionPhase.set('idle');
    }
    this.selectedGroupIds.set(next);
    if (this.statusFilter() === 'favourite') {
      this.statusFilter.set('all');
    }
    this.resetStageGestures();
    const channelIds = [...this.selectedChannelIds()];
    void this.videos.fetchShorts(
      true,
      [...next],
      channelIds.length > 0 ? channelIds : undefined,
    );
  }

  selectShortChannel(channelId: string | null): void {
    const next = new Set(this.selectedChannelIds());
    if (channelId === null) {
      next.clear();
    } else if (!next.delete(channelId)) {
      next.add(channelId);
    }
    const currentShortId = this.activeShort()?.id;
    if (this.activeIndex() !== null) this.playerShorts.set(null);
    this.selectedChannelIds.set(next);
    if (next.size > 0 && this.statusFilter() === 'favourite') {
      this.statusFilter.set('all');
    }

    const filteredShorts =
      next.size > 0
        ? this.videos.shorts().filter((short) => next.has(short.channelId))
        : this.videos.shorts();

    if (this.activeIndex() !== null) {
      const currentIndex = filteredShorts.findIndex(
        (short) => short.id === currentShortId,
      );
      this.activeIndex.set(
        currentIndex >= 0 ? currentIndex : filteredShorts.length > 0 ? 0 : null,
      );
      this.transitionPhase.set('idle');
    }

    this.resetStageGestures();
    void this.videos.fetchShorts(
      true,
      [...this.selectedGroupIds()],
      next.size > 0 ? [...next] : undefined,
    );
  }

  private extractRequestedShortId(params: { get(name: string): string | null }): string | null {
    return (
      params.get('shortId')?.trim() ||
      params.get('id')?.trim() ||
      params.get('videoId')?.trim() ||
      null
    );
  }

  private resetStageGestures(): void {
    this.accumulatedWheelDelta = 0;
    this.wheelGestureLocked = false;
    if (this.wheelGestureResetTimer !== null) {
      clearTimeout(this.wheelGestureResetTimer);
      this.wheelGestureResetTimer = null;
    }
  }

  prev(): void {
    this.navigateShort('prev');
  }

  next(): void {
    this.navigateShort('next');
  }

  onPlayerAnimationEnd(event: AnimationEvent): void {
    if (event.target !== event.currentTarget) return;

    if (this.transitionPhase() === 'exit') {
      const index = this.activeIndex();
      const targetIndex =
        index === null
          ? null
          : this.transitionDirection() === 'next'
            ? index + 1
            : index - 1;
      if (
        targetIndex !== null &&
        targetIndex >= 0 &&
        targetIndex < this.visibleShorts().length
      ) {
        this.resetPlaybackState();
        this.activeIndex.set(targetIndex);
      }
      this.transitionPhase.set('enter');
    } else if (this.transitionPhase() === 'enter') {
      this.transitionPhase.set('idle');
    }
  }

  private navigateShort(direction: 'next' | 'prev'): void {
    const index = this.activeIndex();
    if (index === null || this.transitionPhase() !== 'idle') return;

    const list = this.visibleShorts();
    const targetIndex = direction === 'next' ? index + 1 : index - 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    this.transitionDirection.set(direction);
    this.transitionPhase.set('exit');
    this.analytics.trackFeatureAction('shorts', 'short_swipe', {
      direction,
      shortId: list[targetIndex]?.id,
    });

    if (direction === 'next') {
      if (index + 3 >= list.length && this.videos.shortsHasMore()) {
        this.loadMoreShorts();
      }
    }
  }

  shareShort(v: Video): void {
    const url = `${window.location.origin}/watch/${encodeURIComponent(v.id)}`;
    const copyFallback = () => {
      void navigator.clipboard?.writeText(url).then(() => {
        this.toast.show('Link copied to clipboard', 'success');
      }).catch(() => {});
    };
    if (navigator.share) {
      void navigator.share({ title: v.title, url }).catch(copyFallback);
    } else {
      copyFallback();
    }
  }
}
