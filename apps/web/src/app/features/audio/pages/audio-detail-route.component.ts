import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { AudioPlaylistPickerModalComponent } from '../components/audio-playlist-picker-modal.component';
import {
  AudioEditorialCollection,
  AudioSeries,
  AudioTrack,
  formatDuration,
} from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-audio-detail-route',
  standalone: true,
  imports: [RouterLink, AudioPlaylistPickerModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="detail-page">
      <div class="hero-gradient"></div>
      <div class="detail-container">
        @if (loading()) {
          <p class="status-msg">Loading audio...</p>
        } @else if (kind() === 'track') {
          @if (track(); as t) {
            <header class="album-hero">
              <div class="hero-art-wrap">
                @if (t.coverUrl || t.thumbnailUrl) {
                  <img class="hero-cover" [src]="t.coverUrl || t.thumbnailUrl" [alt]="t.title" />
                } @else {
                  <div class="hero-cover fallback">
                    <span class="material-symbols-rounded">headphones</span>
                  </div>
                }
              </div>
              <h1 class="font-display hero-title">{{ t.title }}</h1>
              <div class="hero-meta-line">
                @if (t.channelId && t.channelName) {
                  <a class="channel-link" [routerLink]="['/audio/channel', t.channelId]">
                    {{ t.channelName }}
                  </a>
                  <span>·</span>
                } @else if (t.channelName) {
                  <span>{{ t.channelName }}</span>
                  <span>·</span>
                }
                @if (t.seriesId && t.seriesTitle) {
                  <a class="channel-link" [routerLink]="['/audio/series', t.seriesId]">
                    {{ t.seriesTitle }}
                  </a>
                  <span>·</span>
                }
                <span>{{ formatTime(t.durationSeconds) }}</span>
              </div>
              @if (t.description) {
                <p class="desc">{{ t.description }}</p>
              }
              <div class="circular-actions">
                <button
                  type="button"
                  class="circle-btn"
                  aria-label="Add to playlist"
                  (click)="playlistPickerTrack.set(t)"
                >
                  <span class="material-symbols-rounded">playlist_add</span>
                </button>
                <button
                  type="button"
                  class="circle-btn primary-play"
                  aria-label="Play track"
                  (click)="playStandaloneTrack(t)"
                >
                  <span class="material-symbols-rounded filled">
                    {{ player.currentTrack()?.id === t.id && player.isPlaying() ? 'pause' : 'play_arrow' }}
                  </span>
                </button>
                <button
                  type="button"
                  class="circle-btn"
                  [class.saved]="videoLibrary.isLiked(t.id, 'audio')"
                  aria-label="Like track"
                  (click)="toggleLike(t)"
                >
                  <span
                    class="material-symbols-rounded"
                    [class.filled]="videoLibrary.isLiked(t.id, 'audio')"
                  >
                    thumb_up
                  </span>
                </button>
                @if (t.youtubeId) {
                  <button
                    type="button"
                    class="circle-btn"
                    aria-label="Watch video"
                    title="Watch Video"
                    (click)="watchVideo(t)"
                  >
                    <span class="material-symbols-rounded">smart_display</span>
                  </button>
                }
              </div>
            </header>
          } @else {
            <p class="status-msg">Audio track not found.</p>
          }
        } @else if (kind() === 'channel') {
          <header class="section-hero">
            <h1 class="font-display">{{ channelTitle() }}</h1>
            <p class="hero-meta-line">
              {{ channelSeries().length }} series · {{ channelTracks().length }} tracks
            </p>
            @if (channelTracks().length > 0) {
              <button
                type="button"
                class="pill-chip active"
                (click)="player.playTrack(channelTracks()[0], channelTracks())"
              >
                <span class="material-symbols-rounded filled">play_arrow</span>
                Play All
              </button>
            }
          </header>

          @if (channelSeries().length > 0) {
            <section class="shelf">
              <h2 class="shelf-title">Series</h2>
              <div class="series-grid">
                @for (s of channelSeries(); track s.id) {
                  <a class="series-card" [routerLink]="['/audio/series', s.id]">
                    <div class="cover-wrap">
                      @if (s.coverUrl) {
                        <img class="cover" [src]="s.coverUrl" [alt]="s.title" loading="lazy" />
                      } @else {
                        <div class="cover fallback">
                          <span class="material-symbols-rounded">headphones</span>
                        </div>
                      }
                    </div>
                    <strong class="card-title">{{ s.title }}</strong>
                    <span class="card-sub">{{ s.trackCount }} tracks</span>
                  </a>
                }
              </div>
            </section>
          }

          @if (channelTracks().length > 0) {
            <section class="shelf">
              <h2 class="shelf-title">Episodes &amp; Tracks</h2>
              <div class="tracks-list">
                @for (t of channelTracks(); track t.id) {
                  <button
                    type="button"
                    class="track-row"
                    [class.active]="player.currentTrack()?.id === t.id"
                    (click)="player.playTrack(t, channelTracks())"
                  >
                    <span class="material-symbols-rounded filled play-accent">
                      {{ player.currentTrack()?.id === t.id && player.isPlaying() ? 'pause_circle' : 'play_circle' }}
                    </span>
                    <div class="track-info">
                      <span class="track-title">{{ t.title }}</span>
                      <span class="track-sub">{{ t.seriesTitle || t.channelName || 'Audio' }}</span>
                    </div>
                    <span class="track-dur">{{ formatTime(t.durationSeconds) }}</span>
                  </button>
                }
              </div>
            </section>
          }
        } @else {
          @if (collection(); as col) {
            <header class="section-hero">
              <h1 class="font-display">{{ col.title }}</h1>
              @if (col.subtitle || col.description) {
                <p class="desc">{{ col.subtitle || col.description }}</p>
              }
            </header>

            @if (col.series && col.series.length > 0) {
              <section class="shelf">
                <h2 class="shelf-title">Series in Collection</h2>
                <div class="series-grid">
                  @for (s of col.series; track s.id) {
                    <a class="series-card" [routerLink]="['/audio/series', s.id]">
                      <div class="cover-wrap">
                        @if (s.coverUrl) {
                          <img class="cover" [src]="s.coverUrl" [alt]="s.title" loading="lazy" />
                        } @else {
                          <div class="cover fallback">
                            <span class="material-symbols-rounded">headphones</span>
                          </div>
                        }
                      </div>
                      <strong class="card-title">{{ s.title }}</strong>
                      <span class="card-sub">{{ s.trackCount }} tracks</span>
                    </a>
                  }
                </div>
              </section>
            }

            @if (col.tracks && col.tracks.length > 0) {
              <section class="shelf">
                <h2 class="shelf-title">Tracks</h2>
                <div class="tracks-list">
                  @for (t of col.tracks; track t.id) {
                    <button
                      type="button"
                      class="track-row"
                      [class.active]="player.currentTrack()?.id === t.id"
                      (click)="player.playTrack(t, col.tracks!)"
                    >
                      <span class="material-symbols-rounded filled play-accent">
                        {{ player.currentTrack()?.id === t.id && player.isPlaying() ? 'pause_circle' : 'play_circle' }}
                      </span>
                      <div class="track-info">
                        <span class="track-title">{{ t.title }}</span>
                        <span class="track-sub">{{ t.seriesTitle || t.channelName || 'Audio' }}</span>
                      </div>
                      <span class="track-dur">{{ formatTime(t.durationSeconds) }}</span>
                    </button>
                  }
                </div>
              </section>
            }
          } @else {
            <p class="status-msg">Collection not found.</p>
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
      .detail-page {
        position: relative;
        min-height: 100%;
        padding-bottom: 100px;
      }

      .hero-gradient {
        position: absolute;
        inset: 0 0 auto 0;
        height: 240px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--accent) 14%, transparent) 0%,
          var(--bg) 100%
        );
        pointer-events: none;
      }

      .detail-container {
        position: relative;
        max-width: 1080px;
        margin: 0 auto;
        padding: 24px 16px 0;
      }

      @media (min-width: 600px) {
        .detail-container {
          padding-inline: 24px;
        }
      }

      .album-hero,
      .section-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 10px;
        margin-bottom: 24px;
      }

      .hero-art-wrap {
        width: 180px;
        height: 180px;
        border-radius: var(--radius-lg);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .hero-cover {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .hero-cover.fallback {
        display: grid;
        place-items: center;
        color: var(--accent);
      }

      .hero-title,
      .section-hero h1 {
        margin: 0;
        font-size: 24px;
        font-weight: 700;
      }

      .hero-meta-line {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 13px;
        color: var(--on-surface-muted);
        margin: 0;
      }

      .channel-link {
        color: var(--accent);
        font-weight: 600;
      }

      .desc {
        margin: 0;
        max-width: 640px;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .circular-actions {
        display: flex;
        align-items: center;
        gap: 14px;
        margin-top: 8px;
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

      .shelf {
        margin-bottom: 24px;
      }

      .shelf-title {
        margin: 0 0 12px;
        font-size: 17px;
        font-weight: 700;
      }

      .series-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 16px;
      }

      .series-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .cover-wrap {
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .cover {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .cover.fallback {
        display: grid;
        place-items: center;
        color: var(--accent);
      }

      .card-title {
        font-size: 13px;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .card-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .tracks-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .track-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: left;
      }

      .track-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .play-accent {
        color: var(--accent);
      }

      .track-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .track-title {
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .track-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .track-dur {
        font-size: 12px;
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
export class AudioDetailRouteComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly library = inject(AudioLibraryService);
  private readonly toast = inject(ToastService);
  readonly videoLibrary = inject(VideoLibraryService);
  readonly player = inject(AudioPlayerService);

  readonly kind = signal<'track' | 'channel' | 'collection'>('track');
  readonly loading = signal<boolean>(true);
  readonly track = signal<AudioTrack | null>(null);
  readonly channelSeries = signal<AudioSeries[]>([]);
  readonly channelTracks = signal<AudioTrack[]>([]);
  readonly channelTitle = signal<string>('Channel Audio');
  readonly collection = signal<AudioEditorialCollection | null>(null);
  readonly playlistPickerTrack = signal<AudioTrack | null>(null);
  readonly startSeconds = signal<number>(0);

  readonly formatTime = formatDuration;

  ngOnInit(): void {
    const routeKind = (this.route.snapshot.data['kind'] ?? 'track') as
      | 'track'
      | 'channel'
      | 'collection';
    this.kind.set(routeKind);

    const tParam = Number(this.route.snapshot.queryParamMap.get('t') ?? 0);
    if (Number.isFinite(tParam) && tParam > 0) {
      this.startSeconds.set(Math.floor(tParam));
    }

    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) void this.load(routeKind, id);
    });
  }

  async load(kind: 'track' | 'channel' | 'collection', id: string): Promise<void> {
    this.loading.set(true);
    if (kind === 'track') {
      this.track.set(await this.library.fetchTrack(id));
    } else if (kind === 'channel') {
      const res = await this.library.fetchChannelAudio(id);
      this.channelSeries.set(res.series);
      this.channelTracks.set(res.tracks);
      const name =
        res.series[0]?.channelName ||
        res.tracks[0]?.channelName ||
        'Channel Audio';
      this.channelTitle.set(name);
    } else {
      this.collection.set(await this.library.fetchCollection(id));
    }
    this.loading.set(false);
  }

  playStandaloneTrack(t: AudioTrack): void {
    if (this.player.currentTrack()?.id === t.id) {
      this.player.togglePlay();
      return;
    }
    this.player.playTrack(t, [t]);
    if (this.startSeconds() > 0) {
      this.player.seekTo(this.startSeconds());
    }
  }

  toggleLike(t: AudioTrack): void {
    const liked = this.videoLibrary.toggleLike(t.id, 'audio');
    this.toast.show(liked ? 'Added to Liked' : 'Removed from Liked', 'info');
  }

  watchVideo(t: AudioTrack): void {
    if (!t.youtubeId) return;
    this.player.pause();
    void this.router.navigate(['/watch', t.youtubeId]);
  }
}
