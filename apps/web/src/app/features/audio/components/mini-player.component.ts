import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ReaderAppearanceService } from '../../../core/services/reader-appearance.service';
import { ToastService } from '../../../shared/ui/toast.service';
import { BOOK_ABBREVS } from '../../bible/models/bible.model';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import {
  AudioDrawerTab,
  AudioScriptureRef,
  AudioSleepTimerMode,
  AudioTrack,
  formatDuration,
} from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';
import { AudioPlaylistPickerModalComponent } from './audio-playlist-picker-modal.component';

const SPEED_OPTIONS: readonly number[] = [0.75, 1, 1.25, 1.5, 1.75, 2];

const SLEEP_OPTIONS: ReadonlyArray<{ mode: AudioSleepTimerMode; label: string }> = [
  { mode: 'off', label: 'Off' },
  { mode: '15m', label: '15 min' },
  { mode: '30m', label: '30 min' },
  { mode: '45m', label: '45 min' },
  { mode: '60m', label: '60 min' },
  { mode: 'endOfTrack', label: 'End of track' },
];

const BOOK_NAME_TO_NUMBER: Readonly<Record<string, number>> = {
  genesis: 1, gen: 1, exodus: 2, exo: 2, leviticus: 3, lev: 3, numbers: 4, num: 4,
  deuteronomy: 5, deu: 5, joshua: 6, jos: 6, judges: 7, jdg: 7, ruth: 8, rut: 8,
  '1 samuel': 9, '1sa': 9, '2 samuel': 10, '2sa': 10, '1 kings': 11, '1ki': 11,
  '2 kings': 12, '2ki': 12, '1 chronicles': 13, '1ch': 13, '2 chronicles': 14, '2ch': 14,
  ezra: 15, ezr: 15, nehemiah: 16, neh: 16, esther: 17, est: 17, job: 18,
  psalms: 19, psalm: 19, psa: 19, proverbs: 20, pro: 20, ecclesiastes: 21, ecc: 21,
  'song of solomon': 22, sng: 22, isaiah: 23, isa: 23, jeremiah: 24, jer: 24,
  lamentations: 25, lam: 25, ezekiel: 26, ezk: 26, daniel: 27, dan: 27,
  hosea: 28, hos: 28, joel: 29, jol: 29, amos: 30, amo: 30, obadiah: 31, oba: 31,
  jonah: 32, jon: 32, micah: 33, mic: 33, nahum: 34, nam: 34, habakkuk: 35, hab: 35,
  zephaniah: 36, zep: 36, haggai: 37, hag: 37, zechariah: 38, zec: 38, malachi: 39, mal: 39,
  matthew: 40, mat: 40, mark: 41, mrk: 41, luke: 42, luk: 42, john: 43, jhn: 43,
  acts: 44, act: 44, romans: 45, rom: 45, '1 corinthians': 46, '1co': 46,
  '2 corinthians': 47, '2co': 47, galatians: 48, gal: 48, ephesians: 49, eph: 49,
  philippians: 50, php: 50, colossians: 51, col: 51, '1 thessalonians': 52, '1th': 52,
  '2 thessalonians': 53, '2th': 53, '1 timothy': 54, '1ti': 54, '2 timothy': 55, '2ti': 55,
  titus: 56, tit: 56, philemon: 57, phm: 57, hebrews: 58, heb: 58, james: 59, jas: 59,
  '1 peter': 60, '1pe': 60, '2 peter': 61, '2pe': 61, '1 john': 62, '1jn': 62,
  '2 john': 63, '2jn': 63, '3 john': 64, '3jn': 64, jude: 65, jud: 65, revelation: 66, rev: 66,
};

@Component({
  selector: 'app-mini-player',
  standalone: true,
  imports: [FormsModule, RouterLink, AudioPlaylistPickerModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (player.currentTrack(); as track) {
      <div class="mini-player" role="region" aria-label="Audio mini player">
        <div class="progress-track">
          <div class="progress-line" [style.width.%]="player.progressPercent()"></div>
        </div>

        <div class="mini-inner">
          <!-- Left: Desktop Transport Controls + Timestamps -->
          <div class="mini-left">
            <button
              type="button"
              class="icon-btn mini-ctrl desktop-only"
              aria-label="Previous track"
              title="Previous"
              (click)="player.previous()"
            >
              <span class="material-symbols-rounded">skip_previous</span>
            </button>
            <button
              type="button"
              class="icon-btn mini-play-btn"
              aria-label="Play or pause"
              title="Play / Pause (Space)"
              (click)="player.togglePlay()"
            >
              <span class="material-symbols-rounded filled">
                {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
              </span>
            </button>
            <button
              type="button"
              class="icon-btn mini-ctrl"
              aria-label="Next track"
              title="Next"
              (click)="player.next()"
            >
              <span class="material-symbols-rounded">skip_next</span>
            </button>
            <span class="mini-time desktop-only">
              {{ formatTime(player.position()) }} /
              {{ formatTime(player.duration() || track.durationSeconds) }}
            </span>
          </div>

          <!-- Center: Artwork + Title/Series + Like -->
          <div
            class="mini-center"
            role="button"
            tabindex="0"
            aria-label="Expand now playing"
            (click)="openFullPlayer('upnext')"
            (keydown.enter)="openFullPlayer('upnext')"
          >
            @if (track.thumbnailUrl || track.coverUrl) {
              <img
                class="mini-art"
                [src]="track.thumbnailUrl || track.coverUrl"
                [alt]="track.title"
              />
            } @else {
              <span class="mini-art fallback">
                <span class="material-symbols-rounded">headphones</span>
              </span>
            }

            <div class="mini-meta">
              <span class="mini-title">{{ track.title }}</span>
              <span class="mini-sub">
                @if (player.error()) {
                  <span class="mini-err">{{ player.error() }}</span>
                } @else {
                  {{ trackSubtitle(track) }}
                }
              </span>
            </div>

            <button
              type="button"
              class="icon-btn mini-like desktop-only"
              [class.liked]="videoLibrary.isLiked(track.id, 'audio')"
              [attr.aria-label]="videoLibrary.isLiked(track.id, 'audio') ? 'Unlike track' : 'Like track'"
              title="Like"
              (click)="$event.stopPropagation(); toggleLike(track)"
            >
              <span
                class="material-symbols-rounded"
                [class.filled]="videoLibrary.isLiked(track.id, 'audio')"
              >
                thumb_up
              </span>
            </button>
          </div>

          <!-- Right: Speed, Sleep, Volume, Up Next / Expand, Stop & Dismiss -->
          <div class="mini-right">
            <button
              type="button"
              class="pill-mini desktop-only"
              title="Playback speed"
              aria-label="Cycle playback speed"
              (click)="cycleSpeed()"
            >
              {{ player.playbackRate() }}×
            </button>

            <button
              type="button"
              class="icon-btn mini-ctrl desktop-only"
              [class.accent-active]="player.sleepTimerMode() !== 'off'"
              title="Sleep timer"
              aria-label="Sleep timer"
              (click)="cycleSleepTimer()"
            >
              <span class="material-symbols-rounded">bedtime</span>
            </button>

            <div class="volume-wrap desktop-only">
              <button
                type="button"
                class="icon-btn mini-ctrl"
                [attr.aria-label]="player.isMuted() ? 'Unmute' : 'Mute'"
                title="Mute (M)"
                (click)="player.toggleMute()"
              >
                <span class="material-symbols-rounded">
                  {{ player.isMuted() || player.volume() === 0 ? 'volume_off' : 'volume_up' }}
                </span>
              </button>
              <input
                type="range"
                class="volume-slider"
                aria-label="Volume"
                min="0"
                max="1"
                step="0.05"
                [ngModel]="player.isMuted() ? 0 : player.volume()"
                (ngModelChange)="player.setVolume($event)"
              />
            </div>

            <button
              type="button"
              class="icon-btn mini-ctrl"
              [class.accent-active]="player.expanded()"
              aria-label="Expand full player and up next"
              title="Up Next & Now Playing"
              (click)="toggleFullPlayer()"
            >
              <span class="material-symbols-rounded">
                {{ player.expanded() ? 'keyboard_arrow_down' : 'queue_music' }}
              </span>
            </button>

            <button
              type="button"
              class="icon-btn mini-ctrl"
              aria-label="Stop and dismiss player"
              title="Stop & dismiss"
              (click)="player.stopAndDismiss()"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Expanded Full Player Modal / Split-Screen Overlay -->
      @if (player.expanded()) {
        <div class="fp-backdrop" (click)="closeFullPlayer()">
          <div
            class="fp-shell"
            role="dialog"
            aria-modal="true"
            aria-label="Now playing"
            (click)="$event.stopPropagation()"
          >
            <!-- Top Bar -->
            <header class="fp-top">
              <button
                type="button"
                class="icon-btn"
                aria-label="Collapse now playing"
                (click)="closeFullPlayer()"
              >
                <span class="material-symbols-rounded">keyboard_arrow_down</span>
              </button>

              @if (track.youtubeId) {
                <div class="av-toggle" role="group" aria-label="Switch between Audio and Video">
                  <button type="button" class="av-pill active">Audio</button>
                  <button type="button" class="av-pill" (click)="switchToVideo(track)">
                    Video
                  </button>
                </div>
              } @else {
                <span class="fp-top-label">{{ track.seriesTitle || 'Now Playing' }}</span>
              }

              <div class="fp-top-actions">
                @if (track.seriesId) {
                  <a
                    class="icon-btn"
                    [routerLink]="['/audio/series', track.seriesId]"
                    title="Go to series"
                    aria-label="Go to series"
                    (click)="closeFullPlayer()"
                  >
                    <span class="material-symbols-rounded">album</span>
                  </a>
                }
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Stop and dismiss"
                  title="Stop & dismiss"
                  (click)="player.stopAndDismiss()"
                >
                  <span class="material-symbols-rounded">close</span>
                </button>
              </div>
            </header>

            <!-- Body: Split on Desktop, Stacked on Compact/Medium -->
            <div class="fp-body">
              <!-- Left / Primary Player Pane -->
              <div class="fp-main">
                <div class="fp-art-wrap">
                  @if (track.thumbnailUrl || track.coverUrl) {
                    <img
                      class="fp-art"
                      [src]="track.thumbnailUrl || track.coverUrl"
                      [alt]="track.title"
                    />
                  } @else {
                    <div class="fp-art fallback">
                      <span class="material-symbols-rounded">headphones</span>
                    </div>
                  }
                </div>

                <div class="fp-info">
                  <h2 class="font-display">{{ track.title }}</h2>
                  <p class="fp-sub">
                    {{ trackSubtitle(track) }}
                  </p>
                </div>

                <!-- Horizontal Action Pill Strip -->
                <div class="action-strip">
                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="videoLibrary.isLiked(track.id, 'audio')"
                    (click)="toggleLike(track)"
                  >
                    <span
                      class="material-symbols-rounded"
                      [class.filled]="videoLibrary.isLiked(track.id, 'audio')"
                    >
                      thumb_up
                    </span>
                    Like
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    (click)="openPlaylistPicker(track)"
                  >
                    <span class="material-symbols-rounded">playlist_add</span>
                    + Playlist
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="videoLibrary.isInWatchLater(track.id, 'audio')"
                    (click)="toggleWatchLater(track)"
                  >
                    <span class="material-symbols-rounded">watch_later</span>
                    Watch Later
                  </button>

                  @if (track.scriptureRefs && track.scriptureRefs.length > 0) {
                    <button
                      type="button"
                      class="pill-chip"
                      [class.active]="activeTab() === 'scripture'"
                      (click)="selectTab('scripture')"
                    >
                      <span class="material-symbols-rounded">menu_book</span>
                      Scripture
                    </button>
                  }

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="showSpeedMenu()"
                    (click)="toggleSpeedMenu()"
                  >
                    <span class="material-symbols-rounded">speed</span>
                    {{ player.playbackRate() }}×
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    [class.active]="player.sleepTimerMode() !== 'off' || showSleepMenu()"
                    (click)="toggleSleepMenu()"
                  >
                    <span class="material-symbols-rounded">bedtime</span>
                    {{ sleepLabel() }}
                  </button>

                  <button
                    type="button"
                    class="pill-chip"
                    (click)="shareTrack(track)"
                  >
                    <span class="material-symbols-rounded">share</span>
                    Share
                  </button>
                </div>

                @if (showSpeedMenu()) {
                  <div class="inline-picker">
                    @for (r of speedOptions; track r) {
                      <button
                        type="button"
                        class="pill-chip"
                        [class.active]="player.playbackRate() === r"
                        (click)="player.setRate(r); showSpeedMenu.set(false)"
                      >
                        {{ r }}×
                      </button>
                    }
                  </div>
                }

                @if (showSleepMenu()) {
                  <div class="inline-picker">
                    @for (opt of sleepOptions; track opt.mode) {
                      <button
                        type="button"
                        class="pill-chip"
                        [class.active]="player.sleepTimerMode() === opt.mode"
                        (click)="player.setSleepTimer(opt.mode); showSleepMenu.set(false)"
                      >
                        {{ opt.label }}
                      </button>
                    }
                  </div>
                }

                <!-- Scrubber -->
                <div class="fp-seek">
                  <input
                    type="range"
                    aria-label="Seek position"
                    min="0"
                    [max]="player.duration() || track.durationSeconds || 100"
                    [ngModel]="player.position()"
                    (ngModelChange)="player.seekTo($event)"
                  />
                  <div class="time-row">
                    <span>{{ formatTime(player.position()) }}</span>
                    <span>
                      -{{ formatTime(Math.max(0, (player.duration() || track.durationSeconds) - player.position())) }}
                    </span>
                  </div>
                </div>

                <!-- 5 Transport Controls -->
                <div class="fp-controls">
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Previous track"
                    (click)="player.previous()"
                  >
                    <span class="material-symbols-rounded">skip_previous</span>
                  </button>

                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Rewind 10 seconds"
                    (click)="player.seekRelative(-10)"
                  >
                    <span class="material-symbols-rounded">replay_10</span>
                  </button>

                  <button
                    type="button"
                    class="fp-play-btn"
                    aria-label="Play or pause"
                    (click)="player.togglePlay()"
                  >
                    <span class="material-symbols-rounded filled">
                      {{ player.isPlaying() ? 'pause' : 'play_arrow' }}
                    </span>
                  </button>

                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Forward 30 seconds"
                    (click)="player.seekRelative(30)"
                  >
                    <span class="material-symbols-rounded">forward_30</span>
                  </button>

                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Next track"
                    (click)="player.next()"
                  >
                    <span class="material-symbols-rounded">skip_next</span>
                  </button>
                </div>
              </div>

              <!-- Right / Bottom 3-Tab Drawer: UP NEXT | SCRIPTURE | RELATED -->
              <section class="fp-drawer" aria-label="Player drawer">
                <div class="drawer-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    class="drawer-tab"
                    [class.active]="activeTab() === 'upnext'"
                    [attr.aria-selected]="activeTab() === 'upnext'"
                    (click)="selectTab('upnext')"
                  >
                    UP NEXT
                  </button>
                  <button
                    type="button"
                    role="tab"
                    class="drawer-tab"
                    [class.active]="activeTab() === 'scripture'"
                    [attr.aria-selected]="activeTab() === 'scripture'"
                    (click)="selectTab('scripture')"
                  >
                    SCRIPTURE
                  </button>
                  <button
                    type="button"
                    role="tab"
                    class="drawer-tab"
                    [class.active]="activeTab() === 'related'"
                    [attr.aria-selected]="activeTab() === 'related'"
                    (click)="selectTab('related')"
                  >
                    RELATED
                  </button>
                </div>

                <div class="drawer-content">
                  @if (activeTab() === 'upnext') {
                    <div class="upnext-toolbar">
                      <span class="queue-count">
                        {{ player.queue().length }} tracks in queue
                      </span>
                      <div class="upnext-toggles">
                        <button
                          type="button"
                          class="pill-chip"
                          [class.active]="player.shuffleEnabled()"
                          aria-label="Toggle shuffle"
                          (click)="player.toggleShuffle()"
                        >
                          <span class="material-symbols-rounded">shuffle</span>
                          Shuffle
                        </button>
                        <button
                          type="button"
                          class="pill-chip"
                          [class.active]="player.repeatMode() !== 'off'"
                          aria-label="Cycle repeat mode"
                          (click)="player.cycleRepeatMode()"
                        >
                          <span class="material-symbols-rounded">
                            {{ player.repeatMode() === 'one' ? 'repeat_one' : 'repeat' }}
                          </span>
                          {{ repeatLabel() }}
                        </button>
                      </div>
                    </div>

                    <div class="drawer-list">
                      @for (entry of player.queue(); track entry.queueEntryId; let idx = $index) {
                        <div
                          class="queue-row"
                          [class.active]="idx === player.queueIndex()"
                        >
                          <button
                            type="button"
                            class="queue-main"
                            (click)="playQueueEntry(entry)"
                          >
                            <span class="queue-idx">{{ idx + 1 }}</span>
                            <div class="queue-meta">
                              <span class="queue-title">{{ entry.title }}</span>
                              <span class="queue-sub">{{ trackSubtitle(entry) }}</span>
                            </div>
                            <span class="queue-dur">{{ formatTime(entry.durationSeconds) }}</span>
                          </button>
                          <div class="queue-actions">
                            <button
                              type="button"
                              class="icon-btn sm"
                              aria-label="Move up"
                              [disabled]="idx === 0"
                              (click)="player.reorderQueue(idx, idx - 1)"
                            >
                              <span class="material-symbols-rounded">arrow_upward</span>
                            </button>
                            <button
                              type="button"
                              class="icon-btn sm"
                              aria-label="Move down"
                              [disabled]="idx === player.queue().length - 1"
                              (click)="player.reorderQueue(idx, idx + 1)"
                            >
                              <span class="material-symbols-rounded">arrow_downward</span>
                            </button>
                            <button
                              type="button"
                              class="icon-btn sm"
                              aria-label="Remove from queue"
                              (click)="player.removeFromQueue(idx)"
                            >
                              <span class="material-symbols-rounded">close</span>
                            </button>
                          </div>
                        </div>
                      } @empty {
                        <p class="drawer-empty">Queue is empty.</p>
                      }
                    </div>
                  } @else if (activeTab() === 'scripture') {
                    @if (track.scriptureRefs && track.scriptureRefs.length > 0) {
                      <div class="drawer-list">
                        @for (ref of track.scriptureRefs; track scriptureLabel(ref)) {
                          <div class="scripture-card">
                            <div class="scripture-info">
                              <strong>{{ scriptureLabel(ref) }}</strong>
                              <span class="queue-sub">Referenced in this message</span>
                            </div>
                            <button
                              type="button"
                              class="pill-chip active"
                              (click)="openInBible(ref)"
                            >
                              <span class="material-symbols-rounded">menu_book</span>
                              Read in Bible
                            </button>
                          </div>
                        }
                      </div>
                    } @else {
                      <p class="drawer-empty">
                        No structured scripture references tagged on this track.
                      </p>
                    }
                  } @else {
                    <div class="drawer-list">
                      @for (rel of relatedTracks(); track rel.id) {
                        <div class="queue-row">
                          <button
                            type="button"
                            class="queue-main"
                            (click)="player.playTrack(rel, relatedTracks())"
                          >
                            <span class="material-symbols-rounded filled rel-play">play_arrow</span>
                            <div class="queue-meta">
                              <span class="queue-title">{{ rel.title }}</span>
                              <span class="queue-sub">{{ trackSubtitle(rel) }}</span>
                            </div>
                            <span class="queue-dur">{{ formatTime(rel.durationSeconds) }}</span>
                          </button>
                          <button
                            type="button"
                            class="icon-btn sm"
                            aria-label="Add related track to queue"
                            title="Add to queue"
                            (click)="addToQueue(rel)"
                          >
                            <span class="material-symbols-rounded">queue_music</span>
                          </button>
                        </div>
                      } @empty {
                        <p class="drawer-empty">No related tracks found yet.</p>
                      }
                    </div>
                  }
                </div>
              </section>
            </div>
          </div>
        </div>
      }

      <app-audio-playlist-picker-modal
        [open]="playlistPickerTrack() !== null"
        [track]="playlistPickerTrack()"
        (closed)="playlistPickerTrack.set(null)"
      />
    }
  `,
  styles: [
    `
      .mini-player {
        position: fixed;
        left: var(--sidebar-width, 0px);
        right: 0;
        bottom: calc(var(--shell-bottom-offset, 0px) + env(safe-area-inset-bottom, 0px));
        height: 68px;
        background-color: var(--surface-elevated);
        border-top: 1px solid var(--surface-border);
        z-index: 48;
        display: flex;
        flex-direction: column;
        box-shadow: 0 -4px 18px color-mix(in srgb, var(--scrim) 16%, transparent);
      }

      .progress-track {
        width: 100%;
        height: 3px;
        background-color: var(--surface-border);
      }

      .progress-line {
        height: 100%;
        background-color: var(--accent);
        transition: width 150ms linear;
      }

      .mini-inner {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 0 12px;
        min-width: 0;
      }

      .mini-left,
      .mini-right {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .mini-center {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        cursor: pointer;
        padding: 4px 6px;
        border-radius: var(--radius-sm);
      }

      .mini-center:hover {
        background-color: var(--surface-variant);
      }

      .mini-play-btn {
        width: 40px;
        height: 40px;
        background-color: var(--accent);
        color: var(--on-accent);
      }

      .mini-play-btn:hover {
        background-color: var(--accent);
        opacity: 0.92;
      }

      .mini-ctrl {
        width: 36px;
        height: 36px;
      }

      .mini-time {
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
        margin-left: 6px;
      }

      .mini-art {
        width: 42px;
        height: 42px;
        border-radius: var(--radius-sm);
        object-fit: cover;
        flex-shrink: 0;
      }

      .mini-art.fallback {
        display: grid;
        place-items: center;
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .mini-meta {
        min-width: 0;
        max-width: 340px;
        display: flex;
        flex-direction: column;
      }

      .mini-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mini-err {
        color: var(--error);
      }

      .mini-like.liked,
      .accent-active {
        color: var(--accent);
      }

      .pill-mini {
        height: 28px;
        padding: 0 9px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 12px;
        font-weight: 600;
      }

      .volume-wrap {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .volume-slider {
        width: 72px;
        accent-color: var(--accent);
      }

      @media (max-width: 839px) {
        .desktop-only {
          display: none !important;
        }

        .mini-center {
          justify-content: flex-start;
        }
      }

      /* Expanded Full Player Modal / Split Overlay */
      .fp-backdrop {
        position: fixed;
        inset: 0;
        z-index: 120;
        background-color: color-mix(in srgb, var(--scrim) 68%, transparent);
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }

      .fp-shell {
        width: 100%;
        max-width: 640px;
        height: 92dvh;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--accent) 12%, var(--surface)) 0%,
          var(--bg) 34%
        );
        color: var(--on-surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg) var(--radius-lg) 0 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }

      @media (min-width: 600px) {
        .fp-backdrop {
          align-items: center;
          padding: 20px;
        }

        .fp-shell {
          border-radius: var(--radius-lg);
          max-height: 90dvh;
        }
      }

      @media (min-width: 960px) {
        .fp-shell {
          max-width: 1060px;
          height: 82dvh;
        }
      }

      .fp-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        border-bottom: 1px solid var(--surface-border);
        flex-shrink: 0;
      }

      .fp-top-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .fp-top-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .av-toggle {
        display: inline-flex;
        padding: 3px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .av-pill {
        padding: 5px 16px;
        border-radius: var(--radius-pill);
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .av-pill.active {
        background-color: var(--accent);
        color: var(--on-accent);
      }

      .fp-body {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
      }

      @media (min-width: 960px) {
        .fp-body {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          overflow: hidden;
        }
      }

      .fp-main {
        padding: 20px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
      }

      @media (min-width: 960px) {
        .fp-main {
          overflow-y: auto;
          justify-content: center;
          border-right: 1px solid var(--surface-border);
        }
      }

      .fp-art-wrap {
        width: min(240px, 60vw);
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-lg);
        overflow: hidden;
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
      }

      .fp-art {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .fp-art.fallback {
        display: grid;
        place-items: center;
        color: var(--accent);
      }

      .fp-art.fallback .material-symbols-rounded {
        font-size: 56px;
      }

      .fp-info {
        width: 100%;
        text-align: center;
      }

      .fp-info h2 {
        margin: 0 0 4px;
        font-size: 19px;
        font-weight: 700;
      }

      .fp-sub {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .action-strip {
        width: 100%;
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding-bottom: 4px;
        scrollbar-width: thin;
      }

      .action-strip .pill-chip {
        min-height: 36px;
        flex-shrink: 0;
      }

      .action-strip .material-symbols-rounded {
        font-size: 18px;
      }

      .inline-picker {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
        padding: 10px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .fp-seek {
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .fp-seek input {
        width: 100%;
        accent-color: var(--accent);
      }

      .time-row {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .fp-controls {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
      }

      .fp-play-btn {
        width: 58px;
        height: 58px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        display: grid;
        place-items: center;
      }

      .fp-play-btn .material-symbols-rounded {
        font-size: 32px;
      }

      /* 3-Tab Drawer */
      .fp-drawer {
        display: flex;
        flex-direction: column;
        min-height: 260px;
        border-top: 1px solid var(--surface-border);
        background-color: var(--surface);
      }

      @media (min-width: 960px) {
        .fp-drawer {
          border-top: none;
          min-height: 0;
          overflow: hidden;
        }
      }

      .drawer-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        border-bottom: 1px solid var(--surface-border);
        flex-shrink: 0;
      }

      .drawer-tab {
        padding: 12px 8px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.05em;
        color: var(--on-surface-muted);
        border-bottom: 2px solid transparent;
      }

      .drawer-tab.active {
        color: var(--accent);
        border-bottom-color: var(--accent);
      }

      .drawer-content {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .upnext-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }

      .queue-count {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .upnext-toggles {
        display: flex;
        gap: 6px;
      }

      .drawer-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .queue-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border-radius: var(--radius-sm);
        background-color: var(--bg);
        border: 1px solid var(--surface-border);
      }

      .queue-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .queue-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: left;
      }

      .queue-idx {
        width: 22px;
        font-size: 12px;
        color: var(--on-surface-muted);
        text-align: center;
        flex-shrink: 0;
      }

      .queue-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .queue-title {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .queue-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .queue-dur {
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .queue-actions {
        display: flex;
        align-items: center;
        gap: 2px;
      }

      .icon-btn.sm {
        width: 30px;
        height: 30px;
      }

      .icon-btn.sm .material-symbols-rounded {
        font-size: 18px;
      }

      .rel-play {
        color: var(--accent);
        font-size: 20px;
      }

      .scripture-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px;
        border-radius: var(--radius-md);
        background-color: var(--bg);
        border: 1px solid var(--surface-border);
      }

      .scripture-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .drawer-empty {
        text-align: center;
        padding: 24px 12px;
        font-size: 13px;
        color: var(--on-surface-muted);
        margin: 0;
      }
    `,
  ],
})
export class MiniPlayerComponent {
  readonly player = inject(AudioPlayerService);
  readonly videoLibrary = inject(VideoLibraryService);
  private readonly audioLibrary = inject(AudioLibraryService);
  private readonly appearance = inject(ReaderAppearanceService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly Math = Math;
  readonly formatTime = formatDuration;
  readonly speedOptions = SPEED_OPTIONS;
  readonly sleepOptions = SLEEP_OPTIONS;

  readonly showSpeedMenu = signal<boolean>(false);
  readonly showSleepMenu = signal<boolean>(false);
  readonly playlistPickerTrack = signal<AudioTrack | null>(null);

  readonly activeTab = computed<'upnext' | 'scripture' | 'related'>(() => {
    const tab = this.player.activeDrawerTab();
    if (tab === 'scripture' || tab === 'related') return tab;
    return 'upnext';
  });

  readonly relatedTracks = computed<AudioTrack[]>(() => {
    const cur = this.player.currentTrack();
    if (!cur) return [];
    const allTracks = this.audioLibrary.seriesList().flatMap((s) => s.tracks);
    const sameSeries = allTracks.filter(
      (t) => t.id !== cur.id && cur.seriesId && t.seriesId === cur.seriesId,
    );
    const sameChannel = allTracks.filter(
      (t) =>
        t.id !== cur.id &&
        t.seriesId !== cur.seriesId &&
        cur.channelId &&
        t.channelId === cur.channelId,
    );
    return [...sameSeries, ...sameChannel].slice(0, 16);
  });

  trackSubtitle(track: AudioTrack): string {
    const parts = [track.channelName, track.seriesTitle].filter(Boolean);
    return parts.join(' · ') || 'Audio';
  }

  openFullPlayer(tab: Exclude<AudioDrawerTab, null>): void {
    this.player.activeDrawerTab.set(tab);
    this.player.expanded.set(true);
  }

  toggleFullPlayer(): void {
    if (this.player.expanded()) {
      this.closeFullPlayer();
    } else {
      this.openFullPlayer('upnext');
    }
  }

  closeFullPlayer(): void {
    this.player.expanded.set(false);
    this.showSpeedMenu.set(false);
    this.showSleepMenu.set(false);
  }

  selectTab(tab: 'upnext' | 'scripture' | 'related'): void {
    this.player.activeDrawerTab.set(tab);
  }

  toggleSpeedMenu(): void {
    this.showSleepMenu.set(false);
    this.showSpeedMenu.update((v) => !v);
  }

  toggleSleepMenu(): void {
    this.showSpeedMenu.set(false);
    this.showSleepMenu.update((v) => !v);
  }

  cycleSpeed(): void {
    const cur = this.player.playbackRate();
    const idx = SPEED_OPTIONS.indexOf(cur);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    this.player.setRate(next);
  }

  cycleSleepTimer(): void {
    const cur = this.player.sleepTimerMode();
    const idx = SLEEP_OPTIONS.findIndex((o) => o.mode === cur);
    const next = SLEEP_OPTIONS[(idx + 1) % SLEEP_OPTIONS.length];
    this.player.setSleepTimer(next.mode);
    this.toast.show(
      next.mode === 'off' ? 'Sleep timer off' : `Sleep timer: ${next.label}`,
      'info',
    );
  }

  sleepLabel(): string {
    const mode = this.player.sleepTimerMode();
    if (mode === 'off') return 'Sleep';
    if (mode === 'endOfTrack') return 'End of track';
    const rem = this.player.sleepTimerRemainingSec();
    return rem > 0 ? formatDuration(rem) : mode;
  }

  repeatLabel(): string {
    switch (this.player.repeatMode()) {
      case 'all':
        return 'Repeat All';
      case 'one':
        return 'Repeat One';
      default:
        return 'Repeat Off';
    }
  }

  toggleLike(track: AudioTrack): void {
    const liked = this.videoLibrary.toggleLike(track.id, 'audio');
    this.toast.show(liked ? 'Added to Liked' : 'Removed from Liked', 'info');
  }

  toggleWatchLater(track: AudioTrack): void {
    const added = this.videoLibrary.toggleWatchLater(
      track as unknown as Record<string, unknown>,
      'audio',
    );
    this.toast.show(added ? 'Saved to Watch Later' : 'Removed from Watch Later', 'info');
  }

  openPlaylistPicker(track: AudioTrack): void {
    this.playlistPickerTrack.set(track);
  }

  playQueueEntry(track: AudioTrack): void {
    this.player.playTrack(track);
  }

  addToQueue(track: AudioTrack): void {
    this.player.addToQueue(track);
    this.toast.show(`Added "${track.title}" to queue`, 'info');
  }

  switchToVideo(track: AudioTrack): void {
    if (!track.youtubeId) return;
    const pos = Math.floor(this.player.position());
    this.player.pause();
    this.closeFullPlayer();
    void this.router.navigate(['/watch', track.youtubeId], {
      queryParams: pos > 0 ? { t: pos } : undefined,
    });
  }

  scriptureLabel(ref: AudioScriptureRef): string {
    if (ref.label) return ref.label;
    let text = ref.book;
    if (ref.chapter) {
      text += ` ${ref.chapter}`;
      if (ref.verseStart) {
        text += `:${ref.verseStart}`;
        if (ref.verseEnd && ref.verseEnd !== ref.verseStart) {
          text += `–${ref.verseEnd}`;
        }
      }
    }
    return text;
  }

  openInBible(ref: AudioScriptureRef): void {
    const version = (this.appearance.primaryBibleVersion() || 'kjv').toLowerCase();
    const key = ref.book.trim().toLowerCase();
    const bookNum =
      BOOK_NAME_TO_NUMBER[key] ??
      Math.max(1, BOOK_ABBREVS.findIndex((a) => a.toLowerCase() === key));
    const chapter = ref.chapter ?? 1;
    this.closeFullPlayer();
    if (ref.verseStart) {
      void this.router.navigate(['/bible', version, bookNum, chapter, ref.verseStart]);
    } else {
      void this.router.navigate(['/bible', version, bookNum, chapter]);
    }
  }

  shareTrack(track: AudioTrack): void {
    const url = `${window.location.origin}/audio/tracks/${encodeURIComponent(track.id)}`;
    if (navigator.share) {
      void navigator.share({ title: track.title, url });
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      this.toast.show('Track link copied', 'success');
    }
  }
}
