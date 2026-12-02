import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { ToastService } from '../../../shared/ui/toast.service';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import {
  AudioFilterDraft,
  AudioFilterModalComponent,
} from '../components/audio-filter-modal.component';
import { AudioPlaylistPickerModalComponent } from '../components/audio-playlist-picker-modal.component';
import {
  AudioSearchResponse,
  AudioSeries,
  AudioTrack,
  UnifiedPlaylist,
  formatDuration,
  normalizeAudioTrack,
} from '../models/audio.model';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';
import { UnifiedPlaylistService } from '../services/unified-playlist.service';

export type AudioViewPill =
  | 'all'
  | 'following'
  | 'sermons'
  | 'teaching'
  | 'songs'
  | 'library';

const VIEW_PILLS: ReadonlyArray<{ id: AudioViewPill; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'following', label: 'Following' },
  { id: 'sermons', label: 'Sermons' },
  { id: 'teaching', label: 'Teaching' },
  { id: 'songs', label: 'Songs' },
  { id: 'library', label: 'Library' },
];

export interface ListenAgainTile {
  track: AudioTrack;
  progressPercent: number;
  completed: boolean;
}

@Component({
  selector: 'app-audio-library',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    AudioFilterModalComponent,
    AudioPlaylistPickerModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="audio-home">
      <div class="top-gradient"></div>
      <div class="audio-container">
        <!-- Header + Search + Filter -->
        <header class="audio-header">
          <div class="header-top">
            <h1 class="font-display">Audio</h1>
            <div class="header-actions">
              <div class="search-bar">
                <span class="material-symbols-rounded search-icon">search</span>
                <input
                  type="search"
                  class="search-input"
                  placeholder="Search sermons, topics, or Romans 8..."
                  aria-label="Search audio"
                  [ngModel]="searchQuery()"
                  (ngModelChange)="onSearchInput($event)"
                />
                @if (searchQuery()) {
                  <button
                    type="button"
                    class="icon-btn sm"
                    aria-label="Clear search"
                    (click)="onSearchInput('')"
                  >
                    <span class="material-symbols-rounded">close</span>
                  </button>
                }
              </div>

              <button
                type="button"
                class="pill-chip filter-btn"
                [class.active]="activeFilterCount() > 0"
                aria-label="Open audio filters"
                (click)="openFilters()"
              >
                <span class="material-symbols-rounded">tune</span>
                <span>Filter</span>
                @if (activeFilterCount() > 0) {
                  <span class="filter-badge">{{ activeFilterCount() }}</span>
                }
              </button>

              <button
                type="button"
                class="icon-btn"
                title="Refresh audio catalog"
                aria-label="Refresh audio catalog"
                (click)="library.loadCatalog(true)"
              >
                <span class="material-symbols-rounded">refresh</span>
              </button>
            </div>
          </div>

          <!-- Single-Row YT Music Pill Bar -->
          <nav class="pill-row" aria-label="Audio views">
            @for (pill of viewPills; track pill.id) {
              <button
                type="button"
                class="pill-chip scope-pill"
                [class.active]="activeView() === pill.id"
                (click)="selectView(pill.id)"
              >
                {{ pill.label }}
              </button>
            }
          </nav>

          <!-- Active Removable Filter Chips -->
          @if (activeFilterCount() > 0) {
            <div class="active-filters">
              @for (lang of activeFilters().languages; track lang) {
                <button
                  type="button"
                  class="pill-chip active removable"
                  (click)="removeFilter('languages', lang)"
                >
                  {{ langLabel(lang) }}
                  <span class="material-symbols-rounded">close</span>
                </button>
              }
              @for (topic of activeFilters().topics; track topic) {
                <button
                  type="button"
                  class="pill-chip active removable"
                  (click)="removeFilter('topics', topic)"
                >
                  {{ topic }}
                  <span class="material-symbols-rounded">close</span>
                </button>
              }
              @for (book of activeFilters().books; track book) {
                <button
                  type="button"
                  class="pill-chip active removable"
                  (click)="removeFilter('books', book)"
                >
                  {{ book }}
                  <span class="material-symbols-rounded">close</span>
                </button>
              }
              <button type="button" class="clear-filters-btn" (click)="clearAllFilters()">
                Clear all
              </button>
            </div>
          }
        </header>

        <!-- Search Results View -->
        @if (searchQuery().trim()) {
          <section class="shelf" aria-label="Search results">
            <div class="shelf-head">
              <h2>
                Search results for “{{ searchQuery().trim() }}”
              </h2>
              @if (searching()) {
                <span class="muted">Searching...</span>
              }
            </div>

            @if (!searching() && searchResults(); as res) {
              @if (res.series.length === 0 && res.tracks.length === 0) {
                <p class="status-msg">No audio series or tracks matched your search.</p>
              } @else {
                @if (res.tracks.length > 0) {
                  <h3 class="sub-heading">Tracks ({{ res.tracks.length }})</h3>
                  <div class="quick-picks-grid">
                    @for (track of res.tracks; track track.id) {
                      <div
                        class="pick-row"
                        [class.active]="player.currentTrack()?.id === track.id"
                      >
                        <button
                          type="button"
                          class="pick-main"
                          (click)="playTrack(track, res.tracks)"
                        >
                          @if (track.thumbnailUrl || track.coverUrl) {
                            <img
                              class="pick-art"
                              [src]="track.thumbnailUrl || track.coverUrl"
                              [alt]="track.title"
                              loading="lazy"
                            />
                          } @else {
                            <span class="pick-art fallback">
                              <span class="material-symbols-rounded">headphones</span>
                            </span>
                          }
                          <div class="pick-info">
                            <span class="pick-title">{{ track.title }}</span>
                            <span class="pick-sub">{{ trackSubtitle(track) }}</span>
                          </div>
                          <span class="pick-dur">{{ formatTime(track.durationSeconds) }}</span>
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
                    }
                  </div>
                }

                @if (res.series.length > 0) {
                  <h3 class="sub-heading">Series ({{ res.series.length }})</h3>
                  <div class="series-shelf-grid">
                    @for (s of res.series; track s.id) {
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
                        <h4 class="series-title">{{ s.title }}</h4>
                        <p class="series-sub">{{ seriesSubtitle(s) }}</p>
                      </a>
                    }
                  </div>
                }
              }
            }
          </section>
        } @else if (activeView() === 'library') {
          <!-- Unified Shared Library View (NO Downloads on Web) -->
          <section class="shelf" aria-label="Smart auto-playlists">
            <div class="shelf-head">
              <h2>Your Library</h2>
            </div>

            <div class="smart-grid">
              <button
                type="button"
                class="smart-card"
                [class.active]="activeSmartList() === 'liked'"
                (click)="toggleSmartList('liked')"
              >
                <span class="smart-icon">
                  <span class="material-symbols-rounded filled">thumb_up</span>
                </span>
                <div class="smart-meta">
                  <strong>Liked</strong>
                  <span>{{ likedAudioTracks().length }} tracks</span>
                </div>
              </button>

              <button
                type="button"
                class="smart-card"
                [class.active]="activeSmartList() === 'watchLater'"
                (click)="toggleSmartList('watchLater')"
              >
                <span class="smart-icon">
                  <span class="material-symbols-rounded filled">watch_later</span>
                </span>
                <div class="smart-meta">
                  <strong>Watch Later</strong>
                  <span>{{ watchLaterTracks().length }} items</span>
                </div>
              </button>

              <div
                class="smart-card history-card"
                [class.active]="activeSmartList() === 'history'"
                role="button"
                tabindex="0"
                (click)="toggleSmartList('history')"
                (keydown.enter)="toggleSmartList('history')"
              >
                <span class="smart-icon">
                  <span class="material-symbols-rounded filled">history</span>
                </span>
                <div class="smart-meta">
                  <strong>History</strong>
                  <span>{{ videoLibrary.audioHistory().length }} recent</span>
                </div>
                @if (videoLibrary.audioHistory().length > 0) {
                  <button
                    type="button"
                    class="pill-chip clear-history-btn"
                    (click)="$event.stopPropagation(); clearAudioHistory()"
                  >
                    Clear History
                  </button>
                }
              </div>
            </div>

            @if (activeSmartList(); as listType) {
              <div class="smart-drawer">
                <div class="shelf-head">
                  <h3>
                    {{ listType === 'liked' ? 'Liked Audio' : listType === 'watchLater' ? 'Watch Later' : 'Listening History' }}
                  </h3>
                  @if (activeSmartTracks().length > 0) {
                    <button
                      type="button"
                      class="pill-chip active"
                      (click)="playTrack(activeSmartTracks()[0], activeSmartTracks())"
                    >
                      <span class="material-symbols-rounded filled">play_arrow</span>
                      Play all
                    </button>
                  }
                </div>
                @if (activeSmartTracks().length === 0) {
                  <p class="muted">No items here yet.</p>
                } @else {
                  <div class="quick-picks-grid">
                    @for (t of activeSmartTracks(); track t.id) {
                      <button
                        type="button"
                        class="pick-row pick-main"
                        [class.active]="player.currentTrack()?.id === t.id"
                        (click)="playTrack(t, activeSmartTracks())"
                      >
                        @if (t.thumbnailUrl || t.coverUrl) {
                          <img class="pick-art" [src]="t.thumbnailUrl || t.coverUrl" [alt]="t.title" />
                        } @else {
                          <span class="pick-art fallback">
                            <span class="material-symbols-rounded">headphones</span>
                          </span>
                        }
                        <div class="pick-info">
                          <span class="pick-title">{{ t.title }}</span>
                          <span class="pick-sub">{{ trackSubtitle(t) }}</span>
                        </div>
                        <span class="pick-dur">{{ formatTime(t.durationSeconds) }}</span>
                      </button>
                    }
                  </div>
                }
              </div>
            }
          </section>

          <!-- Your Playlists (UnifiedPlaylistService) -->
          <section class="shelf" aria-label="Your playlists">
            <div class="shelf-head">
              <h2>Your Playlists</h2>
              <button
                type="button"
                class="pill-chip active"
                (click)="openNewPlaylistModal()"
              >
                <span class="material-symbols-rounded">add</span>
                New Playlist
              </button>
            </div>

            @if (unifiedPlaylists.loading()) {
              <p class="muted">Loading playlists...</p>
            } @else if (unifiedPlaylists.playlists().length === 0) {
              <p class="muted">Create a playlist to save your favorite sermons, teachings, and songs.</p>
            } @else {
              <div class="playlists-grid">
                @for (pl of unifiedPlaylists.playlists(); track pl.id) {
                  <div class="playlist-card">
                    <div class="playlist-card-main">
                      <span class="playlist-art">
                        <span class="material-symbols-rounded">playlist_play</span>
                      </span>
                      <div class="playlist-meta">
                        <strong>{{ pl.title }}</strong>
                        <span class="muted">{{ pl.itemCount }} items</span>
                      </div>
                    </div>
                    <div class="playlist-actions">
                      <button
                        type="button"
                        class="pill-chip active"
                        (click)="playUnifiedPlaylist(pl)"
                      >
                        <span class="material-symbols-rounded filled">play_arrow</span>
                        Play
                      </button>
                      <button
                        type="button"
                        class="icon-btn sm"
                        aria-label="Delete playlist"
                        title="Delete playlist"
                        (click)="deletePlaylist(pl)"
                      >
                        <span class="material-symbols-rounded">delete</span>
                      </button>
                    </div>
                  </div>
                }
              </div>
            }
          </section>

          <!-- Followed Channels (ChannelService) -->
          <section class="shelf" aria-label="Followed channels">
            <div class="shelf-head">
              <h2>Followed Channels</h2>
              <a class="see-all-link" routerLink="/channels">Manage</a>
            </div>

            @if (channels.subscribedChannels().length === 0) {
              <p class="muted">Follow channels to see their latest audio messages here.</p>
            } @else {
              <div class="channels-strip">
                @for (ch of channels.subscribedChannels(); track ch.id) {
                  <a class="channel-card" [routerLink]="['/audio/channel', ch.id]">
                    @if (ch.avatarUrl) {
                      <img class="channel-avatar" [src]="ch.avatarUrl" [alt]="ch.title" loading="lazy" />
                    } @else {
                      <span class="channel-avatar fallback">
                        {{ ch.title.slice(0, 1).toUpperCase() }}
                      </span>
                    }
                    <span class="channel-name">{{ ch.title }}</span>
                  </a>
                }
              </div>
            }
          </section>
        } @else {
          <!-- YT Music Discovery Home -->
          @if (library.loading() && library.seriesList().length === 0) {
            <p class="status-msg">Loading audio library...</p>
          } @else if (library.error() && library.seriesList().length === 0) {
            <div class="status-msg">
              <p>{{ library.error() }}</p>
              <button type="button" class="pill-chip active" (click)="library.loadCatalog(true)">
                Retry
              </button>
            </div>
          } @else {
            <!-- 1. Listen Again (Compact Tile Grid with Progress Bars) -->
            @if (listenAgainTiles().length > 0) {
              <section class="shelf" aria-label="Listen again">
                <div class="shelf-head">
                  <h2>Listen again</h2>
                </div>
                <div class="listen-again-grid">
                  @for (tile of listenAgainTiles(); track tile.track.id) {
                    <button
                      type="button"
                      class="listen-tile"
                      (click)="playTrack(tile.track)"
                    >
                      <div class="tile-art-wrap">
                        @if (tile.track.thumbnailUrl || tile.track.coverUrl) {
                          <img
                            class="tile-art"
                            [src]="tile.track.thumbnailUrl || tile.track.coverUrl"
                            [alt]="tile.track.title"
                            loading="lazy"
                          />
                        } @else {
                          <div class="tile-art fallback">
                            <span class="material-symbols-rounded">headphones</span>
                          </div>
                        }
                        @if (tile.completed) {
                          <span class="tile-check" title="Played">
                            <span class="material-symbols-rounded filled">check_circle</span>
                          </span>
                        }
                        <div class="tile-progress-track">
                          <div
                            class="tile-progress-fill"
                            [style.width.%]="tile.progressPercent"
                          ></div>
                        </div>
                      </div>
                      <span class="tile-title">{{ tile.track.title }}</span>
                    </button>
                  }
                </div>
              </section>
            }

            <!-- 2. Quick Picks (2-column desktop / 1-column mobile) -->
            @if (quickPicks().length > 0) {
              <section class="shelf" aria-label="Quick picks">
                <div class="shelf-head">
                  <h2>Quick picks</h2>
                  <button
                    type="button"
                    class="pill-chip"
                    (click)="playTrack(quickPicks()[0], quickPicks())"
                  >
                    <span class="material-symbols-rounded filled">play_arrow</span>
                    Play all
                  </button>
                </div>

                <div class="quick-picks-grid">
                  @for (track of quickPicks(); track track.id) {
                    <div
                      class="pick-row"
                      [class.active]="player.currentTrack()?.id === track.id"
                    >
                      <button
                        type="button"
                        class="pick-main"
                        (click)="playTrack(track, quickPicks())"
                      >
                        @if (track.thumbnailUrl || track.coverUrl) {
                          <img
                            class="pick-art"
                            [src]="track.thumbnailUrl || track.coverUrl"
                            [alt]="track.title"
                            loading="lazy"
                          />
                        } @else {
                          <span class="pick-art fallback">
                            <span class="material-symbols-rounded">headphones</span>
                          </span>
                        }
                        <div class="pick-info">
                          <span class="pick-title">{{ track.title }}</span>
                          <span class="pick-sub">{{ trackSubtitle(track) }}</span>
                        </div>
                        @if (player.isTrackPlayed(track.id)) {
                          <span class="material-symbols-rounded played-check" title="Played">
                            check_circle
                          </span>
                        }
                        <span class="pick-dur">{{ formatTime(track.durationSeconds) }}</span>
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
                  }
                </div>
              </section>
            }

            <!-- 3. From Followed Channels -->
            @if (fromFollowedChannels().length > 0) {
              <section class="shelf" aria-label="From followed channels">
                <div class="shelf-head">
                  <h2>From followed channels</h2>
                </div>
                <div class="series-shelf-grid">
                  @for (s of fromFollowedChannels(); track s.id) {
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
                      <h3 class="series-title">{{ s.title }}</h3>
                      <p class="series-sub">{{ seriesSubtitle(s) }}</p>
                    </a>
                  }
                </div>
              </section>
            }

            <!-- 4. Featured Series -->
            @if (featuredSeries().length > 0) {
              <section class="shelf" aria-label="Featured series">
                <div class="shelf-head">
                  <h2>Featured series</h2>
                </div>
                <div class="series-shelf-grid">
                  @for (s of featuredSeries(); track s.id) {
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
                      <h3 class="series-title">{{ s.title }}</h3>
                      <p class="series-sub">{{ seriesSubtitle(s) }}</p>
                    </a>
                  }
                </div>
              </section>
            }

            <!-- 5. Recently Added -->
            <section class="shelf" aria-label="Recently added">
              <div class="shelf-head">
                <h2>Recently added</h2>
              </div>
              @if (recentlyAddedSeries().length === 0) {
                <p class="status-msg">No audio series match the current view or filters.</p>
              } @else {
                <div class="series-shelf-grid">
                  @for (s of recentlyAddedSeries(); track s.id) {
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
                      <h3 class="series-title">{{ s.title }}</h3>
                      <p class="series-sub">{{ seriesSubtitle(s) }}</p>
                    </a>
                  }
                </div>
              }
            </section>
          }
        }
      </div>

      <!-- Tap-Only Filter Modal -->
      <app-audio-filter-modal
        [open]="filterModalOpen()"
        [availableLanguages]="availableLanguages()"
        [availableTopics]="availableTopics()"
        [initialDraft]="activeFilters()"
        [previewCount]="draftPreviewCount()"
        (draftChanged)="draftFilters.set($event)"
        (applied)="applyFilters($event)"
        (closed)="filterModalOpen.set(false)"
      />

      <!-- Playlist Picker / + New Playlist Modal -->
      <app-audio-playlist-picker-modal
        [open]="playlistModalOpen()"
        [track]="playlistPickerTrack()"
        (closed)="closePlaylistModal()"
      />
    </div>
  `,
  styles: [
    `
      .audio-home {
        position: relative;
        min-height: 100%;
        padding-bottom: 100px;
      }

      .top-gradient {
        position: absolute;
        inset: 0 0 auto 0;
        height: 220px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--accent) 12%, transparent) 0%,
          var(--bg) 100%
        );
        pointer-events: none;
      }

      .audio-container {
        position: relative;
        max-width: 1080px;
        margin: 0 auto;
        padding: 16px 16px 0;
      }

      @media (min-width: 600px) {
        .audio-container {
          padding-inline: 24px;
        }
      }

      .audio-header {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-bottom: 20px;
      }

      .header-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
      }

      .header-top h1 {
        margin: 0;
        font-size: 24px;
        font-weight: 700;
      }

      .header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 1;
        justify-content: flex-end;
        min-width: 240px;
      }

      .search-bar {
        flex: 1;
        max-width: 380px;
        min-width: 160px;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .search-bar:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        font-size: 14px;
      }

      .filter-btn {
        height: 40px;
        border-radius: var(--radius-pill);
      }

      .filter-badge {
        display: inline-grid;
        place-items: center;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: var(--radius-pill);
        background-color: var(--on-accent);
        color: var(--accent);
        font-size: 11px;
        font-weight: 700;
      }

      .pill-row {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        padding-bottom: 2px;
      }

      .pill-row::-webkit-scrollbar {
        display: none;
      }

      .scope-pill {
        height: 36px;
        padding: 0 16px;
        border-radius: var(--radius-pill);
        font-weight: 600;
      }

      .active-filters {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .pill-chip.removable .material-symbols-rounded {
        font-size: 15px;
      }

      .clear-filters-btn {
        font-size: 13px;
        font-weight: 600;
        color: var(--accent);
        padding: 4px 8px;
      }

      .shelf {
        margin-bottom: 28px;
      }

      .shelf-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }

      .shelf-head h2 {
        margin: 0;
        font-size: 19px;
        font-weight: 700;
      }

      .shelf-head h3,
      .sub-heading {
        margin: 12px 0 8px;
        font-size: 15px;
        font-weight: 700;
      }

      .see-all-link {
        font-size: 13px;
        font-weight: 600;
        color: var(--accent);
      }

      .muted {
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      /* Listen Again Compact Tile Grid */
      .listen-again-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
        gap: 12px;
      }

      .listen-tile {
        display: flex;
        flex-direction: column;
        gap: 6px;
        text-align: left;
      }

      .tile-art-wrap {
        position: relative;
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-md);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .tile-art {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .tile-art.fallback {
        display: grid;
        place-items: center;
        color: var(--accent);
      }

      .tile-check {
        position: absolute;
        top: 6px;
        right: 6px;
        color: var(--accent);
        background-color: var(--surface);
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
      }

      .tile-check .material-symbols-rounded {
        font-size: 18px;
      }

      .tile-progress-track {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 4px;
        background-color: color-mix(in srgb, var(--scrim) 45%, transparent);
      }

      .tile-progress-fill {
        height: 100%;
        background-color: var(--accent);
      }

      .tile-title {
        font-size: 13px;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      /* Quick Picks 2-col Desktop / 1-col Mobile */
      .quick-picks-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }

      @media (min-width: 720px) {
        .quick-picks-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px 14px;
        }
      }

      .pick-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .pick-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .pick-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: left;
      }

      .pick-art {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-sm);
        object-fit: cover;
        flex-shrink: 0;
      }

      .pick-art.fallback {
        display: grid;
        place-items: center;
        background-color: var(--accent-soft);
        color: var(--accent);
      }

      .pick-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .pick-title {
        font-size: 14px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pick-sub {
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .played-check {
        font-size: 17px;
        color: var(--accent);
        flex-shrink: 0;
      }

      .pick-dur {
        font-size: 12px;
        color: var(--on-surface-muted);
        font-variant-numeric: tabular-nums;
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

      /* Series Artwork Shelves */
      .series-shelf-grid {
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

      .series-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .series-sub {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Unified Shared Library */
      .smart-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 12px;
      }

      .smart-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: left;
        cursor: pointer;
      }

      .smart-card.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .smart-icon {
        width: 42px;
        height: 42px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .smart-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .smart-meta strong {
        font-size: 14px;
      }

      .smart-meta span {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .clear-history-btn {
        height: 30px;
        font-size: 12px;
      }

      .smart-drawer {
        margin-top: 14px;
        padding: 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .playlists-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 12px;
      }

      .playlist-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .playlist-card-main {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .playlist-art {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .playlist-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .playlist-meta strong {
        font-size: 14px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .playlist-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .channels-strip {
        display: flex;
        gap: 14px;
        overflow-x: auto;
        padding-bottom: 4px;
      }

      .channel-card {
        width: 92px;
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        text-align: center;
      }

      .channel-avatar {
        width: 64px;
        height: 64px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        border: 1px solid var(--surface-border);
      }

      .channel-avatar.fallback {
        display: grid;
        place-items: center;
        background-color: var(--accent-soft);
        color: var(--accent);
        font-size: 20px;
        font-weight: 700;
      }

      .channel-name {
        font-size: 12px;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .status-msg {
        text-align: center;
        padding: 36px 0;
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class AudioLibraryComponent implements OnInit {
  readonly library = inject(AudioLibraryService);
  readonly player = inject(AudioPlayerService);
  readonly videoLibrary = inject(VideoLibraryService);
  readonly unifiedPlaylists = inject(UnifiedPlaylistService);
  readonly channels = inject(ChannelService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly viewPills = VIEW_PILLS;
  readonly formatTime = formatDuration;

  readonly activeView = signal<AudioViewPill>('all');
  readonly searchQuery = signal<string>('');
  readonly searching = signal<boolean>(false);
  readonly searchResults = signal<AudioSearchResponse | null>(null);

  readonly activeFilters = signal<AudioFilterDraft>({
    languages: [],
    topics: [],
    books: [],
  });
  readonly draftFilters = signal<AudioFilterDraft>({
    languages: [],
    topics: [],
    books: [],
  });
  readonly filterModalOpen = signal<boolean>(false);

  readonly openMenuTrackId = signal<string | null>(null);
  readonly playlistModalOpen = signal<boolean>(false);
  readonly playlistPickerTrack = signal<AudioTrack | null>(null);
  readonly activeSmartList = signal<'liked' | 'watchLater' | 'history' | null>(null);

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchReqSeq = 0;

  readonly activeFilterCount = computed(() => {
    const f = this.activeFilters();
    return f.languages.length + f.topics.length + f.books.length;
  });

  readonly availableLanguages = computed(() => {
    const set = new Set<string>();
    for (const s of this.library.seriesList()) {
      if (s.language) set.add(canonicalLanguageCode(s.language));
    }
    return Array.from(set).sort();
  });

  readonly availableTopics = computed(() => {
    const fromCatalog = this.library.catalog()?.categories ?? [];
    const set = new Set<string>(fromCatalog.filter(Boolean));
    for (const s of this.library.seriesList()) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set).sort();
  });

  readonly scopedSeries = computed(() =>
    this.filterSeriesList(this.library.seriesList(), this.activeView(), this.activeFilters()),
  );

  readonly draftPreviewCount = computed(() => {
    const matched = this.filterSeriesList(
      this.library.seriesList(),
      this.activeView(),
      this.draftFilters(),
    );
    return matched.length;
  });

  readonly listenAgainTiles = computed<ListenAgainTile[]>(() => {
    const clearBefore = this.prefs.audioHistoryClearBefore();
    const tiles: ListenAgainTile[] = [];
    const seen = new Set<string>();

    const active = this.player.currentTrack();
    if (active) {
      seen.add(active.id);
      tiles.push({
        track: active,
        progressPercent: this.player.progressPercent(),
        completed: this.player.isTrackPlayed(active.id),
      });
    }

    for (const entry of this.videoLibrary.audioHistory()) {
      if (clearBefore > 0 && entry.playedAt < clearBefore) continue;
      if (seen.has(entry.trackId)) continue;
      seen.add(entry.trackId);
      const track = entry.track
        ? normalizeAudioTrack(entry.track)
        : normalizeAudioTrack({
            id: entry.trackId,
            title: entry.title,
            seriesId: entry.seriesId ?? '',
            seriesTitle: entry.seriesTitle ?? '',
            coverUrl: entry.coverUrl,
            durationSeconds: entry.durationSeconds,
            audioUrl: '',
          });
      const pct =
        entry.durationSeconds > 0
          ? Math.min(100, Math.round((entry.progressSeconds / entry.durationSeconds) * 100))
          : 0;
      tiles.push({
        track,
        progressPercent: pct,
        completed: Boolean(entry.completed) || pct >= 95 || this.player.isTrackPlayed(track.id),
      });
      if (tiles.length >= 8) break;
    }

    return tiles;
  });

  readonly quickPicks = computed<AudioTrack[]>(() => {
    const tracks: AudioTrack[] = [];
    for (const s of this.scopedSeries()) {
      for (const t of s.tracks) {
        tracks.push(t);
        if (tracks.length >= 8) return tracks;
      }
    }
    return tracks;
  });

  readonly fromFollowedChannels = computed<AudioSeries[]>(() => {
    const followed = new Set(this.channels.subscribedIds());
    if (followed.size === 0) return [];
    return this.scopedSeries()
      .filter((s) => s.channelId && followed.has(s.channelId))
      .slice(0, 10);
  });

  readonly featuredSeries = computed<AudioSeries[]>(() => {
    const catFeatured = this.library.catalog()?.featured;
    const base =
      catFeatured && catFeatured.length > 0
        ? this.filterSeriesList(catFeatured, this.activeView(), this.activeFilters())
        : this.scopedSeries().filter((s) => s.featured);
    return base.slice(0, 10);
  });

  readonly recentlyAddedSeries = computed<AudioSeries[]>(() =>
    [...this.scopedSeries()]
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, 24),
  );

  readonly allTracksById = computed(() => {
    const map = new Map<string, AudioTrack>();
    for (const s of this.library.seriesList()) {
      for (const t of s.tracks) {
        map.set(t.id, t);
      }
    }
    return map;
  });

  readonly likedAudioTracks = computed<AudioTrack[]>(() => {
    const byId = this.allTracksById();
    return this.videoLibrary
      .likedAudioIds()
      .map(
        (id) =>
          byId.get(id) ??
          normalizeAudioTrack({
            id,
            title: 'Liked Track',
            seriesId: '',
            seriesTitle: '',
            durationSeconds: 0,
            audioUrl: '',
          }),
      );
  });

  readonly watchLaterTracks = computed<AudioTrack[]>(() =>
    this.videoLibrary.audioListenLater().map((rec) => normalizeAudioTrack(rec)),
  );

  readonly historyTracks = computed<AudioTrack[]>(() => {
    const clearBefore = this.prefs.audioHistoryClearBefore();
    return this.videoLibrary
      .audioHistory()
      .filter((e) => clearBefore === 0 || e.playedAt >= clearBefore)
      .map((e) =>
        e.track
          ? normalizeAudioTrack(e.track)
          : normalizeAudioTrack({
              id: e.trackId,
              title: e.title,
              seriesId: e.seriesId ?? '',
              seriesTitle: e.seriesTitle ?? '',
              coverUrl: e.coverUrl,
              durationSeconds: e.durationSeconds,
              audioUrl: '',
            }),
      );
  });

  readonly activeSmartTracks = computed<AudioTrack[]>(() => {
    switch (this.activeSmartList()) {
      case 'liked':
        return this.likedAudioTracks();
      case 'watchLater':
        return this.watchLaterTracks();
      case 'history':
        return this.historyTracks();
      default:
        return [];
    }
  });

  ngOnInit(): void {
    void this.library.loadCatalog();
    void this.unifiedPlaylists.loadPlaylists();

    this.route.queryParamMap.subscribe((params) => {
      const view = params.get('view') as AudioViewPill | null;
      if (view && VIEW_PILLS.some((p) => p.id === view)) {
        this.activeView.set(view);
      }
      const q = params.get('q');
      if (q && q !== this.searchQuery()) {
        this.onSearchInput(q);
      }
    });

    const unregister = this.headerSearch.register({
      placeholder: 'Search sermons, topics, or Romans 8...',
      onChange: (q) => this.onSearchInput(q),
    });
    this.destroyRef.onDestroy(() => {
      unregister();
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
  }

  selectView(view: AudioViewPill): void {
    this.activeView.set(view);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onSearchInput(value: string): void {
    this.searchQuery.set(value);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const q = value.trim();
    if (!q) {
      this.searching.set(false);
      this.searchResults.set(null);
      return;
    }
    this.searching.set(true);
    const reqSeq = ++this.searchReqSeq;
    this.searchTimer = setTimeout(() => {
      void this.runSearch(q, reqSeq);
    }, 300);
  }

  private async runSearch(q: string, reqSeq: number): Promise<void> {
    const f = this.activeFilters();
    const res = await this.library.search({
      q,
      language: f.languages.length === 1 ? f.languages[0] : undefined,
      category: f.topics.length === 1 ? f.topics[0] : undefined,
      limit: 30,
    });
    if (reqSeq !== this.searchReqSeq) return;
    this.searchResults.set(res);
    this.searching.set(false);
  }

  openFilters(): void {
    this.draftFilters.set({
      languages: [...this.activeFilters().languages],
      topics: [...this.activeFilters().topics],
      books: [...this.activeFilters().books],
    });
    this.filterModalOpen.set(true);
  }

  applyFilters(next: AudioFilterDraft): void {
    this.activeFilters.set(next);
    this.filterModalOpen.set(false);
    if (this.searchQuery().trim()) {
      void this.runSearch(this.searchQuery().trim(), ++this.searchReqSeq);
    }
  }

  removeFilter(key: keyof AudioFilterDraft, value: string): void {
    const cur = this.activeFilters();
    this.activeFilters.set({
      ...cur,
      [key]: cur[key].filter((v) => v !== value),
    });
  }

  clearAllFilters(): void {
    this.activeFilters.set({ languages: [], topics: [], books: [] });
  }

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  trackSubtitle(track: AudioTrack): string {
    const parts = [track.channelName, track.seriesTitle].filter(Boolean);
    return parts.join(' · ') || 'Audio';
  }

  seriesSubtitle(s: AudioSeries): string {
    const parts = [s.channelName, `${s.trackCount} tracks`].filter(Boolean);
    return parts.join(' · ');
  }

  playTrack(track: AudioTrack, queue: AudioTrack[] = []): void {
    this.openMenuTrackId.set(null);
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
    this.playlistModalOpen.set(true);
  }

  openNewPlaylistModal(): void {
    this.playlistPickerTrack.set(null);
    this.playlistModalOpen.set(true);
  }

  closePlaylistModal(): void {
    this.playlistModalOpen.set(false);
    this.playlistPickerTrack.set(null);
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

  toggleSmartList(list: 'liked' | 'watchLater' | 'history'): void {
    this.activeSmartList.update((cur) => (cur === list ? null : list));
  }

  clearAudioHistory(): void {
    this.videoLibrary.clearAudioHistory();
    this.prefs.setAudioHistoryClearBefore(Date.now());
    this.toast.show('Audio history cleared', 'info');
  }

  playUnifiedPlaylist(pl: UnifiedPlaylist): void {
    const byId = this.allTracksById();
    const tracks: AudioTrack[] = pl.items
      .filter((i) => i.mediaType === 'audio')
      .map(
        (i) =>
          i.track ??
          byId.get(i.itemId) ??
          normalizeAudioTrack({
            id: i.itemId,
            title: i.title ?? 'Track',
            seriesId: '',
            seriesTitle: i.subtitle ?? pl.title,
            coverUrl: i.thumbnailUrl,
            durationSeconds: i.durationSeconds ?? 0,
            audioUrl: '',
          }),
      );
    if (tracks.length === 0) {
      this.toast.show('This playlist has no audio tracks yet.', 'info');
      return;
    }
    this.playTrack(tracks[0], tracks);
  }

  async deletePlaylist(pl: UnifiedPlaylist): Promise<void> {
    try {
      await this.unifiedPlaylists.deletePlaylist(pl.id);
      this.toast.show(`Deleted "${pl.title}"`, 'info');
    } catch {
      this.toast.show('Unable to delete playlist.', 'error');
    }
  }

  private filterSeriesList(
    list: AudioSeries[],
    view: AudioViewPill,
    filters: AudioFilterDraft,
  ): AudioSeries[] {
    const followedSet = new Set(this.channels.subscribedIds());
    const langSet = new Set(filters.languages.map((l) => canonicalLanguageCode(l).toLowerCase()));
    const topicSet = new Set(filters.topics.map((t) => t.toLowerCase()));
    const bookSet = new Set(filters.books.map((b) => b.toLowerCase()));

    return list.filter((s) => {
      if (view === 'following' && (!s.channelId || !followedSet.has(s.channelId))) {
        return false;
      }
      if (view === 'sermons' && !this.matchesScope(s, ['sermon', 'message', 'preach'])) {
        return false;
      }
      if (
        view === 'teaching' &&
        !this.matchesScope(s, ['teaching', 'study', 'bible', 'exposition', 'verse'])
      ) {
        return false;
      }
      if (view === 'songs' && !this.matchesScope(s, ['song', 'music', 'worship', 'hymn'])) {
        return false;
      }

      if (
        langSet.size > 0 &&
        !langSet.has(canonicalLanguageCode(s.language).toLowerCase())
      ) {
        return false;
      }

      if (topicSet.size > 0 && !topicSet.has(s.category.toLowerCase())) {
        return false;
      }

      if (bookSet.size > 0) {
        const titleLower = `${s.title} ${s.description}`.toLowerCase();
        const matchesBook = Array.from(bookSet).some(
          (b) =>
            titleLower.includes(b) ||
            s.tracks.some(
              (t) =>
                t.title.toLowerCase().includes(b) ||
                (t.scriptureRefs ?? []).some((r) => r.book.toLowerCase() === b),
            ),
        );
        if (!matchesBook) return false;
      }

      return true;
    });
  }

  private matchesScope(s: AudioSeries, keywords: string[]): boolean {
    const hay = `${s.category} ${s.title}`.toLowerCase();
    return keywords.some((kw) => hay.includes(kw));
  }
}
