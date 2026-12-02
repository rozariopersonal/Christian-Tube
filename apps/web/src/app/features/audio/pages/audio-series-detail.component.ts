import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { languageMetaFromCode } from '../../../shared/ui/language-meta';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { AudioPlaylistPickerModalComponent } from '../components/audio-playlist-picker-modal.component';
import { AudioSeries, AudioTrack, formatDuration } from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-audio-series-detail',
  standalone: true,
  imports: [FormsModule, RouterLink, AudioPlaylistPickerModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="series-page">
      <div class="hero-gradient"></div>
      <div class="series-container">
        @if (loading()) {
          <p class="status-msg">Loading series...</p>
        } @else if (!series()) {
          <p class="status-msg">Audio series not found.</p>
        } @else {
          @if (series(); as s) {
            <header class="album-hero">
              <div class="hero-art-wrap">
                @if (s.coverUrl) {
                  <img class="hero-cover" [src]="s.coverUrl" [alt]="s.title" />
                } @else {
                  <div class="hero-cover fallback">
                    <span class="material-symbols-rounded">headphones</span>
                  </div>
                }
              </div>

              <h1 class="font-display hero-title">{{ s.title }}</h1>

              <div class="hero-meta-line">
                @if (s.channelId && s.channelName) {
                  <a class="channel-link" [routerLink]="['/audio/channel', s.channelId]">
                    {{ s.channelName }}
                  </a>
                  <span aria-hidden="true">·</span>
                } @else if (s.channelName) {
                  <span>{{ s.channelName }}</span>
                  <span aria-hidden="true">·</span>
                }
                <span>{{ langLabel(s.language) }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ s.tracks.length }} tracks</span>
                @if (totalDurationSeconds() > 0) {
                  <span aria-hidden="true">·</span>
                  <span>{{ formatTime(totalDurationSeconds()) }}</span>
                }
              </div>

              @if (s.description) {
                <div class="desc-wrap">
                  <p class="desc" [class.clamped]="!descExpanded()">{{ s.description }}</p>
                  @if (s.description.length > 140) {
                    <button
                      type="button"
                      class="desc-toggle"
                      (click)="descExpanded.update((v) => !v)"
                    >
                      {{ descExpanded() ? 'Show less' : 'More' }}
                    </button>
                  }
                </div>
              }

              <!-- Circular Action Row -->
              <div class="circular-actions">
                <button
                  type="button"
                  class="circle-btn"
                  aria-label="Add first track to playlist"
                  title="Add to playlist"
                  [disabled]="s.tracks.length === 0"
                  (click)="openPlaylistForFirst(s)"
                >
                  <span class="material-symbols-rounded">playlist_add</span>
                </button>

                <button
                  type="button"
                  class="circle-btn primary-play"
                  [attr.aria-label]="isSeriesActive() && player.isPlaying() ? 'Pause' : 'Play series'"
                  title="Play / Resume"
                  [disabled]="s.tracks.length === 0"
                  (click)="playOrToggleSeries(s)"
                >
                  <span class="material-symbols-rounded filled">
                    {{ isSeriesActive() && player.isPlaying() ? 'pause' : 'play_arrow' }}
                  </span>
                </button>

                <button
                  type="button"
                  class="circle-btn"
                  [class.saved]="videoLibrary.isSavedAudioSeries(s.id)"
                  [attr.aria-label]="videoLibrary.isSavedAudioSeries(s.id) ? 'Remove saved series' : 'Save series'"
                  title="Save series"
                  (click)="toggleSaveSeries(s)"
                >
                  <span
                    class="material-symbols-rounded"
                    [class.filled]="videoLibrary.isSavedAudioSeries(s.id)"
                  >
                    {{ videoLibrary.isSavedAudioSeries(s.id) ? 'bookmark' : 'bookmark_border' }}
                  </span>
                </button>

                <button
                  type="button"
                  class="circle-btn"
                  aria-label="Share series"
                  title="Share"
                  (click)="shareSeries(s)"
                >
                  <span class="material-symbols-rounded">share</span>
                </button>
              </div>
            </header>

            <!-- Inline Track Filter ONLY when > 12 tracks -->
            @if (s.tracks.length > 12) {
              <div class="inline-filter">
                <span class="material-symbols-rounded">search</span>
                <input
                  type="search"
                  class="inline-filter-input"
                  placeholder="Filter tracks in this series..."
                  aria-label="Filter tracks in this series"
                  [ngModel]="trackFilter()"
                  (ngModelChange)="trackFilter.set($event)"
                />
                @if (trackFilter()) {
                  <button
                    type="button"
                    class="icon-btn sm"
                    aria-label="Clear track filter"
                    (click)="trackFilter.set('')"
                  >
                    <span class="material-symbols-rounded">close</span>
                  </button>
                }
              </div>
            }

            <!-- Track Rows -->
            <div class="tracks-list">
              @for (track of filteredTracks(); track track.id; let i = $index) {
                <div
                  class="track-row"
                  [class.active]="player.currentTrack()?.id === track.id"
                >
                  <button
                    type="button"
                    class="track-main"
                    (click)="playTrack(track)"
                  >
                    <span class="track-leading">
                      @if (player.currentTrack()?.id === track.id && player.isPlaying()) {
                        <span class="eq-bars" aria-label="Now playing">
                          <span class="eq-bar"></span>
                          <span class="eq-bar"></span>
                          <span class="eq-bar"></span>
                        </span>
                      } @else {
                        <span class="track-num">{{ track.trackNumber || i + 1 }}</span>
                      }
                    </span>

                    <div class="track-info">
                      <span class="track-title">{{ track.title }}</span>
                      <div class="track-sub-row">
                        @if (track.channelName) {
                          <span class="track-sub">{{ track.channelName }}</span>
                        }
                        @if (track.scriptureRefs && track.scriptureRefs.length > 0) {
                          <span class="scripture-pill">
                            {{ track.scriptureRefs[0].label || track.scriptureRefs[0].book }}
                          </span>
                        }
                      </div>
                    </div>

                    @if (player.isTrackPlayed(track.id)) {
                      <span
                        class="material-symbols-rounded played-check"
                        title="Played"
                        aria-label="Played"
                      >
                        check_circle
                      </span>
                    }

                    <span class="track-dur">{{ formatTime(track.durationSeconds) }}</span>
                  </button>

                  <div class="overflow-wrap">
                    <button
                      type="button"
                      class="icon-btn sm"
                      aria-label="Track options"
                      (click)="toggleMenu(track.id, $event)"
                    >
                      <span class="material-symbols-rounded">more_vert</span>
                    </button>

                    @if (openMenuTrackId() === track.id) {
                      <div class="overflow-menu" (click)="$event.stopPropagation()">
                        <button type="button" class="menu-item" (click)="playNext(track)">
                          <span class="material-symbols-rounded">playlist_play</span>
                          Play Next
                        </button>
                        <button type="button" class="menu-item" (click)="addToQueue(track)">
                          <span class="material-symbols-rounded">queue_music</span>
                          Add to Queue
                        </button>
                        <button type="button" class="menu-item" (click)="toggleLike(track)">
                          <span class="material-symbols-rounded">thumb_up</span>
                          {{ videoLibrary.isLiked(track.id, 'audio') ? 'Remove Like' : 'Like' }}
                        </button>
                        <button type="button" class="menu-item" (click)="toggleWatchLater(track)">
                          <span class="material-symbols-rounded">watch_later</span>
                          {{ videoLibrary.isInWatchLater(track.id, 'audio') ? 'Remove Watch Later' : 'Watch Later' }}
                        </button>
                        <button type="button" class="menu-item" (click)="openPlaylistPicker(track)">
                          <span class="material-symbols-rounded">playlist_add</span>
                          Add to Playlist
                        </button>
                        <button type="button" class="menu-item" (click)="markPlayed(track)">
                          <span class="material-symbols-rounded">check_circle</span>
                          Mark as Played
                        </button>
                        @if (track.youtubeId) {
                          <button type="button" class="menu-item" (click)="watchVideo(track)">
                            <span class="material-symbols-rounded">smart_display</span>
                            Watch Video
                          </button>
                        }
                      </div>
                    }
                  </div>
                </div>
              } @empty {
                <p class="status-msg">No matching tracks found.</p>
              }
            </div>
          }
        }
      </div>

      <app-audio-playlist-picker-modal
        [open]="playlistPickerTrack() !== null"
        [track]="playlistPickerTrack()"
        (closed)="playlistPickerTrack.set(null)"
      />
    </div>
  `,
  styles: [
    `
      .series-page {
        position: relative;
        min-height: 100%;
        padding-bottom: 100px;
      }

      .hero-gradient {
        position: absolute;
        inset: 0 0 auto 0;
        height: 280px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--accent) 16%, transparent) 0%,
          var(--bg) 100%
        );
        pointer-events: none;
      }

      .series-container {
        position: relative;
        max-width: 1080px;
        margin: 0 auto;
        padding: 24px 16px 0;
      }

      @media (min-width: 600px) {
        .series-container {
          padding-inline: 24px;
        }
      }

      .album-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 12px;
        margin-bottom: 24px;
      }

      .hero-art-wrap {
        width: 188px;
        height: 188px;
        border-radius: var(--radius-lg);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        box-shadow: 0 12px 32px color-mix(in srgb, var(--scrim) 22%, transparent);
      }

      .hero-cover {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .hero-cover.fallback {
        display: grid;
        place-items: center;
        color: var(--accent);
      }

      .hero-cover.fallback .material-symbols-rounded {
        font-size: 56px;
      }

      .hero-title {
        margin: 4px 0 0;
        font-size: 24px;
        font-weight: 700;
        max-width: 680px;
      }

      .hero-meta-line {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .channel-link {
        color: var(--accent);
        font-weight: 600;
      }

      .channel-link:hover {
        text-decoration: underline;
      }

      .desc-wrap {
        max-width: 640px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }

      .desc {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        line-height: 1.5;
      }

      .desc.clamped {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .desc-toggle {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent);
      }

      .circular-actions {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        margin-top: 6px;
      }

      .circle-btn {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        transition: transform 140ms ease, background-color 140ms ease;
      }

      .circle-btn:hover:not(:disabled) {
        background-color: var(--surface-variant);
        transform: translateY(-1px);
      }

      .circle-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .circle-btn.saved {
        color: var(--accent);
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .circle-btn.primary-play {
        width: 58px;
        height: 58px;
        background-color: var(--accent);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      .circle-btn.primary-play .material-symbols-rounded {
        font-size: 32px;
      }

      .inline-filter {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 12px;
        height: 42px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        margin-bottom: 14px;
      }

      .inline-filter-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        font-size: 14px;
      }

      .tracks-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .track-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .track-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .track-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        text-align: left;
      }

      .track-leading {
        width: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .track-num {
        font-size: 13px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
      }

      .eq-bars {
        display: inline-flex;
        align-items: flex-end;
        gap: 2px;
        height: 16px;
      }

      .eq-bar {
        width: 3px;
        border-radius: 2px;
        background-color: var(--accent);
        animation: eqBounce 0.9s ease-in-out infinite;
      }

      .eq-bar:nth-child(1) {
        height: 8px;
        animation-delay: 0s;
      }

      .eq-bar:nth-child(2) {
        height: 16px;
        animation-delay: 0.2s;
      }

      .eq-bar:nth-child(3) {
        height: 11px;
        animation-delay: 0.4s;
      }

      @keyframes eqBounce {
        0%, 100% {
          transform: scaleY(0.45);
        }
        50% {
          transform: scaleY(1);
        }
      }

      .track-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .track-title {
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .track-sub-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .track-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .scripture-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent);
        font-size: 11px;
        font-weight: 600;
      }

      .played-check {
        font-size: 18px;
        color: var(--accent);
        flex-shrink: 0;
      }

      .track-dur {
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      .overflow-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .icon-btn.sm {
        width: 34px;
        height: 34px;
      }

      .overflow-menu {
        position: absolute;
        right: 0;
        top: calc(100% + 4px);
        min-width: 196px;
        padding: 6px;
        border-radius: var(--radius-md);
        background-color: var(--surface-elevated);
        border: 1px solid var(--surface-border);
        box-shadow: 0 10px 28px color-mix(in srgb, var(--scrim) 28%, transparent);
        z-index: 30;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .menu-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        font-size: 13px;
        color: var(--on-surface);
        text-align: left;
      }

      .menu-item:hover {
        background-color: var(--surface-variant);
      }

      .menu-item .material-symbols-rounded {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .status-msg {
        text-align: center;
        padding: 40px 0;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class AudioSeriesDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(AudioLibraryService);
  private readonly toast = inject(ToastService);
  readonly videoLibrary = inject(VideoLibraryService);
  readonly player = inject(AudioPlayerService);

  readonly series = signal<AudioSeries | null>(null);
  readonly loading = signal<boolean>(true);
  readonly descExpanded = signal<boolean>(false);
  readonly trackFilter = signal<string>('');
  readonly openMenuTrackId = signal<string | null>(null);
  readonly playlistPickerTrack = signal<AudioTrack | null>(null);
  readonly formatTime = formatDuration;

  readonly totalDurationSeconds = computed(() => {
    const s = this.series();
    if (!s) return 0;
    if (s.totalDurationSeconds && s.totalDurationSeconds > 0) return s.totalDurationSeconds;
    return s.tracks.reduce((sum, t) => sum + (t.durationSeconds || 0), 0);
  });

  readonly filteredTracks = computed(() => {
    const tracks = this.series()?.tracks ?? [];
    const q = this.trackFilter().trim().toLowerCase();
    if (!q || tracks.length <= 12) return tracks;
    return tracks.filter((t) => {
      if (t.title.toLowerCase().includes(q)) return true;
      return (t.scriptureRefs ?? []).some((ref) =>
        `${ref.book} ${ref.chapter ?? ''} ${ref.label ?? ''}`.toLowerCase().includes(q),
      );
    });
  });

  readonly isSeriesActive = computed(() => {
    const s = this.series();
    const cur = this.player.currentTrack();
    return Boolean(s && cur && cur.seriesId === s.id);
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) void this.load(id);
    });
  }

  async load(id: string): Promise<void> {
    this.loading.set(true);
    this.trackFilter.set('');
    this.openMenuTrackId.set(null);
    this.series.set(await this.library.fetchSeries(id));
    this.loading.set(false);
  }

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  playOrToggleSeries(s: AudioSeries): void {
    if (this.isSeriesActive()) {
      this.player.togglePlay();
      return;
    }
    if (s.tracks.length === 0) return;
    const firstUnplayed =
      s.tracks.find((t) => !this.player.isTrackPlayed(t.id)) ?? s.tracks[0];
    this.playTrack(firstUnplayed, s.tracks);
  }

  playTrack(track: AudioTrack, queueOverride?: AudioTrack[]): void {
    this.openMenuTrackId.set(null);
    const queue = queueOverride ?? this.filteredTracks();
    this.player.playTrack(track, queue);
    this.videoLibrary.recordAudioHistory({
      trackId: track.id,
      title: track.title,
      seriesId: track.seriesId,
      seriesTitle: track.seriesTitle,
      coverUrl: track.coverUrl || track.thumbnailUrl,
      progressSeconds: 0,
      durationSeconds: track.durationSeconds || 0,
      track: track as unknown as Record<string, unknown>,
    });
  }

  toggleMenu(trackId: string, ev: Event): void {
    ev.stopPropagation();
    this.openMenuTrackId.update((cur) => (cur === trackId ? null : trackId));
  }

  playNext(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    this.player.playNext(track);
    this.toast.show(`Playing "${track.title}" next`, 'info');
  }

  addToQueue(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    this.player.addToQueue(track);
    this.toast.show(`Added "${track.title}" to queue`, 'info');
  }

  toggleLike(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    const liked = this.videoLibrary.toggleLike(track.id, 'audio');
    this.toast.show(liked ? 'Added to Liked' : 'Removed from Liked', 'info');
  }

  toggleWatchLater(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    const added = this.videoLibrary.toggleWatchLater(
      track as unknown as Record<string, unknown>,
      'audio',
    );
    this.toast.show(added ? 'Saved to Watch Later' : 'Removed from Watch Later', 'info');
  }

  openPlaylistPicker(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    this.playlistPickerTrack.set(track);
  }

  openPlaylistForFirst(s: AudioSeries): void {
    if (s.tracks.length > 0) {
      this.playlistPickerTrack.set(s.tracks[0]);
    }
  }

  markPlayed(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    this.player.markPlayed(track.id);
    this.toast.show('Marked as played', 'info');
  }

  watchVideo(track: AudioTrack): void {
    this.openMenuTrackId.set(null);
    if (!track.youtubeId) return;
    this.player.pause();
    void this.router.navigate(['/watch', track.youtubeId]);
  }

  toggleSaveSeries(s: AudioSeries): void {
    const saved = this.videoLibrary.toggleSavedAudioSeries(s.id, {
      id: s.id,
      title: s.title,
      coverUrl: s.coverUrl,
      trackCount: s.trackCount,
    });
    this.toast.show(saved ? 'Series saved to Library' : 'Removed from saved series', 'info');
  }

  shareSeries(s: AudioSeries): void {
    const url = `${window.location.origin}/audio/series/${encodeURIComponent(s.id)}`;
    if (navigator.share) {
      void navigator.share({ title: s.title, url });
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      this.toast.show('Series link copied', 'success');
    }
  }
}
