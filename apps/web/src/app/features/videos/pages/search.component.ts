import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SearchLayoutComponent } from '../../../shared/ui/search-layout.component';
import { SearchRecentsComponent } from '../../../shared/ui/search-recents.component';
import { SaveToPlaylistModalService } from '../../../shared/ui/save-to-playlist-modal.service';
import { VideoWatchedOverlaysComponent } from '../../../shared/ui/video-watched-overlays.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { UserSyncService } from '../../../core/services/user-sync.service';
import { InfiniteScrollTriggerDirective } from '../../../shared/ui/infinite-scroll-trigger.directive';
import { ToastService } from '../../../shared/ui/toast.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { BibleSemanticHit } from '../../bible/models/bible.model';
import { BibleService } from '../../bible/services/bible.service';
import { ChannelService } from '../../channels/services/channel.service';
import { MomentPlaybackContext } from '../models/moment-playback-context.model';
import { Video, formatTimeAgo, formatViewCount } from '../models/video.model';
import { formatMomentTime, getMomentThumbnailUrl } from '../services/moment-ranker';
import { SermonMoment, SermonRagService, rankMomentPromptSources } from '../services/sermon-rag.service';
import { VideoService } from '../services/video.service';
import { VideoLibraryService } from '../services/video-library.service';
import { PlaylistService } from '../services/playlist.service';
import { WatchQueueService } from '../services/watch-queue.service';

type MediaType = 'VIDEO' | 'SHORT' | 'MOMENTS';
type SearchTypeFilter = 'ALL' | 'CHANNELS' | 'BIBLE' | MediaType;
const MEDIA_TYPES: readonly MediaType[] = ['VIDEO', 'SHORT', 'MOMENTS'];
type SearchSort = 'relevance' | 'latest' | 'popular';

@Component({
  selector: 'app-search-page',
  standalone: true,
  imports: [
    SearchLayoutComponent,
    SearchRecentsComponent,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaSkeletonComponent,
    VideoWatchedOverlaysComponent,
    FormsModule,
    RouterLink,
    InfiniteScrollTriggerDirective,
    BibleVersionPickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-search-layout
      class="search-page max-width-box"
      [label]="shortsOnlyMode() ? 'Search shorts' : 'Search videos, shorts and moments'"
      [placeholder]="shortsOnlyMode() ? 'Search shorts' : 'Search media…'"
      [value]="draftQuery()"
      [docked]="query().length > 0"
      (valueChange)="draftQuery.set($event)"
      (submitted)="submitSearch()"
      (cleared)="clearSearch()"
    >
      <div search-controls>
        <div class="filter-bar">
          <div class="filter-chips" role="group" aria-label="Search result type">
            @for (f of visibleTypeFilters(); track f.id) {
              <button type="button" class="pill-chip" [attr.aria-pressed]="isSelected(f.id)"
                (click)="toggleMediaType(f.id)">{{ f.label }}</button>
            }
            @for (f of legacyFilters; track f.id) {
              <button type="button" class="pill-chip" [attr.aria-pressed]="typeFilter() === f.id"
                (click)="selectType(f.id)">{{ f.label }}</button>
            }
          </div>
          @if (filtersVisible() && searchesVideos()) {
            <select class="app-native-select sort-select" aria-label="Sort search results"
              [ngModel]="sort()" (ngModelChange)="selectSort($event)">
              <option value="relevance">Relevance</option>
              <option value="latest">Newest</option>
              <option value="popular">Most viewed</option>
            </select>
          }
        </div>
      </div>

      @if (showsRecents()) {
        <app-search-recents
          [terms]="recentQueries()"
          [highlight]="draftQuery()"
          [showClearAll]="true"
          [showFill]="true"
          emptyHint="Your recent searches will appear here."
          (picked)="submitSearch($event)"
          (filled)="draftQuery.set($event)"
          (removed)="library.removeRecentSearch($event)"
          (clearedAll)="library.clearRecentSearches()"
        />
      } @else if (loading() && resultCount() === 0) {
        <div class="search-shimmer" aria-busy="true">
          <span class="sr-only" role="status">Searching...</span>
          <ca-skeleton preset="rect" width="96px" height="16px" />
          @for (n of [1, 2, 3, 4]; track n) {
            <div class="shimmer-row" aria-hidden="true">
              <ca-skeleton class="shimmer-thumb-sk" preset="rect" height="100%" />
              <div class="shimmer-lines">
                <ca-skeleton preset="text" />
              </div>
            </div>
          }
        </div>
      } @else if (errorMessage() && resultCount() === 0) {
        <ca-error-state title="Could not search" [message]="errorMessage() ?? ''" (retry)="loadMore(true)" />
      } @else if (resultCount() === 0) {
        <ca-empty-state
          icon="search_off"
          title="No results for &quot;{{ query() }}&quot;."
          description="Try different keywords or broaden your filter."
        />
        <div class="empty-actions">
          @if (typeFilter() !== 'ALL' || selectedTypes().length > 0) {
            <button type="button" class="pill-chip active" (click)="selectType('ALL')">Try All</button>
          }
          <button type="button" class="pill-chip" (click)="clearSearch()">Clear search</button>
        </div>
      } @else {
        <div class="section-head result-summary">
          <span role="status">{{ resultCount() }} {{ resultCount() === 1 ? 'result' : 'results' }} loaded</span>
          @if (momentPrompt().length > 0) {
            <button type="button" class="pill-chip active" (click)="askAiMoments()">
              <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
              Ask AI about these moments
            </button>
          }
        </div>
        @if (errorMessage()) {
          <ca-error-state title="Some results could not load" [message]="errorMessage() ?? ''"
            (retry)="loadMore(true)" />
        }
        @if (momentResults().length > 0) {
          <section class="section">
            <h2 class="section-title">Moments ({{ momentResults().length }})</h2>
            <div class="moments-list">
              @for (m of momentResults(); track m.id; let idx = $index) {
                <article class="moment-card">
                  <a
                    class="moment-main"
                    [routerLink]="['/watch', m.videoId]"
                    [queryParams]="{ t: m.startSeconds, q: query().trim() || null }"
                    [state]="momentNavState(idx)"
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
                      <span class="moment-thumb-time">{{ formatTimestamp(m.startSeconds) }}</span>
                    </div>
                    <div class="moment-content">
                      <div class="moment-top">
                        <span class="moment-badge" [class.best]="m.tier === 'best'" [class.strong]="m.tier === 'strong'">
                          {{ m.tier === 'best' ? 'Best match' : m.tier === 'strong' ? 'Strong match' : 'Related' }}
                        </span>
                        <span class="moment-time">{{ formatTimestamp(m.startSeconds) }}</span>
                      </div>
                      <h3 class="moment-title">{{ m.title }}</h3>
                      @if (m.speaker) {
                        <div class="moment-speaker">{{ m.speaker }}</div>
                      }
                      @if (m.text) {
                        <p class="moment-text">{{ m.text }}</p>
                      }
                    </div>
                  </a>
                  <div class="moment-actions">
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
                </article>
              }
            </div>
          </section>
        }

        @if (visibleBibleResults().length > 0) {
          <section class="section">
            <div class="section-head">
              <h2 class="section-title">Bible</h2>
              <div class="bible-head-actions">
                <app-bible-version-picker
                  contextKey="bible-search"
                  [maxSelections]="1"
                  [alignRight]="true"
                  (selectionChanged)="onBibleVersionChange($event.primary)"
                />
                @if (typeFilter() === 'ALL' && bibleResults().length > 3) {
                  <a
                    class="see-all-link"
                    [routerLink]="['/bible/search']"
                    [queryParams]="{ q: query().trim(), scope: 'all' }"
                  >
                    See all Bible results
                  </a>
                }
              </div>
            </div>
            <div class="bible-rows">
              @for (b of visibleBibleResults(); track b.id) {
                <a
                  class="bible-row"
                  [routerLink]="['/bible', bibleService.version(), b.bookNumber, b.chapter, b.verse]"
                >
                  <div class="bible-row-head">
                    <span class="bible-ref">{{ b.reference }}</span>
                    @if (b.kind === 'passage') {
                      <span class="bible-kind-pill">Passage</span>
                    }
                  </div>
                  <p class="bible-text">{{ b.text }}</p>
                </a>
              }
            </div>
          </section>
        }

        @if (matchedChannels().length > 0 && typeFilter() === 'CHANNELS') {
          <section class="section">
            <h2 class="section-title">Channels</h2>
            <div class="channel-rows">
              @for (ch of matchedChannels(); track ch.id) {
                <div class="channel-row">
                  <a class="ch-main" [routerLink]="['/channels', ch.id]">
                    @if (ch.avatarUrl) {
                      <img class="ch-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                    } @else {
                      <span class="ch-avatar fallback">
                        {{ ch.title.slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <div class="ch-meta">
                      <span class="ch-name">{{ ch.title }}</span>
                      <span class="ch-sub">{{ ch.videoCount }} {{ ch.videoCount === 1 ? 'video' : 'videos' }}</span>
                    </div>
                  </a>
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="!isFollowing(ch.id)"
                    (click)="channels.toggleSubscribe(ch.id)"
                  >
                    {{ isFollowing(ch.id) ? 'Following' : 'Follow' }}
                  </button>
                </div>
              }
            </div>
          </section>
        }

        @if (visibleShorts().length > 0 && !isShortsOnly()) {
          <section class="section">
            <div class="section-head">
              <h2 class="section-title">Shorts</h2>
              <button type="button" class="see-all-link see-all-btn" (click)="selectType('SHORT')">
                See all
              </button>
            </div>
            <div class="shorts-shelf">
              @for (s of visibleShorts(); track s.id) {
                <a class="short-card" [routerLink]="['/shorts']" [queryParams]="{ shortId: s.id }">
                  <div class="short-thumb-wrap">
                    <img
                      class="short-thumb"
                      [src]="s.thumbnailUrl"
                      [alt]="s.title"
                      loading="lazy"
                    />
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
            <h2 class="section-title">Shorts</h2>
            <div class="shorts-grid">
              @for (s of visibleShorts(); track s.id) {
                <a class="short-card" [routerLink]="['/shorts']" [queryParams]="{ shortId: s.id }">
                  <div class="short-thumb-wrap">
                    <img
                      class="short-thumb"
                      [src]="s.thumbnailUrl"
                      [alt]="s.title"
                      loading="lazy"
                    />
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
                  <span class="hint-inline" role="status">Loading more shorts...</span>
                }
              </div>
            }
          </section>
        }

        @if (typeFilter() !== 'CHANNELS' && filteredResults().length > 0) {
          <section class="section">
            <div class="section-head">
              @if (visibleShorts().length > 0) {
                <h2 class="section-title">Videos</h2>
              } @else {
                <span></span>
              }
              <div class="section-head-actions">
                <button
                  type="button"
                  class="pill-chip play-all-btn"
                  aria-label="Play all video results"
                  (click)="playAllVideos()"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>
                  Play all
                </button>
                @if (!selectionMode()) {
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
                    class="pill-chip"
                    [disabled]="selectedCount() === 0"
                    (click)="bulkAddToQueue()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">queue_play_next</span>
                    Add to Queue
                  </button>
                  <button
                    type="button"
                    class="pill-chip"
                    [disabled]="selectedCount() === 0"
                    (click)="bulkAddToWatchLater()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">watch_later</span>
                    Watch Later
                  </button>
                  <button
                    type="button"
                    class="pill-chip bulk-fav-btn"
                    [disabled]="selectedCount() === 0"
                    (click)="bulkFavourite()"
                  >
                    <span class="material-symbols-rounded bulk-fav-icon" aria-hidden="true">favorite</span>
                    Favourite
                  </button>
                  <button
                    type="button"
                    class="pill-chip bulk-create-playlist-btn"
                    [disabled]="selectedCount() === 0"
                    (click)="bulkCreatePlaylistFromQuery()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">add_circle</span>
                    Create Playlist
                  </button>
                  <button
                    type="button"
                    class="pill-chip"
                    [disabled]="selectedCount() === 0"
                    (click)="openPlaylistPicker()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">playlist_add</span>
                    Add to Playlist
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
                      <p class="res-stats">
                        @if (v.viewCount > 0) {
                          <span>{{ formatViews(v.viewCount) }}</span>
                        }
                        @if (v.viewCount > 0 && v.publishedAt) {
                          <span> · </span>
                        }
                        @if (v.publishedAt) {
                          <span>{{ formatTime(v.publishedAt) }}</span>
                        }
                      </p>
                      <p class="res-channel">
                        {{ v.channelTitle }}@if (v.groupName) {<span> · {{ v.groupName }}</span>}
                      </p>
                      @if (v.description) {
                        <p class="res-desc">{{ v.description }}</p>
                      }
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
                        <p class="res-stats">
                          @if (v.viewCount > 0) {
                            <span>{{ formatViews(v.viewCount) }}</span>
                          }
                          @if (v.viewCount > 0 && v.publishedAt) {
                            <span> · </span>
                          }
                          @if (v.publishedAt) {
                            <span>{{ formatTime(v.publishedAt) }}</span>
                          }
                        </p>
                        <p class="res-channel">
                          {{ v.channelTitle }}@if (v.groupName) {<span> · {{ v.groupName }}</span>}
                        </p>
                        @if (v.description) {
                          <p class="res-desc">{{ v.description }}</p>
                        }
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
                  <span class="hint-inline" role="status">Loading more results...</span>
                }
              </div>
            }
          </section>
        }

        @if (playlistPickerOpen()) {
          <div class="playlist-modal-backdrop" (click)="closePlaylistPicker()">
            <div
              class="playlist-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="bulk-playlist-dialog-title"
              (click)="$event.stopPropagation()"
            >
              <div class="playlist-modal-head">
                <div>
                  <h2 id="bulk-playlist-dialog-title" class="playlist-modal-title">Add to Playlist</h2>
                  <p class="playlist-modal-sub">
                    {{ selectedCount() }} {{ selectedCount() === 1 ? 'video' : 'videos' }} selected
                  </p>
                </div>
                <button
                  type="button"
                  class="icon-close-btn"
                  aria-label="Close playlist picker"
                  (click)="closePlaylistPicker()"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">close</span>
                </button>
              </div>

              <form class="playlist-create-row" (submit)="$event.preventDefault(); createAndAddToPlaylist()">
                <input
                  type="text"
                  class="playlist-name-input"
                  placeholder="New playlist name"
                  aria-label="New playlist name"
                  [ngModel]="newPlaylistTitle()"
                  (ngModelChange)="newPlaylistTitle.set($event)"
                  name="newPlaylistTitle"
                />
                <button
                  type="submit"
                  class="pill-chip active"
                  [disabled]="!newPlaylistTitle().trim()"
                >
                  Create &amp; Add
                </button>
              </form>

              @if (playlists().length > 0) {
                <div class="playlist-picker-list" role="list" aria-label="Existing playlists">
                  @for (pl of playlists(); track pl.id) {
                    <button
                      type="button"
                      class="playlist-picker-item"
                      role="listitem"
                      (click)="addSelectedToPlaylist(pl.id)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">playlist_play</span>
                      <span class="playlist-picker-meta">
                        <span class="playlist-picker-name">{{ pl.title }}</span>
                        <span class="playlist-picker-count">
                          {{ pl.videoCount }} {{ pl.videoCount === 1 ? 'video' : 'videos' }}
                        </span>
                      </span>
                    </button>
                  }
                </div>
              } @else {
                <p class="playlist-picker-empty">No playlists yet. Create one above.</p>
              }
            </div>
          </div>
        }
      }
    </app-search-layout>
  `,
  styleUrls: ['../../../shared/ui/native-select.css'],
  styles: [
    `
      .sort-select {
        max-inline-size: 100%;
        border-radius: var(--radius-pill);
      }
      .search-page {
        padding-top: 16px;
        padding-bottom: 40px;
      }



      .filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .filter-chips {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .filter-chips > .pill-chip,
      .sort-select { min-block-size: var(--search-control-height); }

      .moments-list {
        display: grid;
        gap: 10px;
      }

      .moment-card {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        min-inline-size: 0;
        padding: var(--space-3) 14px;
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        background-color: var(--surface);
        overflow-wrap: anywhere;
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .moment-card:hover { border-color: var(--accent); }
      }

      .moment-main {
        flex: 1;
        min-width: 0;
        display: grid;
        grid-template-columns: 120px minmax(0, 1fr);
        gap: 12px;
        align-items: start;
      }

      .moment-main:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm); }

      @media (min-width: 600px) {
        .moment-main {
          grid-template-columns: 156px minmax(0, 1fr);
          gap: 14px;
        }
      }

      @media (max-width: 479px) {
        .moment-main {
          grid-template-columns: minmax(0, 1fr);
          gap: 10px;
        }
      }

      .moment-thumb-wrap {
        position: relative;
        aspect-ratio: 16 / 9;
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

      .moment-thumb-time {
        position: absolute;
        right: 6px;
        bottom: 6px;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        font-size: 11px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        background: color-mix(in srgb, var(--scrim) 82%, transparent);
        color: var(--on-scrim);
      }

      .moment-content {
        display: grid;
        gap: 6px;
        min-inline-size: 0;
      }

      .moment-actions {
        flex-shrink: 0;
      }

      .moment-share-btn {
        width: 36px;
        height: 36px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        background-color: var(--surface-variant);
        cursor: pointer;
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .moment-share-btn:active {
        color: var(--accent-text);
        background-color: var(--accent-soft);
      }

      @media (hover: hover) {
        .moment-share-btn:hover {
          color: var(--accent-text);
          background-color: var(--accent-soft);
        }
      }

      @media (pointer: coarse) {
        .moment-share-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }

      .moment-share-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .moment-share-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .moment-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .moment-badge, .moment-time {
        padding: 3px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        font-size: 12px;
      }

      .moment-badge.best, .moment-badge.strong {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .moment-title { margin: 0; font-size: 16px; font-weight: 700; }
      .moment-speaker { color: var(--on-surface-muted); font-size: 13px; }
      .moment-text { margin: 0; line-height: 1.45; }

      .result-summary { flex-wrap: wrap; }
      .result-summary button { min-block-size: 44px; white-space: normal; }

      .hint,
      .hint-inline {
        color: var(--on-surface-muted);
        text-align: center;
        padding: 32px 0;
        font-size: var(--text-body-sm);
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

      .search-shimmer {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
        padding-block: var(--space-2);
      }

      .shimmer-row {
        display: grid;
        grid-template-columns: 140px minmax(0, 1fr);
        gap: var(--space-3);
        align-items: start;
      }

      @media (min-width: 600px) {
        .shimmer-row {
          grid-template-columns: clamp(200px, 34vw, 300px) minmax(0, 1fr);
          gap: var(--space-4);
        }
      }

      .shimmer-thumb-sk {
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
      }

      .shimmer-lines {
        padding-top: var(--space-1);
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

      .bible-head-actions {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
      }

      .see-all-link {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--accent-text);
      }

      .bible-rows {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .bible-row {
        display: block;
        padding: 12px 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .bible-row:hover {
          border-color: var(--accent);
        }
      }

      .bible-row:focus-visible,
      .ch-main:focus-visible,
      .result-row:focus-visible,
      .short-card:focus-visible,
      .see-all-link:focus-visible,
      .see-all-btn:focus-visible,
      .icon-close-btn:focus-visible,
      .playlist-picker-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .bible-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }

      .bible-ref {
        font-size: var(--text-body-sm);
        font-weight: 700;
        color: var(--accent-text);
      }

      .bible-kind-pill {
        font-size: var(--text-label-sm);
        font-weight: 600;
        padding: 2px var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .bible-text {
        margin: 0;
        font-size: 13px;
        line-height: 1.45;
      }

      .channel-rows {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .channel-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .ch-main {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .ch-avatar {
        width: 48px;
        height: 48px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .ch-avatar.fallback {
        display: grid;
        place-items: center;
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .ch-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .ch-name {
        font-weight: 600;
        font-size: 15px;
      }

      .ch-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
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
        .result-row {
          grid-template-columns: clamp(200px, 34vw, 300px) minmax(0, 1fr);
          gap: 16px;
        }
      }

      @media (max-width: 599px) {
        .res-title {
          font-size: 14px;
        }

        .res-desc {
          display: none;
        }
      }

      .res-thumb-wrap {
        position: relative;
        aspect-ratio: 16 / 9;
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
        gap: 4px;
      }

      .res-title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        line-height: 1.35;
      }

      .res-stats,
      .res-channel {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .res-desc {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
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
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
        gap: 12px;
      }

      @media (max-width: 399px) {
        .shorts-grid {
          gap: 8px;
        }
      }

      .short-card {
        display: block;
        min-width: 0;
        border-radius: var(--radius-md);
      }

      .short-thumb-wrap {
        position: relative;
        aspect-ratio: 9 / 16;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .short-thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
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
          color-mix(in srgb, var(--scrim) 82%, transparent) 100%
        );
      }

      .short-title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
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

      .select-mode-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-block-size: 36px;
      }

      .select-mode-btn .material-symbols-rounded,
      .selection-bar-actions .material-symbols-rounded {
        font-size: 18px;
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

      .bulk-fav-icon {
        color: var(--favourite);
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
          grid-template-columns: 32px clamp(200px, 34vw, 300px) minmax(0, 1fr);
        }
      }

      .result-row-selectable:active {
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
        max-width: 440px;
        max-height: min(80vh, 560px);
        overflow-y: auto;
        padding: 18px 20px;
        border-radius: var(--radius-lg);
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
        margin: 2px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .icon-close-btn {
        width: 34px;
        height: 34px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        background-color: var(--surface-variant);
      }

      .icon-close-btn:active {
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .icon-close-btn:hover {
          color: var(--on-surface);
        }
      }

      @media (pointer: coarse) {
        .icon-close-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }

      .playlist-create-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .playlist-name-input {
        flex: 1;
        min-width: 160px;
        padding: 8px 12px;
        border-radius: var(--radius-sm);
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

      .playlist-picker-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .playlist-picker-item {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface);
        text-align: left;
      }

      .playlist-picker-item:active {
        border-color: var(--accent);
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .playlist-picker-item:hover {
          border-color: var(--accent);
          background-color: var(--surface-variant);
        }
      }

      .playlist-picker-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .playlist-picker-name {
        font-size: 14px;
        font-weight: 600;
      }

      .playlist-picker-count {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .playlist-picker-empty {
        margin: 4px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        text-align: center;
      }
    `,
  ],
})
export class SearchComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly videoService = inject(VideoService);
  readonly bibleService = inject(BibleService);
  readonly channels = inject(ChannelService);
  private readonly destroyRef = inject(DestroyRef);
  readonly library = inject(VideoLibraryService);
  private readonly watchQueue = inject(WatchQueueService);
  private readonly userSync = inject(UserSyncService);
  private readonly saveModal = inject(SaveToPlaylistModalService);
  private readonly playlistService = inject(PlaylistService);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly sermonRag = inject(SermonRagService);
  private readonly aiSearch = inject(AiSearchLauncherService);
  private readonly toast = inject(ToastService);
  private readonly failedMomentThumbIds = signal<ReadonlySet<string>>(new Set());

  readonly openMenuVideoId = signal<string | null>(null);
  readonly selectionMode = signal<boolean>(false);
  readonly selectedVideoIds = signal<ReadonlySet<string>>(new Set());
  readonly playlistPickerOpen = signal<boolean>(false);
  readonly newPlaylistTitle = signal<string>('');
  readonly playlists = computed(() => this.playlistService.playlists());

  readonly typeFilters: readonly { id: MediaType; label: string }[] = [
    { id: 'VIDEO', label: 'Videos' },
    { id: 'SHORT', label: 'Shorts' },
    { id: 'MOMENTS', label: 'Moments' },
  ];
  readonly legacyFilters: readonly { id: 'CHANNELS' | 'BIBLE'; label: string }[] = [
    { id: 'CHANNELS', label: 'Channels' },
    { id: 'BIBLE', label: 'Bible' },
  ];
  readonly shortsOnlyMode = signal<boolean>(false);
  readonly visibleTypeFilters = computed(() =>
    this.shortsOnlyMode()
      ? this.typeFilters.filter((f) => f.id !== 'MOMENTS')
      : this.typeFilters,
  );

  readonly query = signal<string>('');
  readonly draftQuery = signal<string>('');
  readonly recentQueries = computed(() => {
    const draft = this.draftQuery().trim().toLowerCase();
    return this.library.recentSearches().filter((term) =>
      !draft || term.toLowerCase().includes(draft),
    ).slice(0, 8);
  });
  readonly typeFilter = signal<SearchTypeFilter>('ALL');
  readonly selectedTypes = signal<readonly MediaType[]>([]);
  readonly legacyFilter = computed(() =>
    this.typeFilter() === 'CHANNELS' || this.typeFilter() === 'BIBLE',
  );
  private readonly selectedOrLegacyTypes = computed(() => {
    const f = this.typeFilter();
    if (f === 'VIDEO' || f === 'SHORT' || f === 'MOMENTS') return [f];
    return this.selectedTypes();
  });
  private readonly effectiveTypes = computed(() => {
    const selected = this.selectedOrLegacyTypes();
    return selected.length ? selected : MEDIA_TYPES;
  });
  readonly searchesVideos = computed(() => !this.legacyFilter() &&
    this.effectiveTypes().some((f) => f !== 'MOMENTS'));
  readonly filtersVisible = signal(false);
  readonly showsRecents = computed(() =>
    !this.query() || (this.draftQuery().trim() !== this.query() && this.recentQueries().length > 0),
  );

  readonly sort = signal<SearchSort>('relevance');
  readonly results = signal<Video[]>([]);
  readonly shortResults = signal<Video[]>([]);
  readonly bibleResults = signal<BibleSemanticHit[]>([]);
  readonly momentResults = signal<SermonMoment[]>([]);
  private readonly loadedMomentQuery = signal<string | null>(null);
  readonly momentPrompt = computed(() =>
    !this.legacyFilter() && this.effectiveTypes().includes('MOMENTS') &&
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
  private rawBibleResults: BibleSemanticHit[] = [];
  private requestId = 0;

  readonly isShortsOnly = computed(() =>
    !this.legacyFilter() &&
    this.effectiveTypes().includes('SHORT') &&
    !this.effectiveTypes().includes('VIDEO'),
  );

  readonly visibleShorts = computed(() => {
    const f = this.typeFilter();
    if (f === 'CHANNELS' || f === 'BIBLE') return [];
    if (!this.effectiveTypes().includes('SHORT')) return [];
    return this.shortResults();
  });

  readonly matchedChannels = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q || this.typeFilter() !== 'CHANNELS') return [];
    return this.channels
      .rankedChannels()
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.description?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 8);
  });

  readonly filteredResults = computed(() => {
    const f = this.typeFilter();
    if (f === 'CHANNELS' || f === 'BIBLE') return [];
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

  readonly visibleBibleResults = computed(() =>
    this.typeFilter() === 'BIBLE' ? this.bibleResults() : [],
  );
  readonly resultCount = computed(() =>
    this.filteredResults().length + this.visibleShorts().length + this.visibleBibleResults().length +
    this.matchedChannels().length + this.momentResults().length,
  );

  ngOnInit(): void {
    void this.channels.fetchChannels();
    void this.channels.loadSubscriptions();
    if (this.bibleService.books().length === 0) {
      void this.bibleService.loadChapter(
        this.bibleService.bookNumber(),
        this.bibleService.chapter(),
      );
    }
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((qp) => {
      const q = (qp.get('q') ?? '').trim();
      const rawFilter = (qp.get('filter') ?? '').toLowerCase();
      const isShortsFilter = rawFilter === 'shorts';
      const rawType = qp.get('type') as SearchTypeFilter | null;
      const rawSort = qp.get('sort') as SearchSort | null;
      const requested = (qp.get('types') ?? '').split(',');
      const nextSelection = MEDIA_TYPES.filter((type) => requested.includes(type));
      const nextType: SearchTypeFilter =
        rawType && ['ALL', 'VIDEO', 'SHORT', 'CHANNELS', 'BIBLE', 'MOMENTS'].includes(rawType)
          ? rawType
          : isShortsFilter && nextSelection.length === 0
            ? 'SHORT'
            : 'ALL';
      const nextSort: SearchSort =
        rawSort && ['relevance', 'latest', 'popular'].includes(rawSort)
          ? rawSort
          : 'relevance';

      const changed =
        q !== this.query() ||
        isShortsFilter !== this.shortsOnlyMode() ||
        nextType !== this.typeFilter() ||
        nextSelection.join(',') !== this.selectedTypes().join(',') ||
        nextSort !== this.sort();
      if (changed) {
        if (q !== this.query()) {
          this.draftQuery.set(q);
          this.clearResultSets();
        }
        this.shortsOnlyMode.set(isShortsFilter);
        this.query.set(q);
        this.typeFilter.set(nextType);
        this.selectedTypes.set(nextSelection);
        this.sort.set(nextSort);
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
    this.library.addRecentSearch(q);
    this.updateSearch(q);
  }

  clearSearch(): void {
    this.updateSearch('');
  }

  private updateSearch(q: string): void {
    if (q !== this.query()) this.clearResultSets();
    this.query.set(q);
    this.draftQuery.set(q);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: q || null,
        type: this.typeFilter() === 'ALL' ? null : this.typeFilter(),
        types: this.selectedTypes().join(',') || null,
        sort: this.sort() === 'relevance' ? null : this.sort(),
      },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  async onBibleVersionChange(versionId: string): Promise<void> {
    await this.bibleService.loadVersion(
      versionId,
      this.bibleService.bookNumber(),
      this.bibleService.chapter(),
    );
    if (this.rawBibleResults.length > 0) {
      const localized = await this.bibleService.resolveSearchHitsInVersion(
        this.rawBibleResults,
        this.bibleService.version(),
      );
      this.bibleResults.set(localized);
    }
  }

  isSelected(type: MediaType): boolean {
    return this.selectedOrLegacyTypes().includes(type);
  }

  toggleMediaType(type: MediaType): void {
    const current = this.selectedOrLegacyTypes();
    this.selectedTypes.set(MEDIA_TYPES.filter((candidate) =>
      candidate === type ? !current.includes(type) : current.includes(candidate),
    ));
    this.typeFilter.set('ALL');
    if (!this.query()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: null, types: this.selectedTypes().join(',') || null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  selectType(f: SearchTypeFilter): void {
    this.selectedTypes.set([]);
    this.typeFilter.set(f);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: f === 'ALL' ? null : f, types: null },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  selectSort(nextSort: SearchSort): void {
    this.sort.set(nextSort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: nextSort === 'relevance' ? null : nextSort },
      queryParamsHandling: 'merge',
    });
    void this.loadMore(true);
  }

  private clearResultSets(): void {
    this.results.set([]);
    this.shortResults.set([]);
    this.rawBibleResults = [];
    this.bibleResults.set([]);
    this.momentResults.set([]);
    this.exitSelectionMode();
  }

  async loadMore(refresh: boolean): Promise<void> {
    const q = this.query().trim();
    if (!q) {
      this.requestId++;
      this.filtersVisible.set(false);
      this.clearResultSets();
      this.loadedMomentQuery.set(null);
      this.errorMessage.set(null);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }
    if (this.typeFilter() === 'CHANNELS') {
      this.requestId++;
      this.momentResults.set([]);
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
        type: this.selectedTypes().join(',') || this.typeFilter(),
        sort: this.sort(),
      });
    }

    this.loading.set(true);
    try {
      const f = this.typeFilter();
      if (f === 'BIBLE') {
        this.hasMore.set(false);
        const res = await this.bibleService.searchSemantic(q, 40).catch(() => ({
          query: q,
          count: 0,
          results: [],
        }));
        if (reqId !== this.requestId) return;
        const filtered = (res.results || []).filter(
          (h) => h.bookNumber != null && h.chapter != null && h.verse != null,
        );
        this.rawBibleResults = filtered;
        const localized = await this.bibleService.resolveSearchHitsInVersion(
          filtered,
          this.bibleService.version(),
        );
        if (reqId === this.requestId) {
          this.bibleResults.set(localized);
        }
        return;
      }

      const requested = this.effectiveTypes();
      const wantsVideos = requested.includes('VIDEO');
      const wantsShorts = requested.includes('SHORT');
      const [videos, shorts, moments] = await Promise.allSettled([
        wantsVideos ? this.videoService.searchVideos(q, {
          type: 'VIDEO', sort: this.sort(), limit: this.limit, offset: this.offset,
        }) : Promise.resolve(null),
        wantsShorts && (!wantsVideos || refresh) ? this.videoService.searchVideos(q, {
          type: 'SHORT',
          sort: this.sort(),
          limit: wantsVideos ? this.shortsShelfLimit : this.limit,
          offset: wantsVideos ? 0 : this.offset,
        }) : Promise.resolve(null),
        refresh && requested.includes('MOMENTS') ? this.sermonRag.searchMoments(q, 30) : Promise.resolve(null),
      ]);
      if (reqId !== this.requestId) return;

      if (wantsVideos) {
        if (videos.status === 'fulfilled' && videos.value) {
          const batch = videos.value;
          const seen = new Set(this.results().map((v) => v.id));
          this.results.update((current) => [...current, ...batch.filter((v) => !seen.has(v.id))]);
          this.offset += batch.length;
          this.hasMore.set(batch.length >= this.limit);
        } else {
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
      if (
        videos.status === 'rejected' ||
        shorts.status === 'rejected' ||
        moments.status === 'rejected'
      ) {
        this.errorMessage.set('Search failed. Please check your connection and try again.');
      }
    } catch {
      if (reqId === this.requestId) {
        this.errorMessage.set('Search failed. Please check your connection and try again.');
        this.hasMore.set(false);
      }
    } finally {
      if (reqId === this.requestId) {
        this.filtersVisible.set(true);
        this.loading.set(false);
      }
    }
  }

  isFollowing(id: string): boolean {
    return this.channels.subscribedIds().includes(id);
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

  momentNavState(index: number): { momentContext: MomentPlaybackContext } {
    return {
      momentContext: {
        query: this.query().trim(),
        moments: this.momentResults(),
        index,
      },
    };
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
    if (this.playlistPickerOpen()) {
      this.closePlaylistPicker();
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

  bulkCreatePlaylistFromQuery(): void {
    const selected = this.selectedVideos();
    if (selected.length === 0) return;
    const q = this.query().trim();
    const title = q ? `${q[0].toUpperCase()}${q.slice(1)}` : 'Search Playlist';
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
    this.playlistPickerOpen.set(false);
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

  clearSelection(): void {
    this.selectedVideoIds.set(new Set());
  }

  bulkAddToQueue(): void {
    const selected = this.selectedVideos();
    if (selected.length === 0) return;
    const existingIds = new Set(this.library.queue().map((v) => v.id));
    let added = 0;
    for (const video of selected) {
      if (!existingIds.has(video.id)) {
        this.library.addToQueue(video);
        existingIds.add(video.id);
        added++;
      }
    }
    this.exitSelectionMode();
    this.toast.show(
      added === 0
        ? 'Already in queue'
        : `Added ${added} video${added === 1 ? '' : 's'} to queue`,
      added === 0 ? 'info' : 'success',
    );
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

  bulkFavourite(): void {
    const selected = this.selectedVideos();
    if (selected.length === 0) return;
    let saved = 0;
    for (const video of selected) {
      const alreadyFavourite =
        this.userSync.isFavourite('favourite_video', video.id) ||
        this.library.isFavourite(video.id);
      if (alreadyFavourite) continue;
      const synced = this.userSync.setFavourite({
        itemType: 'favourite_video',
        itemId: video.id,
        favourite: true,
        payloadSnapshot: {
          id: video.id,
          title: video.title,
          thumbnailUrl: video.thumbnailUrl,
          channelId: video.channelId,
          channelTitle: video.channelTitle,
          channelAvatarUrl: video.channelAvatarUrl,
          duration: video.duration,
          viewCount: video.viewCount,
          publishedAt: video.publishedAt,
          isLive: video.isLive,
          type: video.type ?? 'VIDEO',
        },
      });
      if (synced) {
        saved++;
      } else if (this.library.toggleFavourite(video.id)) {
        saved++;
      }
    }
    this.exitSelectionMode();
    this.toast.show(
      saved === 0
        ? 'Already in Favourites'
        : `Added ${saved} video${saved === 1 ? '' : 's'} to Favourites`,
      saved === 0 ? 'info' : 'success',
    );
  }

  openPlaylistPicker(): void {
    if (this.selectedCount() === 0) return;
    const q = this.query().trim();
    const seeded = q ? `${q[0].toUpperCase()}${q.slice(1)}` : '';
    this.newPlaylistTitle.set(seeded);
    this.playlistPickerOpen.set(true);
  }

  closePlaylistPicker(): void {
    this.playlistPickerOpen.set(false);
    this.newPlaylistTitle.set('');
  }

  addSelectedToPlaylist(playlistId: string): void {
    const selected = this.selectedVideos();
    const playlist = this.playlistService.playlistById(playlistId);
    if (!playlist || selected.length === 0) return;
    let added = 0;
    for (const video of selected) {
      if (this.playlistService.addVideoToPlaylist(playlistId, video)) {
        added++;
      }
    }
    this.exitSelectionMode();
    this.toast.show(
      added === 0
        ? `Already in "${playlist.title}"`
        : `Added ${added} video${added === 1 ? '' : 's'} to "${playlist.title}"`,
      added === 0 ? 'info' : 'success',
    );
  }

  createAndAddToPlaylist(): void {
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
}
