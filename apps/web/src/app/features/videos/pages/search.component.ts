import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { SaveToPlaylistModalService } from '../../../shared/ui/save-to-playlist-modal.service';
import { SearchLayoutComponent } from '../../../shared/ui/search-layout.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoWatchedOverlaysComponent } from '../../../shared/ui/video-watched-overlays.component';
import { MomentPlaybackContext } from '../models/moment-playback-context.model';
import { Video, formatTimeAgo, formatViewCount } from '../models/video.model';
import { formatMomentTime, getMomentThumbnailUrl } from '../services/moment-ranker';
import { PlaylistService } from '../services/playlist.service';
import { SermonMoment, SermonRagService, rankMomentPromptSources } from '../services/sermon-rag.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoService } from '../services/video.service';
import { WatchQueueService } from '../services/watch-queue.service';

type HistoryScope = 'video' | 'moments';
type SearchMode = 'ALL' | 'SHORT' | 'MOMENTS';

const MOMENT_RECENTS_STORAGE_KEY = 'ct_web_recent_searches_moments_v1';
const MAX_RECENT_SEARCHES = 20;

@Component({
  selector: 'app-search-page',
  standalone: true,
  imports: [
    SearchLayoutComponent,
    SearchRecentsComponent,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    VideoWatchedOverlaysComponent,
    FormsModule,
    RouterLink,
    InfiniteScrollTriggerDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="search-page max-width-box">
      <div class="media-search-heading">
        <h1 class="heading-title">{{ shortsOnlyMode() ? 'Search Shorts' : 'Search Videos' }}</h1>
        @if (!shortsOnlyMode()) {
          <button
            type="button"
            class="pill-chip moments-toggle-chip"
            [class.active]="momentsMode()"
            [attr.aria-pressed]="momentsMode()"
            (click)="toggleMomentsMode()"
          >
            @if (momentsMode()) {
              <span class="material-symbols-rounded chip-check" aria-hidden="true">check</span>
            }
            Moments
          </button>
        }
      </div>

      <app-search-layout
        #searchLayout
        [label]="shortsOnlyMode() ? 'Search Shorts' : 'Search Videos'"
        [placeholder]="shortsOnlyMode() ? 'Search shorts' : 'Search videos or moments'"
        [value]="draftQuery()"
        [docked]="true"
        [inlineSubmitIcon]="true"
        (valueChange)="draftQuery.set($event)"
        (submitted)="submitSearch()"
        (cleared)="clearSearch()"
      >
        @if (showsRecents()) {
          <app-search-recents
            [terms]="recentQueries()"
            [highlight]="draftQuery()"
            [typing]="draftQuery().trim().length > 0"
            [showClearAll]="true"
            [showFill]="true"
            emptyHint="Your recent searches will appear here."
            (picked)="submitSearch($event)"
            (filled)="onFillRecent($event)"
            (removed)="removeRecent($event)"
            (clearedAll)="clearRecents()"
          />
        } @else if (loading() && resultCount() === 0) {
          <div class="centered-spinner" role="status" aria-busy="true">
            <span class="spinner" aria-hidden="true"></span>
            <span class="sr-only">Searching...</span>
          </div>
        } @else if (errorMessage() && resultCount() === 0) {
          <ca-error-state [title]="errorMessage()!" (retry)="loadMore(true)" />
        } @else if (resultCount() === 0) {
          <ca-empty-state
            icon="search_off"
            [title]="'No results for &quot;' + query() + '&quot;'"
            description="Try different keywords or broaden your filter."
          />
          <div class="empty-actions">
            @if (momentsMode() || isShortsOnly()) {
              <button type="button" class="pill-chip active" (click)="tryAll()">Try All</button>
            }
            <button type="button" class="pill-chip" (click)="clearSearch()">Clear search</button>
          </div>
        } @else {
          @if (errorMessage()) {
            <ca-error-state [title]="errorMessage()!" (retry)="loadMore(true)" />
          }

          @if (momentResults().length > 0) {
            <section class="section">
              <div class="moments-header">
                <p class="moments-summary" role="status">
                  {{ momentResults().length }} {{ momentResults().length === 1 ? 'moment' : 'moments' }} for “{{ query() }}”
                </p>
                @if (momentPrompt().length > 0) {
                  <button
                    type="button"
                    class="ask-ai-banner"
                    (click)="askAiMoments()"
                  >
                    <span class="material-symbols-rounded ask-ai-icon" aria-hidden="true">auto_awesome</span>
                    <span class="ask-ai-label">Ask AI about these moments</span>
                    <span class="material-symbols-rounded ask-ai-chevron" aria-hidden="true">chevron_right</span>
                  </button>
                }
              </div>

              <div class="moments-grid">
                @for (m of momentResults(); track m.id; let idx = $index) {
                  <article class="moment-card">
                    <div class="moment-card-top">
                      <a
                        class="moment-main"
                        [routerLink]="['/watch', m.videoId]"
                        [queryParams]="{ t: m.startSeconds, q: query().trim() || null }"
                        [state]="momentNavState(idx)"
                        (click)="onMomentClick(m, idx)"
                      >
                        <div class="moment-thumb-wrap">
                          @if (momentThumbnail(m.videoId); as thumbUrl) {
                            <img
                              class="moment-thumb"
                              [src]="thumbUrl"
                              [alt]="m.title"
                              loading="lazy"
                              (error)="onMomentThumbError(m.videoId)"
                            />
                          } @else {
                            <span class="moment-thumb-fallback" aria-hidden="true">
                              <span class="material-symbols-rounded">play_arrow</span>
                            </span>
                          }
                        </div>
                        <div class="moment-meta">
                          <h3 class="moment-title">{{ m.title }}</h3>
                          <p class="moment-sub">
                            @if (m.speaker) {
                              {{ m.speaker }} · {{ formatTimestamp(m.startSeconds) }}
                            } @else {
                              {{ formatTimestamp(m.startSeconds) }}
                            }
                          </p>
                        </div>
                      </a>
                      <button
                        type="button"
                        class="moment-share-btn"
                        [attr.aria-label]="'Share moment from ' + m.title"
                        title="Share moment"
                        (click)="shareMoment(m)"
                      >
                        <span class="material-symbols-rounded" aria-hidden="true">share</span>
                      </button>
                    </div>
                    @if (m.text) {
                      <a
                        class="moment-quote-link"
                        [routerLink]="['/watch', m.videoId]"
                        [queryParams]="{ t: m.startSeconds, q: query().trim() || null }"
                        [state]="momentNavState(idx)"
                        (click)="onMomentClick(m, idx)"
                      >
                        <p class="moment-quote-inline">“{{ m.text }}”</p>
                      </a>
                    }
                  </article>
                }
              </div>
            </section>
          }

          @if (visibleShorts().length > 0 && !isShortsOnly()) {
            <section class="section">
              <div class="section-head">
                <h2 class="section-title">Shorts</h2>
                @if (visibleShorts().length > 3 && !selectionMode()) {
                  <button type="button" class="see-all-link see-all-btn" (click)="openAllShorts()">
                    See all
                  </button>
                }
              </div>
              <div class="shorts-shelf">
                @for (s of visibleShorts(); track s.id; let idx = $index) {
                  <a
                    class="short-card"
                    [class.dimmed]="selectionMode()"
                    [attr.aria-disabled]="selectionMode() ? 'true' : null"
                    [attr.tabindex]="selectionMode() ? -1 : null"
                    [routerLink]="['/shorts']"
                    [queryParams]="{ id: s.id }"
                    [state]="shortNavState(s.id, idx)"
                    (click)="selectionMode() && $event.preventDefault()"
                  >
                    <div class="short-thumb-wrap">
                      @if (!failedShortThumbIds().has(s.id) && s.thumbnailUrl) {
                        <img
                          class="short-thumb"
                          [src]="s.thumbnailUrl"
                          [alt]="s.title"
                          loading="lazy"
                          (error)="onShortThumbError(s.id)"
                        />
                      } @else {
                        <span class="short-thumb-fallback" aria-hidden="true">
                          <span class="material-symbols-rounded">broken_image</span>
                        </span>
                      }
                      @if (s.duration && s.duration !== '0:00') {
                        <span class="short-dur-badge">{{ s.duration }}</span>
                      }
                      <div class="short-overlay">
                        <h3 class="short-title">{{ s.title }}</h3>
                        @if (s.viewCount > 0) {
                          <p class="short-stats">{{ formatViews(s.viewCount) }}</p>
                        }
                      </div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }

          @if (visibleShorts().length > 0 && isShortsOnly()) {
            <section class="section">
              @if (!shortsOnlyMode()) {
                <h2 class="section-title">Shorts</h2>
              }
              <div class="shorts-grid">
                @for (s of visibleShorts(); track s.id; let idx = $index) {
                  <a
                    class="short-card"
                    [routerLink]="['/shorts']"
                    [queryParams]="{ id: s.id }"
                    [state]="shortNavState(s.id, idx)"
                  >
                    <div class="short-thumb-wrap">
                      @if (!failedShortThumbIds().has(s.id) && s.thumbnailUrl) {
                        <img
                          class="short-thumb"
                          [src]="s.thumbnailUrl"
                          [alt]="s.title"
                          loading="lazy"
                          (error)="onShortThumbError(s.id)"
                        />
                      } @else {
                        <span class="short-thumb-fallback" aria-hidden="true">
                          <span class="material-symbols-rounded">broken_image</span>
                        </span>
                      }
                      @if (s.duration && s.duration !== '0:00') {
                        <span class="short-dur-badge">{{ s.duration }}</span>
                      }
                      <div class="short-overlay">
                        <h3 class="short-title">{{ s.title }}</h3>
                        @if (s.viewCount > 0) {
                          <p class="short-stats">{{ formatViews(s.viewCount) }}</p>
                        }
                      </div>
                    </div>
                  </a>
                }
              </div>
              @if (hasMore()) {
                <div
                  class="load-more-wrap"
                  appInfiniteScrollTrigger
                  [disabled]="loading()"
                  (triggered)="loadMore(false)"
                >
                  @if (loading()) {
                    <div class="centered-spinner compact" role="status" aria-busy="true">
                      <span class="spinner" aria-hidden="true"></span>
                      <span class="sr-only">Loading more shorts...</span>
                    </div>
                  }
                </div>
              }
            </section>
          }

          @if (filteredResults().length > 0) {
            <section class="section">
              <div class="section-head">
                @if (visibleShorts().length > 0) {
                  <h2 class="section-title">Videos</h2>
                } @else {
                  <span></span>
                }
                <div class="section-head-actions">
                  @if (!selectionMode()) {
                    <button
                      type="button"
                      class="pill-chip play-all-btn"
                      aria-label="Play all video results"
                      (click)="playAllVideos()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                      Play all
                    </button>
                    <button
                      type="button"
                      class="pill-chip select-mode-btn"
                      aria-label="Select videos for bulk actions"
                      (click)="enterSelectionMode()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">checklist</span>
                      Select
                    </button>
                  }
                </div>
              </div>

              @if (selectionMode()) {
                <div
                  class="selection-bar"
                  role="toolbar"
                  aria-label="Bulk actions for selected videos"
                >
                  <div class="selection-bar-top">
                    <span class="selection-count" aria-live="polite">
                      {{ selectedCount() }} selected
                    </span>
                    <div class="selection-bar-controls">
                      <button
                        type="button"
                        class="pill-chip"
                        (click)="toggleSelectAllVideos()"
                      >
                        {{ allVideosSelected() ? 'Deselect all' : 'Select all' }}
                      </button>
                      <button
                        type="button"
                        class="pill-chip"
                        aria-label="Cancel selection"
                        (click)="exitSelectionMode()"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  <div class="selection-bar-actions">
                    <button
                      type="button"
                      class="pill-chip active bulk-play-now-btn"
                      [disabled]="selectedCount() === 0"
                      (click)="bulkPlayNow()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                      Play Now
                    </button>
                    <button
                      type="button"
                      class="pill-chip bulk-watch-later-btn"
                      [disabled]="selectedCount() === 0"
                      (click)="bulkAddToWatchLater()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">watch_later</span>
                      Watch Later
                    </button>
                    <button
                      type="button"
                      class="pill-chip bulk-create-playlist-btn"
                      [disabled]="selectedCount() === 0"
                      (click)="openCreatePlaylistPrompt()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">playlist_add</span>
                      Create Playlist
                    </button>
                  </div>
                </div>
              }

              <div class="results-list">
                @for (v of filteredResults(); track v.id) {
                  @if (selectionMode()) {
                    <div
                      class="result-row result-row-selectable"
                      [class.is-selected]="isVideoSelected(v.id)"
                      role="checkbox"
                      tabindex="0"
                      [attr.aria-checked]="isVideoSelected(v.id)"
                      [attr.aria-label]="'Select ' + v.title"
                      (click)="toggleVideoSelection(v.id)"
                      (keydown.space)="$event.preventDefault(); toggleVideoSelection(v.id)"
                      (keydown.enter)="$event.preventDefault(); toggleVideoSelection(v.id)"
                    >
                      <span class="select-check" [class.checked]="isVideoSelected(v.id)" aria-hidden="true">
                        <span class="material-symbols-rounded">
                          {{ isVideoSelected(v.id) ? 'check_circle' : 'radio_button_unchecked' }}
                        </span>
                      </span>
                      <div class="res-thumb-wrap">
                        <img
                          class="res-thumb"
                          [src]="v.thumbnailUrl"
                          [alt]="v.title"
                          loading="lazy"
                        />
                        @if (v.duration && v.duration !== '0:00') {
                          <span class="res-dur">{{ v.duration }}</span>
                        }
                        <app-video-watched-overlays [videoId]="v.id" [compact]="true" />
                      </div>
                      <div class="res-meta">
                        <h3 class="res-title">{{ v.title }}</h3>
                        <p class="res-channel">
                          {{ v.channelTitle }}@if (v.groupName) {<span> · {{ v.groupName }}</span>}
                        </p>
                        <p class="res-stats">
                          @if (v.publishedAt) {
                            <span>{{ formatTime(v.publishedAt) }}</span>
                          }
                          @if (v.publishedAt && v.viewCount > 0) {
                            <span> · </span>
                          }
                          @if (v.viewCount > 0) {
                            <span>{{ formatViews(v.viewCount) }}</span>
                          }
                        </p>
                      </div>
                    </div>
                  } @else {
                    <div class="result-item">
                      <a class="result-row" [routerLink]="['/watch', v.id]">
                        <div class="res-thumb-wrap">
                          <img
                            class="res-thumb"
                            [src]="v.thumbnailUrl"
                            [alt]="v.title"
                            loading="lazy"
                          />
                          @if (v.duration && v.duration !== '0:00') {
                            <span class="res-dur">{{ v.duration }}</span>
                          }
                          <app-video-watched-overlays [videoId]="v.id" [compact]="true" />
                        </div>
                        <div class="res-meta">
                          <h3 class="res-title">{{ v.title }}</h3>
                          <p class="res-channel">
                            {{ v.channelTitle }}@if (v.groupName) {<span> · {{ v.groupName }}</span>}
                          </p>
                          <p class="res-stats">
                            @if (v.publishedAt) {
                              <span>{{ formatTime(v.publishedAt) }}</span>
                            }
                            @if (v.publishedAt && v.viewCount > 0) {
                              <span> · </span>
                            }
                            @if (v.viewCount > 0) {
                              <span>{{ formatViews(v.viewCount) }}</span>
                            }
                          </p>
                        </div>
                      </a>
                      <div
                        class="res-menu-wrap"
                        (keydown.escape)="closeVideoMenu($event)"
                        (focusout)="dismissVideoMenuOnFocusOut($event, v.id)"
                      >
                        <button
                          type="button"
                          class="res-more-btn"
                          aria-haspopup="menu"
                          [attr.aria-expanded]="openMenuVideoId() === v.id"
                          [attr.aria-label]="'More options for ' + v.title"
                          (click)="toggleVideoMenu(v.id)"
                        >
                          <span class="material-symbols-rounded" aria-hidden="true">more_vert</span>
                        </button>
                        @if (openMenuVideoId() === v.id) {
                          <div class="res-menu" role="menu" aria-label="Video actions">
                            <button type="button" role="menuitem" class="res-menu-item" (click)="playVideoNow(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                              Play now
                            </button>
                            <button type="button" role="menuitem" class="res-menu-item" (click)="playVideoNext(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">queue_play_next</span>
                              Play next
                            </button>
                            <button type="button" role="menuitem" class="res-menu-item" (click)="addVideoToQueue(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
                              Add to queue
                            </button>
                            <button type="button" role="menuitem" class="res-menu-item" (click)="toggleVideoWatchLater(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">
                                {{ isVideoWatchLater(v.id) ? 'bookmark_remove' : 'watch_later' }}
                              </span>
                              {{ isVideoWatchLater(v.id) ? 'Remove from Watch Later' : 'Watch Later' }}
                            </button>
                            <button type="button" role="menuitem" class="res-menu-item" (click)="saveVideo(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">playlist_add</span>
                              Save
                            </button>
                            <button type="button" role="menuitem" class="res-menu-item" (click)="shareVideo(v)">
                              <span class="material-symbols-rounded" aria-hidden="true">share</span>
                              Share
                            </button>
                          </div>
                        }
                      </div>
                    </div>
                  }
                }
              </div>

              @if (hasMore()) {
                <div
                  class="load-more-wrap"
                  appInfiniteScrollTrigger
                  [disabled]="loading()"
                  (triggered)="loadMore(false)"
                >
                  @if (loading()) {
                    <div class="centered-spinner compact" role="status" aria-busy="true">
                      <span class="spinner" aria-hidden="true"></span>
                      <span class="sr-only">Loading more results...</span>
                    </div>
                  }
                </div>
              }
            </section>
          }

          @if (createPlaylistOpen()) {
            <div class="playlist-modal-backdrop" (click)="closeCreatePlaylistPrompt()">
              <div
                class="playlist-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="create-playlist-dialog-title"
                (click)="$event.stopPropagation()"
              >
                <div class="playlist-modal-head">
                  <div>
                    <h2 id="create-playlist-dialog-title" class="playlist-modal-title">Create Playlist</h2>
                    <p class="playlist-modal-sub">
                      {{ selectedCount() }} {{ selectedCount() === 1 ? 'video' : 'videos' }} will be added to this playlist.
                    </p>
                  </div>
                </div>

                <form class="playlist-create-form" (submit)="$event.preventDefault(); confirmCreatePlaylist()">
                  <input
                    #playlistNameInput
                    type="text"
                    class="playlist-name-input"
                    placeholder="Playlist name"
                    aria-label="Playlist name"
                    [ngModel]="newPlaylistTitle()"
                    (ngModelChange)="newPlaylistTitle.set($event)"
                    name="newPlaylistTitle"
                  />
                  <div class="playlist-modal-actions">
                    <button
                      type="button"
                      class="pill-chip"
                      (click)="closeCreatePlaylistPrompt()"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      class="pill-chip active"
                      [disabled]="!newPlaylistTitle().trim()"
                    >
                      Create
                    </button>
                  </div>
                </form>
              </div>
            </div>
          }
        }
      </app-search-layout>
    </div>
  `,
  styles: [
    `
      .search-page {
        padding-top: 16px;
        padding-bottom: 40px;
      }

      .media-search-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        max-inline-size: 1080px;
        margin: 0 auto 12px;
      }

      .heading-title {
        margin: 0;
        font-size: 22px;
        font-weight: 600;
        color: var(--on-surface);
        line-height: 1.25;
      }

      .moments-toggle-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-block-size: 36px;
      }

      .chip-check {
        font-size: 16px;
      }

      .centered-spinner {
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 48px 0;
      }

      .centered-spinner.compact {
        padding: 12px 0;
      }

      .spinner {
        width: 28px;
        height: 28px;
        border: 3px solid var(--surface-border);
        border-top-color: var(--accent);
        border-radius: 50%;
        animation: search-spin 0.8s linear infinite;
      }

      @keyframes search-spin {
        to {
          transform: rotate(360deg);
        }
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

      .section {
        margin-bottom: 24px;
        min-width: 0;
        max-width: 100%;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }

      .section-title {
        margin: 0 0 12px;
        font-size: 15px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .section-head .section-title {
        margin-bottom: 0;
      }

      .moments-header {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-bottom: 10px;
      }

      .moments-summary {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .ask-ai-banner {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        min-height: 48px;
        padding: 8px 12px;
        border: none;
        border-radius: 12px;
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        text-align: start;
        cursor: pointer;
        transition: filter var(--dur-fast) var(--ease-standard);
      }

      .ask-ai-banner:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .ask-ai-banner:hover {
          filter: brightness(0.96);
        }
      }

      .ask-ai-icon {
        font-size: 16px;
        flex-shrink: 0;
      }

      .ask-ai-label {
        flex: 1;
        min-width: 0;
      }

      .ask-ai-chevron {
        font-size: 20px;
        flex-shrink: 0;
      }

      .moments-grid {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .moment-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-inline-size: 0;
        padding: 10px 12px;
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: 10px;
        background-color: var(--surface);
        overflow-wrap: anywhere;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .moment-card:hover {
          border-color: var(--accent);
          background-color: var(--surface-variant);
        }
      }

      .moment-card-top {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 1;
        min-width: 0;
      }

      .moment-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: flex-start;
        gap: 12px;
      }

      .moment-main:focus-visible,
      .moment-quote-link:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
        border-radius: var(--radius-sm);
      }

      .moment-thumb-wrap {
        width: 80px;
        height: 45px;
        flex-shrink: 0;
        border-radius: var(--radius-sm);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .moment-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .moment-thumb-fallback {
        width: 100%;
        height: 100%;
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
      }

      .moment-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .moment-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.3;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .moment-sub {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .moment-quote-inline {
        margin: 4px 0 0;
        font-size: 12px;
        line-height: 1.4;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .moment-share-btn {
        width: 32px;
        height: 32px;
        flex-shrink: 0;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        background-color: transparent;
        cursor: pointer;
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .moment-share-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .moment-share-btn:hover {
          color: var(--accent-text);
          background-color: var(--surface-variant);
        }
      }

      @media (pointer: coarse) {
        .moment-share-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }

      .moment-share-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .moment-quote-link {
        display: block;
      }

      .moment-quote-box {
        margin: 0;
        padding: 8px 10px;
        border-radius: 8px;
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: 13px;
        line-height: 1.45;
      }

      .see-all-link {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--accent-text);
      }

      .see-all-btn {
        background: none;
        border: none;
        padding: 4px 8px;
        cursor: pointer;
        border-radius: var(--radius-pill);
      }

      .see-all-btn:active {
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .see-all-btn:hover {
          background-color: var(--surface-variant);
        }
      }

      .section-head-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .play-all-btn,
      .select-mode-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-block-size: 36px;
      }

      .play-all-btn .material-symbols-rounded,
      .select-mode-btn .material-symbols-rounded,
      .selection-bar-actions .material-symbols-rounded {
        font-size: 18px;
      }

      .results-list {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      @media (min-width: 600px) {
        .results-list {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
          gap: 16px;
        }
      }

      .result-item {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        min-width: 0;
      }

      .result-item > .result-row {
        flex: 1;
        min-width: 0;
      }

      .result-row {
        display: grid;
        grid-template-columns: 140px minmax(0, 1fr);
        gap: 12px;
        align-items: start;
        border-radius: var(--radius-md);
      }

      @media (max-width: 399px) {
        .result-row {
          grid-template-columns: 124px minmax(0, 1fr);
          gap: 10px;
        }
      }

      @media (min-width: 600px) {
        .result-item {
          position: relative;
          display: flex;
          flex-direction: column;
        }

        .result-row {
          display: flex;
          flex-direction: column;
          gap: 8px;
          width: 100%;
        }

        .res-menu-wrap {
          position: absolute;
          top: 6px;
          right: 6px;
        }

        .res-more-btn {
          background-color: color-mix(in srgb, var(--surface) 88%, transparent);
        }
      }

      .result-row:focus-visible,
      .short-card:focus-visible,
      .see-all-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .res-thumb-wrap {
        position: relative;
        aspect-ratio: 16 / 9;
        width: 100%;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .res-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .res-dur {
        position: absolute;
        right: 8px;
        bottom: 8px;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        font-size: 11px;
        font-weight: 600;
        background: color-mix(in srgb, var(--scrim) 85%, transparent);
        color: var(--on-scrim);
      }

      .res-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .res-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.35;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .res-stats,
      .res-channel {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .res-menu-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .res-more-btn {
        width: var(--control-sm);
        height: var(--control-sm);
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .res-more-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .res-more-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .res-more-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .res-menu {
        position: absolute;
        right: 0;
        top: 34px;
        min-width: 196px;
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

      .res-menu-item {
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

      .res-menu-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      @media (hover: hover) {
        .res-menu-item:hover {
          background-color: var(--surface-variant);
        }
      }

      .res-menu-item .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      @media (pointer: coarse) {
        .res-more-btn {
          width: var(--touch-desktop);
          height: var(--touch-desktop);
        }

        .res-menu-item {
          min-height: var(--touch-min);
        }
      }

      .empty-actions {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: -12px;
        margin-bottom: 24px;
      }

      .empty-actions button {
        min-block-size: 44px;
      }

      .shorts-shelf {
        display: flex;
        gap: 12px;
        max-width: 100%;
        min-width: 0;
        overflow-x: auto;
        overscroll-behavior-x: contain;
        scrollbar-width: thin;
        padding-bottom: 6px;
        scroll-snap-type: x proximity;
      }

      .shorts-shelf .short-card {
        flex: 0 0 148px;
        scroll-snap-align: start;
      }

      .shorts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 10px 12px;
      }

      .short-card {
        display: block;
        min-width: 0;
        border-radius: 12px;
        transition: opacity 140ms var(--ease-standard);
      }

      .short-card.dimmed {
        opacity: 0.45;
        pointer-events: none;
      }

      .short-thumb-wrap {
        position: relative;
        aspect-ratio: 9 / 14;
        border-radius: 12px;
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .short-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .short-thumb-fallback {
        width: 100%;
        height: 100%;
        display: grid;
        place-items: center;
        color: var(--on-surface-disabled);
      }

      .short-dur-badge {
        position: absolute;
        top: 6px;
        right: 6px;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        background: color-mix(in srgb, var(--scrim) 52%, transparent);
        backdrop-filter: blur(var(--blur-sm));
        -webkit-backdrop-filter: blur(var(--blur-sm));
        border: var(--border-hairline) solid color-mix(in srgb, var(--on-scrim) 18%, transparent);
        color: var(--on-scrim);
        font-size: var(--text-label-sm);
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .short-overlay {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 28px 8px 8px;
        background: linear-gradient(
          to bottom,
          transparent 0%,
          color-mix(in srgb, var(--scrim) 88%, transparent) 100%
        );
      }

      .short-title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.25;
        color: var(--on-scrim);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .short-stats {
        margin: 0;
        font-size: 11px;
        color: var(--on-scrim-muted);
      }

      .load-more-wrap {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 20px;
      }

      .selection-bar {
        position: sticky;
        top: calc(var(--shell-top-offset, 0px) + 8px);
        z-index: var(--z-sticky);
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px 14px;
        margin-bottom: 16px;
        background-color: var(--glass-bg);
        backdrop-filter: blur(var(--blur-sm));
        border: 1px solid var(--surface-border-strong);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-2);
      }

      .selection-bar-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .selection-count {
        font-size: 14px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .selection-bar-controls,
      .selection-bar-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .selection-bar-actions .pill-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-block-size: 36px;
      }

      .selection-bar-actions .pill-chip:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .result-row-selectable {
        grid-template-columns: 32px 140px minmax(0, 1fr);
        padding: var(--space-2);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid transparent;
        cursor: pointer;
        user-select: none;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (max-width: 399px) {
        .result-row-selectable {
          grid-template-columns: 28px 116px minmax(0, 1fr);
          gap: 8px;
        }
      }

      @media (min-width: 600px) {
        .result-row-selectable {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .result-row-selectable .select-check {
          position: absolute;
          top: 12px;
          left: 12px;
          z-index: 2;
          border-radius: 50%;
          background-color: color-mix(in srgb, var(--surface) 88%, transparent);
        }
      }

      .result-row-selectable:active,
      .result-row-selectable:focus-visible {
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .result-row-selectable:hover {
          background-color: var(--surface-variant);
        }
      }

      .result-row-selectable:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .result-row-selectable.is-selected {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .select-check {
        display: grid;
        place-items: center;
        align-self: center;
        color: var(--on-surface-muted);
      }

      .select-check.checked {
        color: var(--accent-text);
      }

      .playlist-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: var(--z-modal-backdrop);
        display: grid;
        place-items: center;
        padding: 16px;
        background: var(--barrier);
      }

      .playlist-modal {
        width: 100%;
        max-width: 420px;
        max-height: min(80vh, 560px);
        overflow-y: auto;
        padding: 18px 20px;
        border-radius: 16px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        box-shadow: var(--shadow-4);
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .playlist-modal-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }

      .playlist-modal-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .playlist-modal-sub {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .playlist-create-form {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .playlist-name-input {
        width: 100%;
        padding: 10px 14px;
        border-radius: 12px;
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font: inherit;
        font-size: 14px;
      }

      .playlist-name-input:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 1px;
      }

      .playlist-modal-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
      }
    `,
  ],
})
export class SearchComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly videoService = inject(VideoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly library = inject(VideoLibraryService);
  private readonly watchQueue = inject(WatchQueueService);
  private readonly saveModal = inject(SaveToPlaylistModalService);
  private readonly playlistService = inject(PlaylistService);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly sermonRag = inject(SermonRagService);
  private readonly aiSearch = inject(AiSearchLauncherService);
  private readonly toast = inject(ToastService);

  private readonly searchLayout = viewChild<SearchLayoutComponent>('searchLayout');
  private readonly playlistNameInput = viewChild<ElementRef<HTMLInputElement>>('playlistNameInput');

  private readonly failedMomentThumbIds = signal<ReadonlySet<string>>(new Set());
  readonly failedShortThumbIds = signal<ReadonlySet<string>>(new Set());
  private readonly momentRecents = signal<string[]>(this.readMomentRecents());

  readonly openMenuVideoId = signal<string | null>(null);
  readonly selectionMode = signal<boolean>(false);
  readonly selectedVideoIds = signal<ReadonlySet<string>>(new Set());
  readonly createPlaylistOpen = signal<boolean>(false);
  readonly newPlaylistTitle = signal<string>('');

  readonly shortsOnlyMode = signal<boolean>(false);
  readonly searchMode = signal<SearchMode>('ALL');
  readonly momentsMode = computed(() => this.searchMode() === 'MOMENTS');
  readonly isShortsOnly = computed(() => this.shortsOnlyMode() || this.searchMode() === 'SHORT');

  readonly historyScope = computed<HistoryScope>(() =>
    this.momentsMode() ? 'moments' : 'video',
  );

  readonly query = signal<string>('');
  readonly draftQuery = signal<string>('');
  readonly recentQueries = computed(() => {
    const draft = this.draftQuery().trim().toLowerCase();
    const source = this.historyScope() === 'moments'
      ? this.momentRecents()
      : this.library.recentSearches();
    return source
      .filter((term) => !draft || term.toLowerCase().startsWith(draft))
      .slice(0, MAX_RECENT_SEARCHES);
  });

  readonly showsRecents = computed(() =>
    !this.query() || (this.draftQuery().trim() !== this.query() && this.recentQueries().length > 0),
  );

  readonly results = signal<Video[]>([]);
  readonly shortResults = signal<Video[]>([]);
  readonly momentResults = signal<SermonMoment[]>([]);
  private readonly loadedMomentQuery = signal<string | null>(null);
  readonly momentPrompt = computed(() =>
    this.searchMode() === 'MOMENTS' &&
      !this.shortsOnlyMode() &&
      this.loadedMomentQuery() === this.query().trim()
      ? rankMomentPromptSources(this.momentResults())
      : [],
  );
  readonly loading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly hasMore = signal<boolean>(true);

  private offset = 0;
  private readonly limit = 24;
  private readonly shortsShelfLimit = 8;
  private requestId = 0;

  readonly visibleShorts = computed(() => {
    if (this.momentsMode()) return [];
    return this.shortResults();
  });

  readonly filteredResults = computed(() => {
    if (this.momentsMode() || this.isShortsOnly()) return [];
    return this.results();
  });

  readonly selectedVideos = computed(() => {
    const ids = this.selectedVideoIds();
    if (ids.size === 0) return [];
    return this.filteredResults().filter((v) => ids.has(v.id));
  });

  readonly selectedCount = computed(() => this.selectedVideos().length);

  readonly allVideosSelected = computed(() => {
    const videos = this.filteredResults();
    return videos.length > 0 && videos.every((v) => this.selectedVideoIds().has(v.id));
  });

  readonly resultCount = computed(() =>
    this.filteredResults().length + this.visibleShorts().length + this.momentResults().length,
  );

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      const q = (qp.get('q') ?? '').trim();
      const rawFilter = (qp.get('filter') ?? '').toLowerCase();
      const isShortsFilter = rawFilter === 'shorts';
      const rawType = (qp.get('type') ?? '').toUpperCase();
      const rawTypes = (qp.get('types') ?? '').toUpperCase().split(',').filter(Boolean);

      let nextMode: SearchMode = 'ALL';
      if (isShortsFilter || rawType === 'SHORT' || (rawTypes.length === 1 && rawTypes[0] === 'SHORT')) {
        nextMode = 'SHORT';
      } else if (rawType === 'MOMENTS' || (rawTypes.length === 1 && rawTypes[0] === 'MOMENTS')) {
        nextMode = 'MOMENTS';
      }

      const changed =
        q !== this.query() ||
        isShortsFilter !== this.shortsOnlyMode() ||
        nextMode !== this.searchMode();
      if (changed) {
        if (q !== this.query()) {
          this.draftQuery.set(q);
          this.clearResultSets();
        }
        this.shortsOnlyMode.set(isShortsFilter);
        this.query.set(q);
        this.searchMode.set(nextMode);
        void this.loadMore(true);
      }
    });
  }

  ngOnDestroy(): void {
    this.requestId++;
  }

  submitSearch(value = this.draftQuery()): void {
    const q = value.trim();
    if (!q) {
      if (this.query()) this.clearSearch();
      return;
    }
    this.addRecent(q);
    this.updateSearch(q);
  }

  clearSearch(): void {
    this.updateSearch('');
  }

  onFillRecent(term: string): void {
    this.draftQuery.set(term);
    queueMicrotask(() => this.searchLayout()?.focus());
  }

  private addRecent(term: string): void {
    const trimmed = term.trim();
    if (!trimmed) return;
    if (this.historyScope() === 'moments') {
      const next = [
        trimmed,
        ...this.momentRecents().filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
      this.momentRecents.set(next);
      this.writeMomentRecents(next);
      return;
    }
    this.library.addRecentSearch(trimmed);
  }

  removeRecent(term: string): void {
    if (this.historyScope() === 'moments') {
      const next = this.momentRecents().filter((q) => q !== term);
      this.momentRecents.set(next);
      this.writeMomentRecents(next);
      return;
    }
    this.library.removeRecentSearch(term);
  }

  clearRecents(): void {
    if (this.historyScope() === 'moments') {
      this.momentRecents.set([]);
      this.writeMomentRecents([]);
      return;
    }
    this.library.clearRecentSearches();
  }

  private readMomentRecents(): string[] {
    try {
      const raw = typeof localStorage !== 'undefined'
        ? localStorage.getItem(MOMENT_RECENTS_STORAGE_KEY)
        : null;
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT_SEARCHES)
        : [];
    } catch {
      return [];
    }
  }

  private writeMomentRecents(items: string[]): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MOMENT_RECENTS_STORAGE_KEY, JSON.stringify(items));
      }
    } catch {
      // Keep the in-memory session usable when storage is unavailable.
    }
  }

  private updateSearch(q: string): void {
    if (q !== this.query()) this.clearResultSets();
    this.query.set(q);
    this.draftQuery.set(q);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: q || null,
        type: this.searchMode() === 'ALL' ? null : this.searchMode(),
        types: null,
        sort: null,
      },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  toggleMomentsMode(): void {
    const nextMode: SearchMode = this.momentsMode() ? 'ALL' : 'MOMENTS';
    this.searchMode.set(nextMode);
    if (!this.query()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: nextMode === 'ALL' ? null : nextMode, types: null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  openAllShorts(): void {
    this.searchMode.set('SHORT');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: 'SHORT', types: null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  tryAll(): void {
    this.shortsOnlyMode.set(false);
    this.searchMode.set('ALL');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { filter: null, type: null, types: null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  private clearResultSets(): void {
    this.results.set([]);
    this.shortResults.set([]);
    this.momentResults.set([]);
    this.exitSelectionMode();
  }

  async loadMore(refresh: boolean): Promise<void> {
    const q = this.query().trim();
    if (!q) {
      this.requestId++;
      this.clearResultSets();
      this.loadedMomentQuery.set(null);
      this.errorMessage.set(null);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }
    if (!refresh && (this.loading() || !this.hasMore())) return;

    const reqId = ++this.requestId;
    if (refresh) {
      this.offset = 0;
      this.clearResultSets();
      this.loadedMomentQuery.set(null);
      this.hasMore.set(true);
      this.errorMessage.set(null);
      this.analytics.trackFeatureAction('video_search', 'search_query', {
        query: q,
        type: this.searchMode(),
      });
    }

    this.loading.set(true);
    try {
      const mode = this.searchMode();
      const wantsVideos = !this.shortsOnlyMode() && mode === 'ALL';
      const wantsShorts = this.shortsOnlyMode() || mode === 'SHORT' || mode === 'ALL';
      const wantsMoments = !this.shortsOnlyMode() && mode === 'MOMENTS';

      const [videos, shorts, moments] = await Promise.allSettled([
        wantsVideos
          ? this.videoService.searchVideos(q, {
              type: 'VIDEO',
              sort: 'relevance',
              limit: this.limit,
              offset: this.offset,
            })
          : Promise.resolve(null),
        wantsShorts && (!wantsVideos || refresh)
          ? this.videoService.searchVideos(q, {
              type: 'SHORT',
              sort: 'relevance',
              limit: wantsVideos ? this.shortsShelfLimit : this.limit,
              offset: wantsVideos ? 0 : this.offset,
            })
          : Promise.resolve(null),
        refresh && wantsMoments
          ? this.sermonRag.searchMoments(q, 30)
          : Promise.resolve(null),
      ]);
      if (reqId !== this.requestId) return;

      if (wantsVideos) {
        if (videos.status === 'fulfilled' && videos.value) {
          const batch = videos.value;
          const seen = new Set(this.results().map((v) => v.id));
          this.results.update((current) => [...current, ...batch.filter((v) => !seen.has(v.id))]);
          this.offset += batch.length;
          this.hasMore.set(batch.length >= this.limit);
        } else if (videos.status === 'rejected') {
          this.hasMore.set(false);
        }
      }

      if (wantsShorts && shorts.status === 'fulfilled' && shorts.value) {
        const batch = shorts.value;
        const seen = new Set(this.shortResults().map((v) => v.id));
        this.shortResults.update((current) => [...current, ...batch.filter((v) => !seen.has(v.id))]);
        if (!wantsVideos) {
          this.offset += batch.length;
          this.hasMore.set(batch.length >= this.limit);
        }
      } else if (!wantsVideos && wantsShorts && shorts.status === 'rejected') {
        this.hasMore.set(false);
      } else if (!wantsVideos && !wantsShorts) {
        this.hasMore.set(false);
      }

      if (moments.status === 'fulfilled' && moments.value) {
        this.momentResults.set(moments.value);
        this.loadedMomentQuery.set(q);
      }

      if (moments.status === 'rejected' && mode === 'MOMENTS') {
        this.errorMessage.set('Could not search sermon moments.');
      } else if (
        videos.status === 'rejected' ||
        shorts.status === 'rejected' ||
        moments.status === 'rejected'
      ) {
        this.errorMessage.set(
          refresh && moments.status === 'rejected' && !wantsVideos && !wantsShorts
            ? 'Could not search sermon moments.'
            : 'Could not load more results.',
        );
      }
    } catch {
      if (reqId === this.requestId) {
        this.errorMessage.set(
          this.momentsMode()
            ? 'Could not search sermon moments.'
            : 'Could not load more results.',
        );
        this.hasMore.set(false);
      }
    } finally {
      if (reqId === this.requestId) {
        this.loading.set(false);
      }
    }
  }

  formatViews(n: number): string {
    return formatViewCount(n);
  }

  formatTime(iso: string): string {
    return formatTimeAgo(iso);
  }

  formatTimestamp(seconds: number): string {
    return formatMomentTime(seconds);
  }

  momentThumbnail(videoId: string): string | null {
    if (this.failedMomentThumbIds().has(videoId)) return null;
    return getMomentThumbnailUrl(videoId);
  }

  onMomentThumbError(videoId: string): void {
    this.failedMomentThumbIds.update((prev) => {
      if (prev.has(videoId)) return prev;
      const next = new Set(prev);
      next.add(videoId);
      return next;
    });
  }

  onShortThumbError(shortId: string): void {
    this.failedShortThumbIds.update((prev) => {
      if (prev.has(shortId)) return prev;
      const next = new Set(prev);
      next.add(shortId);
      return next;
    });
  }

  shortNavState(shortId: string, index: number): {
    shortId: string;
    initialShorts: Video[];
    initialIndex: number;
  } {
    return {
      shortId,
      initialShorts: this.visibleShorts(),
      initialIndex: index,
    };
  }

  momentNavState(index: number): { momentContext: MomentPlaybackContext } {
    return {
      momentContext: {
        query: this.query().trim(),
        moments: this.momentResults(),
        index,
      },
    };
  }

  onMomentClick(moment: SermonMoment, rank: number): void {
    this.sermonRag.recordResultClick?.({
      rank,
      score: moment.score,
      videoId: moment.videoId,
    });
  }

  async shareMoment(moment: SermonMoment): Promise<void> {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({ t: String(moment.startSeconds) });
    const q = this.query().trim();
    if (q) params.set('q', q);
    const url = `${origin}/watch/${moment.videoId}?${params.toString()}`;
    const text = moment.text
      ? `“${moment.text}” — ${moment.title} (${this.formatTimestamp(moment.startSeconds)})`
      : `${moment.title} (${this.formatTimestamp(moment.startSeconds)})`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: moment.title, text, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      this.toast.show('Moment link copied', 'success');
    }
  }

  askAiMoments(): void {
    const q = this.query().trim();
    const moments = this.momentPrompt();
    if (!q || moments.length === 0) return;
    this.aiSearch.launchMomentsSummary({
      userQuery: q,
      matchedExcerptsOnly: true,
      moments: moments.map((m) => ({
        videoId: m.videoId,
        startSeconds: m.startSeconds,
      })),
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.openMenuVideoId()) {
      this.openMenuVideoId.set(null);
      return;
    }
    if (this.createPlaylistOpen()) {
      this.closeCreatePlaylistPrompt();
      return;
    }
    if (this.selectionMode()) {
      this.exitSelectionMode();
    }
  }

  playAllVideos(): void {
    const videos = this.filteredResults();
    if (videos.length === 0) return;
    this.library.queue.set([...videos]);
    this.watchQueue.setCurrentVideo(videos[0].id);
    void this.router.navigate(['/watch', videos[0].id]);
  }

  toggleVideoMenu(videoId: string): void {
    this.openMenuVideoId.update((cur) => (cur === videoId ? null : videoId));
  }

  closeVideoMenu(event: Event): void {
    if (!this.openMenuVideoId()) return;
    event.stopPropagation();
    this.openMenuVideoId.set(null);
  }

  dismissVideoMenuOnFocusOut(event: FocusEvent, videoId: string): void {
    if (this.openMenuVideoId() !== videoId) return;
    const wrap = event.currentTarget as HTMLElement;
    if (!(event.relatedTarget instanceof Node) || !wrap.contains(event.relatedTarget)) {
      this.openMenuVideoId.set(null);
    }
  }

  isVideoWatchLater(videoId: string): boolean {
    return typeof this.library.isWatchLater === 'function'
      ? this.library.isWatchLater(videoId)
      : false;
  }

  playVideoNow(video: Video): void {
    this.openMenuVideoId.set(null);
    this.watchQueue.setCurrentVideo(video.id);
    void this.router.navigate(['/watch', video.id]);
  }

  playVideoNext(video: Video): void {
    this.watchQueue.playNext(video);
    this.toast.show('Playing next', 'success');
    this.openMenuVideoId.set(null);
  }

  addVideoToQueue(video: Video): void {
    this.library.addToQueue(video);
    this.toast.show('Added to queue', 'success');
    this.openMenuVideoId.set(null);
  }

  toggleVideoWatchLater(video: Video): void {
    const added = this.library.toggleWatchLater(video);
    this.toast.show(
      added ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
    this.openMenuVideoId.set(null);
  }

  saveVideo(video: Video): void {
    this.openMenuVideoId.set(null);
    this.saveModal.open(video);
  }

  shareVideo(video: Video): void {
    this.openMenuVideoId.set(null);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/watch/${video.id}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator.share({ title: video.title, url });
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
      this.toast.show('Link copied', 'success');
    }
  }

  bulkPlayNow(): void {
    const selected = this.selectedVideos();
    if (selected.length === 0) return;
    this.library.queue.set([...selected]);
    this.watchQueue.setCurrentVideo(selected[0].id);
    this.exitSelectionMode();
    void this.router.navigate(['/watch', selected[0].id]);
  }

  bulkAddToWatchLater(): void {
    const selected = this.selectedVideos();
    if (selected.length === 0) return;
    let saved = 0;
    for (const video of selected) {
      if (!this.library.isWatchLater(video.id)) {
        if (this.library.toggleWatchLater(video)) saved++;
      }
    }
    this.exitSelectionMode();
    this.toast.show(
      saved === 0
        ? 'Already in Watch Later'
        : `Saved ${saved} video${saved === 1 ? '' : 's'} to Watch Later`,
      saved === 0 ? 'info' : 'success',
    );
  }

  openCreatePlaylistPrompt(): void {
    if (this.selectedCount() === 0) return;
    const q = this.query().trim();
    const seeded = q ? `${q[0].toUpperCase()}${q.slice(1)}` : '';
    this.newPlaylistTitle.set(seeded);
    this.createPlaylistOpen.set(true);
    queueMicrotask(() => {
      const el = this.playlistNameInput()?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    });
  }

  closeCreatePlaylistPrompt(): void {
    this.createPlaylistOpen.set(false);
    this.newPlaylistTitle.set('');
  }

  confirmCreatePlaylist(): void {
    const title = this.newPlaylistTitle().trim();
    const selected = this.selectedVideos();
    if (!title || selected.length === 0) return;
    const created = this.playlistService.createPlaylist(title);
    if (!created) {
      this.toast.show('Could not create playlist', 'error');
      return;
    }
    for (const video of selected) {
      this.playlistService.addVideoToPlaylist(created.id, video);
    }
    this.exitSelectionMode();
    this.toast.show(
      `Created "${created.title}" with ${selected.length} video${selected.length === 1 ? '' : 's'}`,
      'success',
    );
  }

  enterSelectionMode(): void {
    if (this.filteredResults().length === 0) return;
    this.selectionMode.set(true);
  }

  exitSelectionMode(): void {
    this.createPlaylistOpen.set(false);
    this.newPlaylistTitle.set('');
    this.selectedVideoIds.set(new Set());
    this.selectionMode.set(false);
  }

  isVideoSelected(videoId: string): boolean {
    return this.selectedVideoIds().has(videoId);
  }

  toggleVideoSelection(videoId: string): void {
    if (!videoId) return;
    this.selectedVideoIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {
        next.delete(videoId);
      } else {
        next.add(videoId);
      }
      return next;
    });
  }

  toggleSelectAllVideos(): void {
    const videos = this.filteredResults();
    if (videos.length === 0) return;
    if (this.allVideosSelected()) {
      this.selectedVideoIds.set(new Set());
    } else {
      this.selectedVideoIds.set(new Set(videos.map((v) => v.id)));
    }
  }
}
