import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { NoteEditorModalComponent } from '../../../shared/ui/note-editor-modal.component';
import { SaveToPlaylistModalService } from '../../../shared/ui/save-to-playlist-modal.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoWatchedOverlaysComponent } from '../../../shared/ui/video-watched-overlays.component';
import { AudioTrack } from '../../audio/models/audio.model';
import { AudioLibraryService } from '../../audio/services/audio-library.service';
import { AudioPlayerService } from '../../audio/services/audio-player.service';
import { ChannelService } from '../../channels/services/channel.service';
import { MomentBannerComponent } from '../components/moment-banner.component';
import { WatchQueuePanelComponent } from '../components/watch-queue-panel.component';
import { MomentListSectionComponent } from '../components/moment-list-section.component';
import {
  MomentPlaybackContext,
  buildMomentShareUrl,
  formatMomentNoteDraft,
  getActiveMoment,
  isValidMomentPlaybackContext,
  withMomentIndex,
} from '../models/moment-playback-context.model';
import { formatMomentTime } from '../services/moment-ranker';
import { SermonMoment } from '../services/sermon-rag.service';
import {
  Video,
  formatTimeAgo,
  formatViewCount,
  parseDurationSeconds,
} from '../models/video.model';
import { PlaylistService } from '../services/playlist.service';
import { VideoLibraryService } from '../services/video-library.service';
import { VideoNotesService } from '../services/video-notes.service';
import { VideoPlayerService } from '../services/video-player.service';
import { VideoService } from '../services/video.service';
import { WatchQueueService } from '../services/watch-queue.service';
import { UserSyncService } from '../../../core/services/user-sync.service';

interface DescriptionSegment {
  text: string;
  seconds?: number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          width?: string | number;
          height?: string | number;
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  destroy(): void;
}

let ytApiPromise: Promise<void> | null = null;

function ensureYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

@Component({
  selector: 'app-watch-video',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    CaEmptyStateComponent,
    CaSkeletonComponent,
    NoteEditorModalComponent,
    MomentBannerComponent,
    MomentListSectionComponent,
    WatchQueuePanelComponent,
    VideoWatchedOverlaysComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="watch-shell"
      [class.two-col]="screen.isDesktop()"
    >
      @if (loading()) {
        <div class="watch-columns" [class.two-col]="screen.isDesktop()" aria-busy="true">
          <span class="sr-only" role="status" aria-live="polite">Loading video...</span>
          <div class="primary-col">
            <ca-skeleton preset="rect" height="0" class="skeleton-player" />
            <div class="skeleton-info">
              <ca-skeleton preset="text" />
              <div class="skeleton-channel-row">
                <ca-skeleton preset="circle" width="40px" height="40px" />
                <div class="skeleton-channel-meta">
                  <ca-skeleton preset="rect" width="160px" height="14px" />
                  <ca-skeleton preset="rect" width="100px" height="11px" />
                </div>
              </div>
              <ca-skeleton preset="rect" height="84px" />
            </div>
          </div>
          <aside class="sidebar-col" aria-hidden="true">
            <ca-skeleton preset="listTile" />
            <ca-skeleton preset="listTile" />
            <ca-skeleton preset="listTile" />
            <ca-skeleton preset="listTile" />
          </aside>
        </div>
      } @else if (!video()) {
        <div class="empty-state-box">
          <ca-empty-state
            icon="videocam_off"
            title="Video not found"
            description="This video may have been removed or the link is incorrect."
            actionLabel="Back to Feed"
            (actionClick)="goToFeed()"
          />
        </div>
      } @else {
        <div class="watch-columns" [class.two-col]="screen.isDesktop()">
          <div class="primary-col">
            <div class="player-frame" #playerContainer>
              @if (video()!.streamUrl) {
                <video
                  #nativeVideo
                  class="native-video"
                  [src]="video()!.streamUrl"
                  controls
                  autoplay
                  playsinline
                  (loadedmetadata)="onVideoLoaded($event)"
                  (timeupdate)="onNativeTimeUpdate($event)"
                  (pause)="saveCurrentProgress()"
                  (ended)="onNativeEnded($event)"
                ></video>
              } @else {
                <div #ytHost class="yt-host"></div>
              }

              @if (countdown() !== null && nextUpVideo(); as nextV) {
                <div class="autoplay-overlay">
                  <p class="ap-label">Up next in {{ countdown() }}s</p>
                  <p class="ap-title">{{ nextV.title }}</p>
                  <div class="ap-actions">
                    <button type="button" class="pill-chip" (click)="cancelCountdown()">Cancel</button>
                    <button type="button" class="pill-chip active" (click)="playNextNow()">Play Now</button>
                  </div>
                </div>
              }
            </div>

            @if (momentContext(); as ctx) {
              <app-moment-banner
                [momentContext]="ctx"
                (previous)="onMomentPrevious()"
                (replay)="onMomentReplay()"
                (next)="onMomentNext()"
                (dismiss)="onMomentDismiss()"
                (copyLink)="onMomentCopyLink($event)"
                (share)="onMomentShare($event)"
                (saveNote)="onMomentSaveNote($event)"
              />
              <app-moment-list-section
                [momentContext]="ctx"
                (selectIndex)="onMomentSelect($event)"
              />
            }

            <div class="video-info">
              <h1 class="video-title">{{ video()!.title }}</h1>

              <div class="channel-bar">
                @if (video()!.channelId) {
                  <a class="channel-link" [routerLink]="['/channels', video()!.channelId]">
                    @if (video()!.channelAvatarUrl) {
                      <img
                        class="ch-avatar"
                        [src]="video()!.channelAvatarUrl"
                        [alt]="video()!.channelTitle"
                      />
                    } @else {
                      <span class="ch-avatar fallback">
                        {{ video()!.channelTitle.slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <div class="ch-meta">
                      <span class="ch-name">{{ video()!.channelTitle }}</span>
                      @if (channelSubtitle()) {
                        <span class="ch-subs">{{ channelSubtitle() }}</span>
                      }
                    </div>
                  </a>
                } @else {
                  <div class="channel-link">
                    @if (video()!.channelAvatarUrl) {
                      <img
                        class="ch-avatar"
                        [src]="video()!.channelAvatarUrl"
                        [alt]="video()!.channelTitle"
                      />
                    } @else {
                      <span class="ch-avatar fallback">
                        {{ video()!.channelTitle.slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <div class="ch-meta">
                      <span class="ch-name">{{ video()!.channelTitle }}</span>
                      @if (channelSubtitle()) {
                        <span class="ch-subs">{{ channelSubtitle() }}</span>
                      }
                    </div>
                  </div>
                }

                @if (video()!.channelId) {
                  <button
                    type="button"
                    class="pill-chip follow-btn"
                    [class.active]="!isSubscribed()"
                    [attr.aria-pressed]="isSubscribed()"
                    (click)="toggleSubscribe()"
                  >
                    <span class="material-symbols-rounded follow-icon" aria-hidden="true">
                      {{ isSubscribed() ? 'check' : 'add' }}
                    </span>
                    {{ isSubscribed() ? 'Following' : 'Follow' }}
                  </button>
                }

                <div class="bar-actions">
                  <button type="button" class="pill-chip active" (click)="askAi()">
                    <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
                    Ask AI
                  </button>

                  @if (matchedAudioTrack()) {
                    <button
                      type="button"
                      class="pill-chip active listen-audio-btn"
                      (click)="listenInAudio()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">headphones</span>
                      Listen
                    </button>
                  }

                  <button
                    type="button"
                    class="pill-chip fav-chip"
                    [class.active]="isFavourite()"
                    (click)="toggleFavourite()"
                    [attr.aria-pressed]="isFavourite()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true" [class.filled]="isFavourite()">favorite</span>
                    Favourite
                  </button>

                  <button
                    type="button"
                    class="pill-chip watch-later-chip"
                    [class.active]="isWatchLater()"
                    (click)="toggleWatchLater()"
                    [attr.aria-pressed]="isWatchLater()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">
                      {{ isWatchLater() ? 'bookmark_added' : 'watch_later' }}
                    </span>
                    {{ isWatchLater() ? 'Saved' : 'Watch Later' }}
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="isSavedAnywhere()"
                    [attr.aria-pressed]="isSavedAnywhere()"
                    (click)="openSaveModal()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">
                      {{ isSavedAnywhere() ? 'playlist_add_check' : 'playlist_add' }}
                    </span>
                    Save
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="watchQueue.isInQueue(video()!.id)"
                    [attr.aria-pressed]="watchQueue.isInQueue(video()!.id)"
                    (click)="addToQueueWithFeedback(video()!)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">
                      {{ watchQueue.isInQueue(video()!.id) ? 'playlist_add_check' : 'queue_music' }}
                    </span>
                    {{ watchQueue.isInQueue(video()!.id) ? 'Queued' : 'Queue' }}
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="hasNote()"
                    [attr.aria-pressed]="hasNote()"
                    (click)="noteOpen.set(true)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">sticky_note_2</span>
                    {{ hasNote() ? 'Note ✓' : 'Note' }}
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    (click)="openShare()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">share</span>
                    {{ shareButtonLabel() }}
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    title="Mini player"
                    (click)="minimizeToMini()"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">picture_in_picture_alt</span>
                    Mini
                  </button>
                </div>
              </div>

              <div class="desc-card" [class.expanded]="descExpanded()">
                <div class="desc-meta">
                  @if (video()!.viewCount > 0) {
                    <span>{{ formatViews(video()!.viewCount) }}</span>
                  }
                  @if (video()!.viewCount > 0 && video()!.publishedAt) {
                    <span class="meta-sep" aria-hidden="true">•</span>
                  }
                  @if (video()!.publishedAt) {
                    <span>{{ formatTime(video()!.publishedAt) }}</span>
                  }
                  @if (video()!.category) {
                    <span class="cat-badge">{{ video()!.category }}</span>
                  }
                  @if (library.isWatched(video()!.id)) {
                    <span class="watched-pill">
                      <span class="material-symbols-rounded watched-pill-icon" aria-hidden="true">check_circle</span>
                      Watched
                    </span>
                  }
                </div>

                @if (video()!.description) {
                  <p class="desc-text" [class.clamped]="!descExpanded()">
                    @for (seg of descriptionSegments(); track $index) {
                      @if (seg.seconds !== undefined) {
                        <button
                          type="button"
                          class="ts-link"
                          (click)="seekTo(seg.seconds!)"
                        >
                          {{ seg.text }}
                        </button>
                      } @else {
                        <span>{{ seg.text }}</span>
                      }
                    }
                  </p>
                  <button
                    type="button"
                    class="desc-toggle"
                    [attr.aria-expanded]="descExpanded()"
                    (click)="descExpanded.set(!descExpanded())"
                  >
                    {{ descExpanded() ? 'Show less' : '...more' }}
                  </button>
                }
              </div>
            </div>
          </div>

          <aside class="sidebar-col">
            @if (activePlaylist(); as pl) {
              <div class="queue-box playlist-box">
                <div class="queue-head">
                  <a class="section-heading playlist-link" [routerLink]="['/playlists', pl.id]">
                    {{ pl.title }}
                  </a>
                  <span class="playlist-progress">
                    {{ playlistTrackIndex() >= 0 ? playlistTrackIndex() + 1 : '-' }}/{{ pl.videos.length }}
                  </span>
                </div>
                <div class="playlist-controls" role="toolbar" aria-label="Playlist playback controls">
                  <div class="playlist-ctrl-group">
                    <button
                      type="button"
                      class="pl-ctrl-btn"
                      aria-label="Previous video in playlist"
                      title="Previous"
                      [disabled]="!prevPlaylistTrack()"
                      (click)="playPlaylistTrack(prevPlaylistTrack())"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">skip_previous</span>
                    </button>
                    <button
                      type="button"
                      class="pl-ctrl-btn"
                      aria-label="Next video in playlist"
                      title="Next"
                      [disabled]="!nextPlaylistTrack()"
                      (click)="playPlaylistTrack(nextPlaylistTrack())"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">skip_next</span>
                    </button>
                    <button
                      type="button"
                      class="pl-ctrl-btn"
                      [class.active]="playlistLoopMode() !== 'off'"
                      [attr.aria-pressed]="playlistLoopMode() !== 'off'"
                      [attr.aria-label]="loopModeLabel()"
                      [title]="loopModeLabel()"
                      (click)="cyclePlaylistLoop()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">
                        {{ playlistLoopMode() === 'one' ? 'repeat_one' : 'repeat' }}
                      </span>
                    </button>
                    <button
                      type="button"
                      class="pl-ctrl-btn"
                      [class.active]="playlistShuffle()"
                      [attr.aria-pressed]="playlistShuffle()"
                      aria-label="Shuffle playlist"
                      title="Shuffle"
                      (click)="togglePlaylistShuffle()"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">shuffle</span>
                    </button>
                  </div>
                  <label class="autoplay-toggle">
                    <span>Autoplay</span>
                    <input
                      type="checkbox"
                      role="switch"
                      class="app-selection-control"
                      [ngModel]="library.autoplay()"
                      (ngModelChange)="setAutoplay($event)"
                    />
                  </label>
                </div>
                <div class="related-list playlist-tracks">
                  @for (track of pl.videos; track track.id; let idx = $index) {
                    <a
                      class="related-row"
                      [class.now-playing]="track.id === video()!.id"
                      [attr.aria-current]="track.id === video()!.id ? 'true' : null"
                      [routerLink]="['/watch', track.id]"
                      [queryParams]="{ playlist: pl.id }"
                    >
                      <span class="pl-idx">{{ idx + 1 }}</span>
                      <div class="rel-thumb-wrap">
                        <img
                          class="rel-thumb"
                          [src]="track.thumbnailUrl"
                          [alt]="track.title"
                          loading="lazy"
                        />
                        @if (track.id === video()!.id) {
                          <span class="rel-playing">Playing</span>
                        } @else if (track.duration && track.duration !== '0:00') {
                          <span class="rel-dur">{{ track.duration }}</span>
                        }
                      </div>
                      <div class="rel-meta">
                        <span class="rel-title">{{ track.title }}</span>
                        <span class="rel-sub">{{ track.channelTitle }}</span>
                      </div>
                    </a>
                  }
                </div>
              </div>
            }

            <app-watch-queue-panel
              [currentVideoId]="video()!.id"
              (playVideo)="playQueuedVideo($event)"
              (askAiForVideo)="askAiForVideo($event)"
            />

            <div class="upnext-header">
              <h2 class="section-heading">Up Next</h2>
              @if (previousVideosAvailable()) {
                <button class="load-previous" type="button" [disabled]="loadingPreviousVideos()" (click)="loadPreviousVideos()">
                  {{ loadingPreviousVideos() ? 'Loading...' : previousLoadError() ? 'Retry previous videos' : 'Load previous videos' }}
                </button>
              }
              <label class="autoplay-toggle">
                <span>Autoplay</span>
                <input
                  type="checkbox"
                  role="switch"
                  class="app-selection-control"
                  [ngModel]="library.autoplay()"
                  (ngModelChange)="setAutoplay($event)"
                />
              </label>
            </div>

            @if (
              video() ||
              loadingMoreRecommendations() ||
              recommendationsLoadError() ||
              recommendationsHasMore()
            ) {
              <div class="related-list">
                @if (previousVideosAvailable()) {
                  <div #previousEnd></div>
                }
                @for (item of watchList(); track item.id) {
                  <div class="related-item-wrap">
                    <a
                      class="related-row"
                      [class.now-playing]="item.id === video()!.id"
                      [attr.aria-current]="item.id === video()!.id ? 'true' : null"
                      [routerLink]="['/watch', item.id]"
                    >
                      <div class="rel-thumb-wrap">
                        <img
                          class="rel-thumb"
                          [src]="item.thumbnailUrl"
                          [alt]="item.title"
                          loading="lazy"
                        />
                        <app-video-watched-overlays [videoId]="item.id" />
                        @if (item.id === video()!.id) {
                          <span class="rel-playing">Playing</span>
                        } @else if (item.duration && item.duration !== '0:00') {
                          <span class="rel-dur">{{ item.duration }}</span>
                        }
                      </div>
                      <div class="rel-meta">
                        <span class="rel-title">{{ item.title }}</span>
                        <span class="rel-sub">{{ item.channelTitle }}</span>
                        <span class="rel-sub">
                          @if (item.viewCount > 0) {
                            {{ formatViews(item.viewCount) }}
                          }
                          @if (item.viewCount > 0 && item.publishedAt) {
                            •
                          }
                          @if (item.publishedAt) {
                            {{ formatTime(item.publishedAt) }}
                          }
                        </span>
                      </div>
                    </a>
                    <button
                      type="button"
                      class="rel-more-btn"
                      [attr.aria-label]="'More actions for ' + item.title"
                      aria-haspopup="menu"
                      [attr.aria-expanded]="openMenuVideoId() === item.id"
                      (click)="toggleRelatedMenu(item.id, $event)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">more_vert</span>
                    </button>
                    @if (openMenuVideoId() === item.id) {
                      <div
                        class="rel-menu"
                        role="menu"
                        [attr.aria-label]="'Actions for ' + item.title"
                        (click)="$event.stopPropagation()"
                      >
                        <button
                          type="button"
                          class="rel-menu-item"
                          role="menuitem"
                          (click)="onRelatedAddToQueue(item)"
                        >
                          <span class="material-symbols-rounded" aria-hidden="true">
                            {{ watchQueue.isInQueue(item.id) ? 'playlist_add_check' : 'queue_music' }}
                          </span>
                          {{ watchQueue.isInQueue(item.id) ? 'In Queue' : 'Add to Queue' }}
                        </button>
                        <button
                          type="button"
                          class="rel-menu-item"
                          role="menuitem"
                          (click)="onRelatedToggleWatchLater(item)"
                        >
                          <span class="material-symbols-rounded" aria-hidden="true">
                            {{ library.isWatchLater(item.id) ? 'bookmark_added' : 'watch_later' }}
                          </span>
                          {{ library.isWatchLater(item.id) ? 'Remove Watch Later' : 'Watch Later' }}
                        </button>
                        <button
                          type="button"
                          class="rel-menu-item"
                          role="menuitem"
                          (click)="onRelatedSave(item)"
                        >
                          <span class="material-symbols-rounded" aria-hidden="true">playlist_add</span>
                          Save
                        </button>
                        <button
                          type="button"
                          class="rel-menu-item"
                          role="menuitem"
                          (click)="onRelatedShare(item)"
                        >
                          <span class="material-symbols-rounded" aria-hidden="true">share</span>
                          Share
                        </button>
                      </div>
                    }
                  </div>
                }
                @if (recommendationsHasMore()) {
                  <div
                    #recommendationsEnd
                    class="recommendations-load-more"
                    aria-live="polite"
                  >
                    @if (recommendationsLoadError()) {
                      <button type="button" (click)="retryRecommendationsPage()">
                        Couldn’t load videos. Retry
                      </button>
                    } @else if (loadingMoreRecommendations()) {
                      <span>Loading more videos...</span>
                    } @else {
                      <button type="button" (click)="loadNextRecommendationsPage()">
                        Load more videos
                      </button>
                    }
                  </div>
                } @else if (recommendationsLoadError()) {
                  <div class="recommendations-load-more">
                    <button type="button" (click)="retryRecommendationsPage()">Couldn’t load videos. Retry</button>
                  </div>
                }
              </div>
            }
          </aside>
        </div>
      }

      @if (noteOpen() && video(); as v) {
        <app-note-editor-modal
          [title]="v.title"
          [contextText]="v.channelTitle"
          [initialText]="momentNoteDraft() ?? currentNote()?.text ?? ''"
          [hasExistingNote]="hasNote()"
          (saveNote)="saveVideoNote($event)"
          (deleteNote)="deleteVideoNote()"
          (closeModal)="closeNoteModal()"
        />
      }

      @if (shareOpen() && video(); as v) {
        <div class="modal-backdrop" (click)="shareOpen.set(false)">
          <div
            class="modal-panel share-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Share video"
            aria-labelledby="share-modal-title"
            (click)="$event.stopPropagation()"
          >
            <div class="share-head">
              <h3 id="share-modal-title">Share</h3>
              <button
                type="button"
                class="icon-btn"
                aria-label="Close share dialog"
                (click)="shareOpen.set(false)"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </div>
            <div class="share-url-row">
              <input
                type="text"
                readonly
                class="share-input"
                aria-label="Share link"
                [value]="shareUrl()"
              />
              <button type="button" class="pill-chip active" (click)="copyShareUrl()">
                {{ copied() ? 'Copied' : 'Copy' }}
              </button>
            </div>
            <label class="share-start-check">
              <input
                type="checkbox"
                class="app-selection-control"
                [ngModel]="shareAtCurrent()"
                (ngModelChange)="shareAtCurrent.set($event)"
              />
              <span>Start at {{ formatSeconds(currentSecondsSnapshot()) }}</span>
            </label>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .watch-shell {
        width: 100%;
      }

      .theater-stage {
        width: 100%;
        background-color: var(--scrim);
        display: flex;
        justify-content: center;
      }

      .theater-frame {
        max-width: 1280px;
        max-height: 76vh;
        border-radius: 0 !important;
      }

      .watch-columns {
        width: 100%;
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .watch-columns.two-col {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 360px;
        align-items: start;
        padding: 20px clamp(20px, 2.5vw, 32px);
      }

      .primary-col {
        min-width: 0;
      }

      .player-frame {
        position: relative;
        width: 100%;
        max-width: var(--layout-width-player, 1280px);
        margin-inline: auto;
        aspect-ratio: 16 / 9;
        background-color: var(--scrim);
        border-radius: var(--radius-md);
        overflow: hidden;
      }

      .watch-columns:not(.two-col) .player-frame {
        max-height: 62dvh;
        max-width: calc(62dvh * 16 / 9);
        margin-inline: auto;
      }

      .yt-host,
      .native-video,
      :host ::ng-deep .player-frame iframe {
        width: 100%;
        height: 100%;
        border: 0;
        display: block;
      }

      .autoplay-overlay {
        position: absolute;
        inset: 0;
        background: color-mix(in srgb, var(--scrim) 82%, transparent);
        color: var(--on-scrim);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 20px;
        text-align: center;
        z-index: calc(var(--z-sticky) - 10);
      }

      .ap-label {
        margin: 0;
        font-size: 13px;
        opacity: 0.8;
      }

      .ap-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        max-width: 420px;
      }

      .ap-actions {
        display: flex;
        gap: 10px;
      }

      .video-info {
        padding-top: 14px;
      }

      .video-title {
        margin: 0 0 12px;
        font-size: 19px;
        font-weight: 700;
        line-height: 1.35;
      }

      .channel-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;
      }

      .bar-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-left: auto;
        min-width: 0;
        max-width: 100%;
      }

      .bar-actions .pill-chip {
        min-height: 36px;
        font-weight: 600;
      }

      .bar-actions .pill-chip:focus-visible,
      .channel-link:focus-visible,
      .playlist-link:focus-visible,
      .ts-link:focus-visible,
      .desc-toggle:focus-visible,
      .related-row:focus-visible,
      .load-previous:focus-visible,
      .recommendations-load-more button:focus-visible,
      .share-input:focus-visible,
      .share-head .icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .bar-actions .pill-chip:active,
      .desc-toggle:active,
      .load-previous:active,
      .recommendations-load-more button:active {
        opacity: 0.78;
      }

      .fav-chip.active,
      .fav-chip[aria-pressed='true'] {
        background-color: var(--favourite-soft);
        border-color: color-mix(in srgb, var(--favourite) 50%, transparent);
        color: var(--favourite);
      }

      .watch-later-chip.active,
      .watch-later-chip[aria-pressed='true'] {
        background-color: var(--watch-later-soft);
        border-color: color-mix(in srgb, var(--watch-later) 50%, transparent);
        color: var(--watch-later);
      }

      @media (max-width: 599px) {
        .watch-columns {
          padding: 12px;
        }

        .bar-actions {
          margin-left: 0;
          width: 100%;
        }

        .bar-actions .pill-chip {
          height: auto;
          padding-block: 6px;
          padding-inline: 11px;
        }
      }

      .channel-link {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .ch-avatar {
        width: 40px;
        height: 40px;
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

      .follow-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-weight: 600;
      }

      .follow-btn.active {
        background-color: var(--accent);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .follow-icon {
        font-size: 16px;
      }

      .ch-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .ch-name {
        font-weight: 600;
        font-size: 14px;
      }

      .ch-subs {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .desc-card {
        background-color: var(--surface-variant);
        border-radius: var(--radius-md);
        padding: 12px 14px;
      }

      .desc-meta {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 13px;
        font-weight: 600;
        margin-bottom: 6px;
      }

      .meta-sep {
        color: var(--on-surface-muted);
      }

      .cat-badge {
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 11px;
      }

      .watched-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 11px;
      }

      .watched-pill-icon {
        font-size: 13px;
      }

      .desc-text {
        margin: 0;
        font-size: 13px;
        line-height: 1.5;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .desc-text.clamped {
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .ts-link {
        color: var(--accent-text);
        font-weight: 600;
      }

      @media (hover: hover) {
        .ts-link:hover {
          text-decoration: underline;
        }
      }

      .desc-toggle {
        margin-top: 6px;
        font-size: 13px;
        font-weight: 600;
      }

      .sidebar-col {
        display: flex;
        flex-direction: column;
        gap: 14px;
        min-width: 0;
      }

      .queue-box {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: 12px;
      }

      .playlist-box {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      @media (hover: hover) {
        .playlist-link:hover {
          color: var(--accent-text);
        }
      }

      .playlist-controls {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        padding-bottom: 6px;
        border-bottom: 1px solid var(--surface-border);
      }

      .playlist-ctrl-group {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .pl-ctrl-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .pl-ctrl-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .pl-ctrl-btn.active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .pl-ctrl-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .pl-ctrl-btn:focus-visible,
      .rel-more-btn:focus-visible,
      .rel-menu-item:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .pl-ctrl-btn:hover:not(:disabled) {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }

        .pl-ctrl-btn.active:hover:not(:disabled) {
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }
      }

      .playlist-progress {
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .playlist-tracks {
        max-height: 360px;
        overflow-y: auto;
      }

      .pl-idx {
        width: 18px;
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
        text-align: center;
        flex-shrink: 0;
        align-self: center;
      }

      .queue-head,
      .upnext-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .section-heading {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
      }

      .load-previous {
        border: 0;
        padding: 4px;
        background: transparent;
        color: var(--accent-text);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }

      .clear-q {
        font-size: 12px;
        color: var(--accent-text);
        font-weight: 600;
      }

      .autoplay-toggle {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--on-surface-muted);
        cursor: pointer;
      }

      .related-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .recommendations-load-more {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 8px;
        color: var(--on-surface-muted);
        text-align: center;
        font-size: 12px;
      }

      .recommendations-load-more button {
        border: 0;
        padding: 4px 8px;
        background: transparent;
        color: var(--accent-text);
        font: inherit;
        cursor: pointer;
      }

      .related-item-wrap {
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: 2px;
        min-width: 0;
      }

      .rel-more-btn {
        flex-shrink: 0;
        width: 32px;
        height: 32px;
        margin-top: 4px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .rel-more-btn .material-symbols-rounded {
        font-size: 18px;
      }

      @media (hover: hover) {
        .rel-more-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .rel-menu {
        position: absolute;
        top: 36px;
        right: 0;
        min-width: 196px;
        padding: 6px;
        background-color: var(--surface-elevated);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-2);
        z-index: var(--z-popover);
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .rel-menu-item {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        font-size: 13px;
        font-weight: 500;
        color: var(--on-surface);
        text-align: left;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .rel-menu-item .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .rel-menu-item:hover {
          background-color: var(--surface-variant);
        }
      }

      .queue-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .q-remove {
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .related-row {
        flex: 1;
        display: flex;
        gap: 10px;
        align-items: flex-start;
        min-width: 0;
        padding: 6px;
        border-radius: var(--radius-sm);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .related-row:active {
        background-color: var(--surface-variant);
      }

      @media (hover: hover) {
        .related-row:hover {
          background-color: var(--surface-variant);
        }
      }

      @media (pointer: coarse) {
        .bar-actions .pill-chip {
          min-height: var(--touch-min);
        }

        .desc-toggle,
        .load-previous,
        .recommendations-load-more button {
          min-height: var(--control-md);
        }
      }

      .related-row.now-playing {
        background-color: var(--accent-soft);
        outline: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
      }

      .rel-playing {
        position: absolute;
        left: 4px;
        bottom: 4px;
        z-index: calc(var(--z-raise) + 1);
        padding: 1px 6px;
        border-radius: var(--radius-xs);
        font-size: 10px;
        font-weight: 700;
        background: var(--accent);
        color: var(--on-accent);
      }

      .rel-thumb-wrap {
        position: relative;
        flex-shrink: 0;
        overflow: hidden;
        border-radius: var(--radius-sm);
      }

      .rel-thumb {
        width: clamp(112px, 32vw, 156px);
        aspect-ratio: 16 / 9;
        object-fit: cover;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        display: block;
      }

      .rel-dur {
        position: absolute;
        right: 4px;
        bottom: 4px;
        z-index: calc(var(--z-raise) + 1);
        padding: 1px 5px;
        border-radius: var(--radius-xs);
        font-size: 10px;
        font-weight: 600;
        background: color-mix(in srgb, var(--scrim) 85%, transparent);
        color: var(--on-scrim);
      }

      .rel-meta {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
      }

      .rel-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .rel-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .skeleton-player {
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
        overflow: hidden;
      }

      .skeleton-player ::ng-deep .sk-block {
        height: 100% !important;
      }

      .skeleton-info {
        padding-top: 14px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .skeleton-channel-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .skeleton-channel-meta {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .empty-state-box {
        padding: 48px 16px;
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

      .share-modal {
        max-width: 420px;
        padding: 16px;
        gap: 12px;
      }

      .share-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .share-head h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .share-url-row {
        display: flex;
        gap: 8px;
      }

      .share-input {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        background-color: var(--bg);
        font-size: 13px;
      }

      .share-start-check {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        cursor: pointer;
      }
    `,
  ],
})
export class WatchVideoComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly videoService = inject(VideoService);
  readonly channels = inject(ChannelService);
  readonly screen = inject(ScreenClassService);
  readonly library = inject(VideoLibraryService);
  readonly watchQueue = inject(WatchQueueService);
  readonly playlistService = inject(PlaylistService);
  private readonly saveModal = inject(SaveToPlaylistModalService);
  private readonly toast = inject(ToastService);
  readonly notes = inject(VideoNotesService);
  readonly userSync = inject(UserSyncService);
  private readonly playerService = inject(VideoPlayerService);
  private readonly audioLibrary = inject(AudioLibraryService);
  private readonly audioPlayer = inject(AudioPlayerService);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly aiSearch = inject(AiSearchLauncherService);

  private recommendationsObserver?: IntersectionObserver;
  private previousObserver?: IntersectionObserver;
  private previousLoadingEnabled = false;
  private previousScrollArmed = false;
  private previousCursor?: Video;
  private previousPage = 0;
  private previousTotalPages = 0;
  private nextPage = 0;
  private nextTotalPages = 0;
  private lastPreviousPageKey: string | null = null;

  @ViewChild('previousEnd')
  set previousEndRef(ref: ElementRef<HTMLDivElement> | undefined) {
    this.previousObserver?.disconnect();
    this.previousObserver = undefined;
    if (!ref || typeof IntersectionObserver === 'undefined') return;
    this.previousObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          if (this.previousLoadingEnabled && !this.loadingPreviousVideos()) {
            this.previousScrollArmed = true;
          }
        } else if (this.previousLoadingEnabled && this.previousScrollArmed &&
                   !this.loadingPreviousVideos() && !this.previousLoadError()) {
          this.previousScrollArmed = false;
          this.zone.run(() => void this.loadPreviousVideos());
        }
      }
    }, { rootMargin: '100px 0px' });
    this.previousObserver.observe(ref.nativeElement);
  }

  @ViewChild('recommendationsEnd')
  set recommendationsEndRef(ref: ElementRef<HTMLDivElement> | undefined) {
    this.recommendationsObserver?.disconnect();
    this.recommendationsObserver = undefined;
    if (!ref || typeof IntersectionObserver === 'undefined') return;

    this.recommendationsObserver = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((entry) => entry.isIntersecting) &&
          !this.loadingMoreRecommendations() &&
          !this.recommendationsLoadError()
        ) {
          this.zone.run(() => this.loadNextRecommendationsPage());
        }
      },
      { rootMargin: '240px 0px' },
    );
    this.recommendationsObserver.observe(ref.nativeElement);
  }

  private ytHostRef?: ElementRef<HTMLDivElement>;
  private ytPlayerReady = false;
  private ytMountGeneration = 0;

  @ViewChild('ytHost')
  set ytHost(value: ElementRef<HTMLDivElement> | undefined) {
    if (this.ytHostRef?.nativeElement === value?.nativeElement) return;
    this.ytHostRef = value;
    if (value) void this.mountYouTubePlayer(value.nativeElement);
  }
  @ViewChild('nativeVideo') nativeVideoRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('playerContainer') playerContainerRef?: ElementRef<HTMLDivElement>;

  readonly video = signal<Video | null>(null);
  readonly matchedAudioTrack = signal<AudioTrack | null>(null);
  readonly momentContext = signal<MomentPlaybackContext | null>(null);
  readonly momentNoteDraft = signal<string | null>(null);
  readonly shareButtonLabel = computed(() => {
    const ctx = this.momentContext();
    const active = ctx ? getActiveMoment(ctx) : null;
    return active ? `Share at ${formatMomentTime(active.startSeconds)}` : 'Share';
  });
  readonly activePlaylistId = signal<string | null>(null);
  readonly playlistLoopMode = signal<'off' | 'all' | 'one'>('off');
  readonly playlistShuffle = signal<boolean>(false);
  readonly openMenuVideoId = signal<string | null>(null);
  readonly activePlaylist = computed(() => {
    const id = this.activePlaylistId();
    return id ? this.playlistService.playlistById(id) : null;
  });
  readonly playlistTrackIndex = computed(() => {
    const pl = this.activePlaylist();
    const vid = this.video()?.id;
    if (!pl || !vid) return -1;
    return pl.videos.findIndex((item) => item.id === vid);
  });
  readonly loopModeLabel = computed(() => {
    const mode = this.playlistLoopMode();
    if (mode === 'all') return 'Loop playlist: All (click to loop one)';
    if (mode === 'one') return 'Loop playlist: One (click to turn off)';
    return 'Loop playlist: Off (click to loop all)';
  });
  readonly prevPlaylistTrack = computed<Video | null>(() => {
    const pl = this.activePlaylist();
    const idx = this.playlistTrackIndex();
    if (!pl || pl.videos.length === 0 || idx < 0) return null;
    if (idx > 0) return pl.videos[idx - 1];
    if (this.playlistLoopMode() === 'all' && pl.videos.length > 1) {
      return pl.videos[pl.videos.length - 1];
    }
    return null;
  });
  readonly nextPlaylistTrack = computed<Video | null>(() => {
    const pl = this.activePlaylist();
    const idx = this.playlistTrackIndex();
    if (!pl || pl.videos.length === 0 || idx < 0) return null;
    if (this.playlistShuffle() && pl.videos.length > 1) {
      const candidates = pl.videos.filter((_, i) => i !== idx);
      return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
    }
    if (idx + 1 < pl.videos.length) return pl.videos[idx + 1];
    if (this.playlistLoopMode() === 'all' && pl.videos.length > 1) {
      return pl.videos[0];
    }
    return null;
  });
  readonly channelSubtitle = computed<string | null>(() => {
    const v = this.video();
    if (!v) return null;
    const parts: string[] = [];
    if (v.subscriberCount) parts.push(v.subscriberCount);
    if (v.groupName) parts.push(v.groupName);
    return parts.length > 0 ? parts.join(' · ') : null;
  });
  readonly related = signal<Video[]>([]);
  readonly previousVideos = signal<Video[]>([]);
  readonly previousVideosAvailable = signal(false);
  readonly loadingPreviousVideos = signal(false);
  readonly previousLoadError = signal(false);
  readonly watchList = computed(() => {
    const current = this.video();
    const previous = this.previousVideos();
    const previousIds = new Set(previous.map((item) => item.id));
    return [...previous, ...(current ? [current] : []), ...this.related().filter((item) => !previousIds.has(item.id))];
  });
  readonly loading = signal<boolean>(true);
  readonly descExpanded = signal<boolean>(false);
  readonly shareOpen = signal<boolean>(false);
  readonly noteOpen = signal<boolean>(false);
  readonly shareAtCurrent = signal<boolean>(false);
  readonly copied = signal<boolean>(false);
  readonly currentSecondsSnapshot = signal<number>(0);
  readonly countdown = signal<number | null>(null);
  readonly loadingMoreRecommendations = signal<boolean>(false);
  readonly recommendationsLoadError = signal<boolean>(false);

  private ytPlayer: YTPlayerInstance | null = null;
  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private pendingQueueVideoId: string | null = null;
  private initialStartSeconds = 0;
  private nativePlaybackVideoId: string | null = null;
  private sessionProgressStarted = false;
  readonly recommendationsHasMore = signal<boolean>(false);
  private recommendationsInitialLoadComplete = false;
  private recommendationsCursor?: Video;
  private lastRecommendationsPageKey: string | null = null;
  private recommendationsGeneration = 0;

  readonly isSubscribed = computed(() => {
    const chId = this.video()?.channelId;
    return chId ? this.channels.subscribedIds().includes(chId) : false;
  });

  readonly isWatchLater = computed(() => {
    const id = this.video()?.id;
    return id ? this.library.isWatchLater(id) : false;
  });

  readonly isSavedAnywhere = computed(() => {
    const id = this.video()?.id;
    if (!id) return false;
    return this.isWatchLater() || this.playlistService.isInAnyPlaylist(id);
  });

  toggleWatchLater(): void {
    const v = this.video();
    if (!v) return;
    const added = this.library.toggleWatchLater(v);
    this.toast.show(
      added ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
  }

  openSaveModal(): void {
    const v = this.video();
    if (!v) return;
    this.saveModal.open(v);
  }

  readonly isFavourite = computed(() => {
    const v = this.video();
    if (!v) return false;
    const itemType = v.type === 'SHORT' ? 'favourite_short' : 'favourite_video';
    return this.userSync.isFavourite(itemType, v.id);
  });

  toggleFavourite(): void {
    const video = this.video();
    if (!video) return;
    const itemType = video.type === 'SHORT' ? 'favourite_short' : 'favourite_video';
    const applied = this.userSync.setFavourite({
      itemType,
      itemId: video.id,
      favourite: !this.isFavourite(),
      payloadSnapshot: {
        id: video.id,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        channelId: video.channelId,
        channelTitle: video.channelTitle,
        duration: video.duration,
        viewCount: video.viewCount,
        publishedAt: video.publishedAt,
        type: video.type,
      },
    });
    if (!applied) {
      this.toast.show('Sign in to favourite videos', 'info');
    }
  }

  readonly currentNote = computed(() => {
    const id = this.video()?.id;
    return id ? this.notes.getNote('video', id) : null;
  });

  readonly hasNote = computed(() => this.currentNote() !== null);

  saveVideoNote(text: string): void {
    const v = this.video();
    if (!v) return;
    this.notes.saveNote('video', v.id, text, v.channelTitle);
    this.momentNoteDraft.set(null);
    this.noteOpen.set(false);
    this.toast.show('Note saved', 'success');
  }

  deleteVideoNote(): void {
    const v = this.video();
    if (!v) return;
    this.notes.deleteNote('video', v.id);
    this.momentNoteDraft.set(null);
    this.noteOpen.set(false);
  }

  closeNoteModal(): void {
    this.momentNoteDraft.set(null);
    this.noteOpen.set(false);
  }

  readonly nextUpVideo = computed<Video | null>(() => {
    const nextFromPlaylist = this.nextPlaylistTrack();
    if (nextFromPlaylist) return nextFromPlaylist;
    const currentId = this.video()?.id;
    const queued = this.library.queue().find((item) => item.id !== currentId);
    return queued ?? this.related()[0] ?? null;
  });

  readonly descriptionSegments = computed<DescriptionSegment[]>(() => {
    const text = this.video()?.description ?? '';
    if (!text) return [];
    const regex = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b(?!\s*(?:am|pm)\b)/gi;
    const segments: DescriptionSegment[] = [];
    let lastIndex = 0;
    for (const match of text.matchAll(regex)) {
      const idx = match.index ?? 0;
      if (idx > lastIndex) {
        segments.push({ text: text.slice(lastIndex, idx) });
      }
      const p1 = Number(match[1]);
      const p2 = Number(match[2]);
      const p3 = match[3] !== undefined ? Number(match[3]) : null;
      const seconds = p3 !== null ? p1 * 3600 + p2 * 60 + p3 : p1 * 60 + p2;
      segments.push({ text: match[0], seconds });
      lastIndex = idx + match[0].length;
    }
    if (lastIndex < text.length) {
      segments.push({ text: text.slice(lastIndex) });
    }
    return segments;
  });

  readonly shareUrl = computed(() => {
    const v = this.video();
    if (!v || typeof window === 'undefined') return '';
    const base = `${window.location.origin}/watch/${v.id}`;
    if (this.shareAtCurrent() && this.currentSecondsSnapshot() > 0) {
      return `${base}?t=${this.currentSecondsSnapshot()}`;
    }
    return base;
  });

  ngOnInit(): void {
    this.playerService.closeMiniPlayer();
    this.audioPlayer.pause();
    void this.channels.loadSubscriptions();
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(
      async ([params, qp]) => {
        const id = params.get('id');
        this.activePlaylistId.set(qp.get('playlist'));
        if (!id) return;
        const timestamp = qp.get('t') ?? qp.get('start');
        const seconds = timestamp?.trim() ? Number(timestamp) : NaN;
        const startAt = Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
        this.syncMomentContextForRoute(id);
        await this.loadVideo(id, startAt);
      },
    );
  }

  ngOnDestroy(): void {
    this.recommendationsGeneration++;
    this.recommendationsObserver?.disconnect();
    this.previousObserver?.disconnect();
    this.saveCurrentProgress();
    this.teardownPlayers();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.openMenuVideoId() !== null) {
      this.openMenuVideoId.set(null);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.shareOpen()) {
        event.preventDefault();
        this.shareOpen.set(false);
        return;
      }
      if (this.openMenuVideoId() !== null) {
        event.preventDefault();
        this.openMenuVideoId.set(null);
        return;
      }
    }
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    switch (event.key.toLowerCase()) {
      case ' ':
      case 'k':
        event.preventDefault();
        this.togglePlayPause();
        break;
      case 'j':
        this.seekRelative(-10);
        break;
      case 'l':
        this.seekRelative(10);
        break;
      case 'arrowleft':
        this.seekRelative(-5);
        break;
      case 'arrowright':
        this.seekRelative(5);
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      case 'm':
        this.toggleMute();
        break;
    }
  }

  private async loadVideo(id: string, queryStartSeconds: number | null): Promise<void> {
    const generation = ++this.recommendationsGeneration;
    this.saveCurrentProgress();
    this.cancelCountdown();
    this.related.set([]);
    this.previousVideos.set([]);
    this.previousCursor = undefined;
    this.previousPage = 0;
    this.previousTotalPages = 0;
    this.nextPage = 0;
    this.nextTotalPages = 0;
    this.lastPreviousPageKey = null;
    this.previousVideosAvailable.set(false);
    this.loadingPreviousVideos.set(false);
    this.previousLoadError.set(false);
    this.previousLoadingEnabled = false;
    this.previousScrollArmed = false;
    this.recommendationsHasMore.set(false);
    this.recommendationsInitialLoadComplete = false;
    this.loadingMoreRecommendations.set(false);
    this.recommendationsLoadError.set(false);
    this.recommendationsCursor = undefined;
    this.lastRecommendationsPageKey = null;
    if (!this.video()) {
      this.loading.set(true);
    }
    this.descExpanded.set(false);

    const v = await this.videoService.fetchVideoById(id);
    if (generation !== this.recommendationsGeneration) return;
    if (v && v.id === this.pendingQueueVideoId) {
      this.library.removeFromQueue(v.id);
    }
    this.pendingQueueVideoId = null;
    // Save the old session before changing video identity, then reject late
    // callbacks from its player so they cannot overwrite the new video's mark.
    this.saveCurrentProgress();
    const previousUrl = this.video()?.streamUrl;
    this.teardownPlayers();
    this.nativePlaybackVideoId = null;
    this.sessionProgressStarted = false;
    this.video.set(v);
    this.watchQueue.setCurrentVideo(v?.id ?? null);
    this.matchedAudioTrack.set(null);
    this.loading.set(false);

    if (!v) return;

    void this.checkAudioTrack(v.id, generation);

    this.library.recordHistoryVisit(v);
    this.analytics.trackFeatureAction('video_player', 'video_play', {
      videoId: v.id,
      channelId: v.channelId,
    });

    this.initialStartSeconds =
      queryStartSeconds ?? this.library.resumeSeconds(v.id, parseDurationSeconds(v.duration));
    this.previousCursor = v;
    this.recommendationsCursor = v;
    // The host remains mounted when moving between YouTube videos. For a new
    // host (initial load or native transition), the ViewChild setter mounts it.
    if (!v.streamUrl && this.ytHostRef?.nativeElement) {
      void this.mountYouTubePlayer(this.ytHostRef.nativeElement);
    } else if (v.streamUrl && v.streamUrl === previousUrl && this.nativeVideoRef?.nativeElement) {
      const element = this.nativeVideoRef.nativeElement;
      if (element.readyState >= 1) this.applyNativeStart(element, v.id);
    }
    if (v.channelId) void this.loadChannelPageCounts(v, generation);
  }

  private async mountYouTubePlayer(host: HTMLDivElement): Promise<void> {
    const mountGeneration = ++this.ytMountGeneration;
    await ensureYouTubeIframeApi();
    const v = this.video();
    if (mountGeneration !== this.ytMountGeneration ||
        this.ytHostRef?.nativeElement !== host || !host.isConnected ||
        !v || v.streamUrl || !window.YT?.Player) return;

    const ytId = v.id;
    const playerTarget = document.createElement('div');
    host.replaceChildren(playerTarget);
    this.ytPlayer = new window.YT.Player(playerTarget, {
      width: '100%',
      height: '100%',
      videoId: ytId,
      playerVars: {
        autoplay: 1,
        rel: 0,
        playsinline: 1,
        start: this.initialStartSeconds > 0 ? this.initialStartSeconds : 0,
      },
      events: {
        onReady: (event) => {
          if (mountGeneration !== this.ytMountGeneration || this.video()?.id !== ytId) return;
          this.ytPlayerReady = true;
          const current = this.video();
          if (current && !current.streamUrl) {
            event.target.loadVideoById({
              videoId: current.id,
              startSeconds: this.initialStartSeconds,
            });
          }
          this.startProgressPolling();
        },
        onStateChange: (ev) => {
          if (mountGeneration !== this.ytMountGeneration || this.video()?.id !== ytId) return;
          const state = window.YT?.PlayerState;
          if (ev.data === state?.PLAYING && !this.progressTimer) {
            this.startProgressPolling();
          } else if (ev.data === state?.PAUSED) {
            this.saveCurrentProgress();
          } else if (ev.data === state?.ENDED) {
            this.markCurrentVideoCompleted();
            this.onPlaybackEnded();
          }
        },
      },
    });
  }

  private startProgressPolling(): void {
    if (this.progressTimer) clearInterval(this.progressTimer);
    this.progressTimer = setInterval(() => this.saveCurrentProgress(), 5000);
  }

  markCurrentVideoCompleted(): void {
    const v = this.video();
    if (!v) return;
    let dur = 0;
    if (this.ytPlayer) {
      dur = this.ytPlayer.getDuration?.() ?? 0;
    } else if (this.nativeVideoRef?.nativeElement) {
      dur = this.nativeVideoRef.nativeElement.duration || 0;
    }
    this.library.markWatched(v, dur > 0 ? dur : parseDurationSeconds(v.duration));
  }

  private saveCurrentProgress(): void {
    const v = this.video();
    if (!v) return;
    if (this.ytPlayer && this.ytPlayerReady) {
      const pos = this.ytPlayer.getCurrentTime?.() ?? 0;
      const dur = this.ytPlayer.getDuration?.() ?? 0;
      if (this.isSessionProgress(pos)) {
        this.library.recordProgress(v, pos, dur);
      }
    } else if (this.nativePlaybackVideoId === v.id && this.nativeVideoRef?.nativeElement) {
      const el = this.nativeVideoRef.nativeElement;
      if (this.isSessionProgress(el.currentTime)) {
        this.library.recordProgress(v, el.currentTime, el.duration || 0);
      }
    }
  }

  private teardownPlayers(): void {
    this.ytMountGeneration++;
    this.ytPlayerReady = false;
    if (this.progressTimer) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    this.cancelCountdown();
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // ignore
      }
      this.ytPlayer = null;
    }
  }

  onVideoLoaded(event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    const video = this.video();
    if (!el || !video?.streamUrl || el !== this.nativeVideoRef?.nativeElement) return;
    this.applyNativeStart(el, video.id);
  }

  private applyNativeStart(el: HTMLVideoElement, videoId: string): void {
    this.nativePlaybackVideoId = videoId;
    if (Number.isFinite(el.duration) && this.initialStartSeconds < el.duration) {
      el.currentTime = this.initialStartSeconds;
    }
  }

  onNativeTimeUpdate(event: Event): void {
    const el = event.target as HTMLVideoElement | null;
    const v = this.video();
    if (!el || !v || this.nativePlaybackVideoId !== v.id ||
        el !== this.nativeVideoRef?.nativeElement) return;
    if (Math.floor(el.currentTime) % 5 === 0 && this.isSessionProgress(el.currentTime)) {
      this.library.recordProgress(v, el.currentTime, el.duration || 0);
    }
  }

  private isSessionProgress(position: number): boolean {
    if (!Number.isFinite(position) || position <= 0) return false;
    // Seeking to the route's initial position can emit a time update before
    // playback. Do not mistake that seek for user progress.
    if (Math.abs(position - this.initialStartSeconds) >= 1) this.sessionProgressStarted = true;
    return this.sessionProgressStarted;
  }

  onNativeEnded(event: Event): void {
    if (event.target !== this.nativeVideoRef?.nativeElement ||
        this.nativePlaybackVideoId !== this.video()?.id) return;
    this.markCurrentVideoCompleted();
    this.onPlaybackEnded();
  }

  onPlaybackEnded(): void {
    if (this.activePlaylist() && this.playlistLoopMode() === 'one') {
      this.seekTo(0);
      return;
    }
    if (!this.library.autoplay()) return;
    void this.startAutoplayCountdown();
  }

  cyclePlaylistLoop(): void {
    const current = this.playlistLoopMode();
    const next = current === 'off' ? 'all' : current === 'all' ? 'one' : 'off';
    this.playlistLoopMode.set(next);
  }

  togglePlaylistShuffle(): void {
    this.playlistShuffle.update((v) => !v);
  }

  playPlaylistTrack(track: Video | null): void {
    const plId = this.activePlaylistId();
    if (!track || !plId) return;
    this.cancelCountdown();
    void this.router.navigate(['/watch', track.id], { queryParams: { playlist: plId } });
  }

  toggleRelatedMenu(videoId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.openMenuVideoId.update((curr) => (curr === videoId ? null : videoId));
  }

  onRelatedAddToQueue(video: Video): void {
    this.openMenuVideoId.set(null);
    this.addToQueueWithFeedback(video);
  }

  onRelatedToggleWatchLater(video: Video): void {
    this.openMenuVideoId.set(null);
    const added = this.library.toggleWatchLater(video);
    this.toast.show(
      added ? 'Saved to Watch Later' : 'Removed from Watch Later',
      'success',
    );
  }

  onRelatedSave(video: Video): void {
    this.openMenuVideoId.set(null);
    this.saveModal.open(video);
  }

  onRelatedShare(video: Video): void {
    this.openMenuVideoId.set(null);
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/watch/${encodeURIComponent(video.id)}`;
    if (navigator.share) {
      void navigator.share({ title: video.title, url }).catch(() => {
        void navigator.clipboard?.writeText(url);
        this.toast.show('Link copied to clipboard', 'success');
      });
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      this.toast.show('Link copied to clipboard', 'success');
    }
  }

  goToFeed(): void {
    void this.router.navigate(['/feed']);
  }

  setAutoplay(enabled: boolean): void {
    this.library.setAutoplay(enabled);
    if (!enabled) this.cancelCountdown();
  }

  private async startAutoplayCountdown(): Promise<void> {
    const generation = this.recommendationsGeneration;
    if (!this.nextUpVideo() && this.recommendationsHasMore()) {
      await this.loadMoreRecommendations(generation);
    }
    if (generation !== this.recommendationsGeneration ||
        !this.library.autoplay() || !this.nextUpVideo()) return;
    this.cancelCountdown();
    this.countdown.set(5);
    this.countdownTimer = setInterval(() => {
      if (!this.library.autoplay() || !this.nextUpVideo()) {
        this.cancelCountdown();
        return;
      }
      const cur = this.countdown();
      if (cur === null) return;
      if (cur <= 1) {
        void this.playNextNow();
      } else {
        this.countdown.set(cur - 1);
      }
    }, 1000);
  }

  cancelCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.countdown.set(null);
  }

  async playNextNow(): Promise<void> {
    this.cancelCountdown();
    if (this.pendingQueueVideoId !== null) return;
    const next = this.nextUpVideo();
    if (!next) return;

    const playlistId = this.nextPlaylistTrack() ? this.activePlaylistId() : null;
    if (!playlistId) {
      const head = this.library.queue()[0];
      if (head && head.id === this.video()?.id) this.library.removeFromQueue(head.id);
      if (this.library.queue()[0]?.id === next.id) this.pendingQueueVideoId = next.id;
    }

    try {
      const navigated = playlistId
        ? await this.router.navigate(['/watch', next.id], { queryParams: { playlist: playlistId } })
        : await this.router.navigate(['/watch', next.id]);
      if (navigated) return;
    } catch {
      // The queue still holds the video for another attempt.
    }
    if (this.pendingQueueVideoId === next.id) this.pendingQueueVideoId = null;
  }

  loadNextRecommendationsPage(): void {
    void this.loadMoreRecommendations(this.recommendationsGeneration);
  }

  private async loadChannelPageCounts(current: Video, generation: number): Promise<void> {
    try {
      const counts = await this.videoService.fetchChannelPosition(current.id);
      if (generation !== this.recommendationsGeneration) return;
      this.previousTotalPages = Math.ceil(counts.newer / 16);
      this.nextTotalPages = Math.ceil(counts.older / 16);
      this.previousLoadError.set(false);
      this.previousVideosAvailable.set(this.previousPage < this.previousTotalPages);
      this.recommendationsHasMore.set(this.nextPage < this.nextTotalPages);
      if (this.recommendationsHasMore()) void this.loadMoreRecommendations(generation);
    } catch {
      if (generation === this.recommendationsGeneration) {
        this.previousLoadError.set(true);
        this.previousVideosAvailable.set(false);
        this.recommendationsLoadError.set(true);
      }
    }
  }

  async loadPreviousVideos(): Promise<void> {
    const current = this.video();
    const cursor = this.previousCursor;
    if (!current?.channelId || !cursor || !this.previousVideosAvailable() || this.loadingPreviousVideos()) return;
    if (this.previousLoadError()) {
      this.lastPreviousPageKey = null;
    }
    this.previousLoadingEnabled = true;
    this.previousScrollArmed = false;
    this.loadingPreviousVideos.set(true);
    this.previousLoadError.set(false);
    const generation = this.recommendationsGeneration;
    try {
      const page = await this.videoService.queryVideos({
        channelId: current.channelId,
        type: 'VIDEO',
        sort: 'oldest',
        limit: 16,
        publishedAfter: cursor.publishedAt,
        afterId: cursor.id,
      });
      if (generation !== this.recommendationsGeneration) return;
      const key = page.map((item) => item.id).join('\u0000');
      if (page.length > 0 && key === this.lastPreviousPageKey) {
        throw new Error('Previous video pagination did not advance');
      }
      const knownIds = new Set(this.previousVideos().map((item) => item.id));
      const cursorTime = Date.parse(cursor.publishedAt);
      const items = page.filter((item) => {
        const time = Date.parse(item.publishedAt);
        if (!item.id || knownIds.has(item.id) ||
            !(time > cursorTime || (time === cursorTime && item.id > cursor.id))) return false;
        knownIds.add(item.id);
        return true;
      });
      if (page.length > 0 && items.length === 0) {
        throw new Error('Previous video page did not advance');
      }
      this.lastPreviousPageKey = key;
      if (items.length) {
        this.previousCursor = items[items.length - 1];
        this.previousVideos.set([...items.reverse(), ...this.previousVideos()]);
      }
      this.previousPage++;
      this.previousVideosAvailable.set(this.previousPage < this.previousTotalPages && items.length > 0);
    } catch {
      if (generation === this.recommendationsGeneration) this.previousLoadError.set(true);
    } finally {
      if (generation === this.recommendationsGeneration) this.loadingPreviousVideos.set(false);
    }
  }

  retryRecommendationsPage(): void {
    this.recommendationsLoadError.set(false);
    this.lastRecommendationsPageKey = null;
    if (!this.recommendationsInitialLoadComplete && this.nextTotalPages === 0) {
      const current = this.video();
      if (current) void this.loadChannelPageCounts(current, this.recommendationsGeneration);
    } else {
      void this.loadMoreRecommendations(this.recommendationsGeneration);
    }
  }

  private async loadMoreRecommendations(generation: number): Promise<void> {
    const current = this.video();
    if (
      !current?.channelId ||
      (this.recommendationsInitialLoadComplete && !this.recommendationsHasMore()) ||
      this.loadingMoreRecommendations()
    ) {
      return;
    }

    this.loadingMoreRecommendations.set(true);
    this.recommendationsLoadError.set(false);
    try {
      {
        const cursor = this.recommendationsCursor;
        if (!cursor) return;
        const page = await this.videoService.queryVideos({
          channelId: current.channelId,
          type: 'VIDEO',
          sort: 'latest',
          limit: 16,
          publishedBefore: cursor.publishedAt,
          beforeId: cursor.id,
        });
        if (generation !== this.recommendationsGeneration) return;
        const pageKey = page.map((item) => item.id).join('\u0000');
        if (page.length > 0 && pageKey === this.lastRecommendationsPageKey) {
          throw new Error('Recommendations pagination did not advance');
        }

        const existingIds = new Set(this.related().map((item) => item.id));
        const currentTime = Date.parse(cursor.publishedAt);
        const unique = page.filter((item) => {
          const itemTime = Date.parse(item.publishedAt);
          const older = itemTime < currentTime ||
            (itemTime === currentTime && item.id < cursor.id);
          if (!item.id || !older || existingIds.has(item.id)) return false;
          existingIds.add(item.id);
          return true;
        });
        if (page.length > 0 && unique.length === 0) {
          throw new Error('Recommendations pagination did not advance');
        }
        this.lastRecommendationsPageKey = pageKey;
        if (unique.length > 0) {
          this.related.set([...this.related(), ...unique]);
          this.recommendationsCursor = unique[unique.length - 1];
        }
        this.nextPage++;
        this.recommendationsHasMore.set(this.nextPage < this.nextTotalPages && page.length > 0);
        this.recommendationsInitialLoadComplete = true;
      }
    } catch {
      if (generation === this.recommendationsGeneration) {
        this.recommendationsLoadError.set(true);
      }
    } finally {
      if (generation === this.recommendationsGeneration) {
        this.loadingMoreRecommendations.set(false);
      }
    }
  }

  seekTo(seconds: number): void {
    if (this.ytPlayer) {
      this.ytPlayer.seekTo(seconds, true);
      this.ytPlayer.playVideo();
    } else if (this.nativeVideoRef?.nativeElement) {
      this.nativeVideoRef.nativeElement.currentTime = seconds;
      void this.nativeVideoRef.nativeElement.play();
    }
  }

  private seekRelative(delta: number): void {
    const current = this.getCurrentSeconds();
    this.seekTo(Math.max(0, current + delta));
  }

  private getCurrentSeconds(): number {
    if (this.ytPlayer) {
      return Math.floor(this.ytPlayer.getCurrentTime?.() ?? 0);
    }
    if (this.nativeVideoRef?.nativeElement) {
      return Math.floor(this.nativeVideoRef.nativeElement.currentTime || 0);
    }
    return 0;
  }

  private togglePlayPause(): void {
    if (this.ytPlayer) {
      const state = this.ytPlayer.getPlayerState?.();
      if (state === window.YT?.PlayerState?.PLAYING) {
        this.ytPlayer.pauseVideo();
      } else {
        this.ytPlayer.playVideo();
      }
    } else if (this.nativeVideoRef?.nativeElement) {
      const el = this.nativeVideoRef.nativeElement;
      if (el.paused) void el.play();
      else el.pause();
    }
  }

  private toggleMute(): void {
    if (this.ytPlayer) {
      if (this.ytPlayer.isMuted()) this.ytPlayer.unMute();
      else this.ytPlayer.mute();
    } else if (this.nativeVideoRef?.nativeElement) {
      this.nativeVideoRef.nativeElement.muted =
        !this.nativeVideoRef.nativeElement.muted;
    }
  }

  private toggleFullscreen(): void {
    const el = this.playerContainerRef?.nativeElement;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  }

  minimizeToMini(): void {
    const v = this.video();
    if (!v) return;
    this.playerService.openMiniPlayer(v, this.getCurrentSeconds());
    void this.router.navigate(['/feed']);
  }

  openShare(): void {
    const ctx = this.momentContext();
    const active = ctx ? getActiveMoment(ctx) : null;
    if (active) {
      this.currentSecondsSnapshot.set(Math.max(0, Math.floor(active.startSeconds)));
      this.shareAtCurrent.set(true);
    } else {
      this.currentSecondsSnapshot.set(this.getCurrentSeconds());
    }
    this.copied.set(false);
    this.shareOpen.set(true);
  }

  listenInAudio(): void {
    const v = this.video();
    const track = this.matchedAudioTrack();
    if (!v || !track) return;
    const pos = this.getCurrentSeconds();
    if (this.ytPlayer) {
      this.ytPlayer.pauseVideo();
    } else if (this.nativeVideoRef?.nativeElement) {
      this.nativeVideoRef.nativeElement.pause();
    }
    this.audioPlayer.handoffFromVideo(
      {
        id: v.id,
        title: v.title,
        thumbnailUrl: v.thumbnailUrl,
        channelTitle: v.channelTitle,
      },
      track,
      pos,
    );
    this.toast.show(
      pos > 0 ? `Switched to audio at ${formatMomentTime(pos)}` : 'Switched to audio',
      'info',
    );
  }

  private async checkAudioTrack(videoId: string, generation: number): Promise<void> {
    try {
      const track = await this.audioLibrary.findTrackByYoutubeId(videoId);
      if (generation === this.recommendationsGeneration && this.video()?.id === videoId) {
        this.matchedAudioTrack.set(track);
      }
    } catch {
      // Optional enhancement; ignore lookup failures.
    }
  }

  askAi(): void {
    const v = this.video();
    if (!v) return;
    this.askAiForVideo(v);
  }

  askAiForVideo(video: Video): void {
    this.aiSearch.launchVideoSummary({
      videoId: video.id,
      title: video.title,
    });
  }

  addToQueueWithFeedback(video: Video): void {
    const added = this.watchQueue.addToQueue(video);
    this.toast.show(added ? 'Added to watch queue' : 'Already in watch queue', 'info');
  }

  playQueuedVideo(video: Video): void {
    this.cancelCountdown();
    this.watchQueue.setCurrentVideo(video.id);
    void this.router.navigate(['/watch', video.id]);
  }

  copyShareUrl(): void {
    const url = this.shareUrl();
    if (!url || !navigator.clipboard) return;
    void navigator.clipboard.writeText(url);
    this.copied.set(true);
  }

  toggleSubscribe(): void {
    const id = this.video()?.channelId;
    if (id) {
      void this.channels.toggleSubscribe(id);
    }
  }

  private syncMomentContextForRoute(videoId: string): void {
    const navState =
      this.router.getCurrentNavigation()?.extras?.state ??
      (typeof history !== 'undefined' ? history.state : null);
    const candidate = (navState as { momentContext?: unknown } | null)?.momentContext;
    if (isValidMomentPlaybackContext(candidate)) {
      const active = getActiveMoment(candidate);
      if (active?.videoId === videoId) {
        this.momentContext.set(candidate);
        return;
      }
    }
    const current = this.momentContext();
    if (current && getActiveMoment(current)?.videoId === videoId) {
      return;
    }
    this.momentContext.set(null);
  }

  onMomentReplay(): void {
    const active = this.momentContext() ? getActiveMoment(this.momentContext()!) : null;
    if (!active) return;
    this.seekTo(active.startSeconds);
  }

  onMomentPrevious(): void {
    this.stepMoment(-1);
  }

  onMomentNext(): void {
    this.stepMoment(1);
  }

  onMomentDismiss(): void {
    this.momentContext.set(null);
  }

  onMomentSelect(index: number): void {
    const ctx = this.momentContext();
    if (!ctx || index < 0 || index >= ctx.moments.length) return;
    this.goToMoment(index);
  }

  async onMomentCopyLink(moment: SermonMoment): Promise<void> {
    const url = buildMomentShareUrl(moment);
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) {
      this.toast.show('Unable to copy link', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      this.toast.show(`Link copied at ${formatMomentTime(moment.startSeconds)}`, 'success');
    } catch {
      this.toast.show('Unable to copy link', 'error');
    }
  }

  onMomentShare(moment: SermonMoment): void {
    this.currentSecondsSnapshot.set(Math.max(0, Math.floor(moment.startSeconds)));
    this.shareAtCurrent.set(true);
    this.copied.set(false);
    this.shareOpen.set(true);
  }

  onMomentSaveNote(moment: SermonMoment): void {
    const existing = this.currentNote();
    const snippet = formatMomentNoteDraft(moment);
    if (existing?.text) {
      this.momentNoteDraft.set(
        existing.text.includes(snippet) ? existing.text : `${existing.text}\n${snippet}`,
      );
    } else {
      this.momentNoteDraft.set(snippet);
    }
    this.noteOpen.set(true);
  }

  private stepMoment(delta: -1 | 1): void {
    const ctx = this.momentContext();
    if (!ctx) return;
    this.goToMoment(ctx.index + delta);
  }

  private goToMoment(nextIndex: number): void {
    const ctx = this.momentContext();
    if (!ctx) return;
    if (nextIndex < 0 || nextIndex >= ctx.moments.length) return;
    const nextCtx = withMomentIndex(ctx, nextIndex);
    const target = getActiveMoment(nextCtx);
    if (!target) return;
    this.momentContext.set(nextCtx);
    if (target.videoId === this.video()?.id) {
      this.seekTo(target.startSeconds);
    } else {
      void this.router.navigate(['/watch', target.videoId], {
        queryParams: { t: target.startSeconds, q: nextCtx.query || null },
        state: { momentContext: nextCtx },
      });
    }
  }

  formatViews(n: number): string {
    return formatViewCount(n);
  }

  formatTime(iso: string): string {
    return formatTimeAgo(iso);
  }

  formatSeconds(total: number): string {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
}
