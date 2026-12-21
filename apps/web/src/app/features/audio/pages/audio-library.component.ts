import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { GroupAvatarComponent } from '../../../shared/ui/group-avatar.component';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { CaIconButtonComponent } from '../../../shared/ui/primitives/ca-icon-button.component';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { rankChannels } from '../../channels/models/channel-ranking';
import { ChannelService } from '../../channels/services/channel.service';
import { VideoLibraryService } from '../../videos/services/video-library.service';
import { AudioSeries, AudioTrack } from '../models/audio.model';
import { PlaybackQueueModalComponent } from '../components/playback-queue-modal.component';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

export type AudioFormat = 'youtube' | 'archive' | 'songs';
export type AudioSortOption = 'for_you' | 'most_tracks' | 'newest' | 'az';
export type ArchiveStatusFilter = 'all' | 'in_progress';

export const ARCHIVE_CATEGORIES = [
  'Bible Survey',
  'Foundations',
  'Discipleship',
  'Christian Living',
  'Daily Devotions',
  'Verse By Verse',
  'Family & Home',
  'The Church',
  'Conferences',
] as const;

export const AUDIO_SORT_OPTIONS: readonly { id: AudioSortOption; label: string }[] = [
  { id: 'for_you', label: 'For You' },
  { id: 'most_tracks', label: 'Most Tracks' },
  { id: 'newest', label: 'Newest' },
  { id: 'az', label: 'A–Z' },
];

export interface ArchiveCategorySection {
  category: string;
  items: AudioSeries[];
  totalCount: number;
}

const SEARCH_DEBOUNCE_MS = 300;
const CATEGORY_PREVIEW_LIMIT = 6;

@Component({
  selector: 'app-audio-library',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaSkeletonComponent,
    GroupAvatarComponent,
    PlaybackQueueModalComponent,
    SearchInputComponent,
    RouterLink,
    LanguageDropdownComponent,
    CaIconButtonComponent,
  ],
  template: `
    <div class="audio-page max-width-box">
      <header class="page-head">
        <div class="head-title-row">
          <h1 class="font-display">Audio Library</h1>
          <ca-icon-button
            icon="refresh"
            label="Refresh Library"
            (clicked)="library.loadCatalog(true)"
          />
          <button
            type="button"
            class="icon-btn queue-btn"
            [attr.aria-label]="'Open playback queue (' + player.queueCount() + ')'"
            (click)="showQueue.set(true)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">queue_music</span>
            @if (player.queueCount() > 0) {
              <span class="queue-badge" aria-hidden="true">{{ player.queueCount() }}</span>
            }
          </button>
        </div>

        <div class="header-filters">
          @if (screen.isCompact()) {
            <app-search-input
              class="search-box"
              label="Search audio"
              placeholder="Search series, tracks, or speakers..."
              [value]="search()"
              (valueChange)="search.set($event)"
            />
          }
          <div class="lang-strip" role="group" aria-label="Language filters">
            <button
              type="button"
              class="pill-chip"
              [class.active]="isAllQuickSelected()"
              [attr.aria-pressed]="isAllQuickSelected()"
              (click)="selectAllQuickLanguages()"
            >
              All
            </button>
            @for (code of quickLanguages(); track code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedLanguages().includes(code)"
                [attr.aria-pressed]="selectedLanguages().includes(code)"
                (click)="selectLanguageChip(code)"
              >
                {{ langLabel(code) }}
              </button>
            }
          </div>
          <app-language-dropdown
            [selectedLanguages]="selectedLanguages()"
            [availableLanguages]="languages()"
            [itemCounts]="languageCounts()"
            itemNoun="series"
            headerTitle="Audio Languages"
            (languagesChange)="selectedLanguages.set($event)"
          />
        </div>
      </header>

      <div class="mode-strip" role="tablist" aria-label="Audio format">
        @for (fmt of ['youtube', 'archive', 'songs']; track fmt) {
          <button
            type="button"
            role="tab"
            class="pill-chip"
            [class.active]="format() === fmt"
            [attr.aria-selected]="format() === fmt"
            (click)="setFormat($any(fmt))"
          >
            {{ formatLabel(fmt) }}
          </button>
        }
      </div>

      @if (format() === 'youtube') {
        <div class="sub-filter-strip" role="tablist" aria-label="Sort audio series">
          @for (opt of sortOptions; track opt.id) {
            <button
              type="button"
              role="tab"
              class="pill-chip"
              [class.active]="sortBy() === opt.id"
              [attr.aria-selected]="sortBy() === opt.id"
              (click)="sortBy.set(opt.id)"
            >
              {{ opt.label }}
            </button>
          }
        </div>
      }

      @if (format() === 'archive') {
        <div class="sub-filter-strip" role="group" aria-label="Archive category filters">
          <button
            type="button"
            class="pill-chip"
            [class.active]="archiveStatus() === 'in_progress'"
            [attr.aria-pressed]="archiveStatus() === 'in_progress'"
            (click)="toggleInProgress()"
          >
            In Progress
          </button>
          <button
            type="button"
            class="pill-chip"
            [class.active]="selectedCategory() === 'All' && archiveStatus() === 'all'"
            [attr.aria-pressed]="selectedCategory() === 'All' && archiveStatus() === 'all'"
            (click)="selectCategory('All')"
          >
            All Categories
          </button>
          @for (cat of archiveCategories; track cat) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="selectedCategory() === cat"
              [attr.aria-pressed]="selectedCategory() === cat"
              (click)="selectCategory(cat)"
            >
              {{ cat }}
            </button>
          }
        </div>
      }

      @if (format() === 'songs') {
        <div class="sub-filter-strip" role="group" aria-label="Songs filters">
          <button
            type="button"
            class="pill-chip"
            [class.active]="songsStatus() === 'all'"
            [attr.aria-pressed]="songsStatus() === 'all'"
            (click)="songsStatus.set('all')"
          >
            All
          </button>
          <button
            type="button"
            class="pill-chip"
            [class.active]="songsStatus() === 'in_progress'"
            [attr.aria-pressed]="songsStatus() === 'in_progress'"
            (click)="toggleSongsInProgress()"
          >
            In Progress
          </button>
        </div>
      }

      @if (player.currentTrack(); as last) {
        <div
          class="continue-card"
          role="button"
          tabindex="0"
          [attr.aria-label]="(player.isPlaying() ? 'Pause ' : 'Resume ') + last.title"
          (click)="toggleContinuePlay(last)"
          (keydown.enter)="toggleContinuePlay(last)"
          (keydown.space)="$event.preventDefault(); toggleContinuePlay(last)"
        >
          <div class="continue-cover-wrap">
            @if (continueCover(last); as img) {
              <img class="continue-cover" [src]="img" [alt]="last.title" />
            } @else {
              <div class="continue-cover continue-cover-fallback" aria-hidden="true">
                <span class="material-symbols-rounded filled">headphones</span>
              </div>
            }
          </div>
          <div class="continue-meta">
            <span class="continue-label">Continue Listening</span>
            <strong class="continue-title">{{ last.title }}</strong>
            <span class="muted">{{ last.speaker }} · {{ last.seriesTitle }}</span>
            <div
              class="continue-progress-track"
              role="progressbar"
              aria-label="Playback progress"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-valuenow]="roundedProgress()"
            >
              <div
                class="continue-progress-fill"
                [style.width.%]="player.progressPercent()"
              ></div>
            </div>
          </div>
          <span class="material-symbols-rounded filled continue-icon" aria-hidden="true">
            {{ player.isPlaying() ? 'pause_circle' : 'play_circle' }}
          </span>
        </div>
      }

      @if (library.loading() && !isSearching()) {
        <div class="series-grid skeleton-grid" role="status" aria-label="Loading audio series">
          @for (n of skeletonItems; track n) {
            <ca-skeleton preset="rect" height="156px" />
          }
        </div>
      } @else if (library.error()) {
        <ca-error-state
          title="Could not load audio"
          [message]="library.error() ?? ''"
          (retry)="library.loadCatalog(true)"
        />
      } @else if (isSearching()) {
        <p class="status-msg" role="status">Searching audio catalog...</p>
      } @else if (displayedSeries().length === 0) {
        @if (format() === 'youtube' && !search().trim()) {
          <div class="empty-cta-wrap">
            <ca-empty-state
              icon="subscriptions"
              title="No subscribed YouTube audio series."
              description="Follow channels to see their audio series here."
            />
            <a class="follow-channels-cta" routerLink="/channels">Follow channels</a>
          </div>
        } @else {
          <ca-empty-state icon="headphones" title="No audio series found." />
        }
      } @else if (showGroupedArchive()) {
        <div class="archive-sections">
          @for (section of archiveSections(); track section.category) {
            <section class="category-section">
              <div class="section-head">
                <h2 class="section-title">{{ section.category }} ({{ section.totalCount }})</h2>
                <button
                  type="button"
                  class="see-all-btn"
                  (click)="selectCategory(section.category)"
                >
                  See All
                </button>
              </div>
              <div class="series-grid">
                @for (s of section.items; track s.id) {
                  <a
                    class="series-card"
                    [class.is-playing]="isSeriesActive(s.id)"
                    [routerLink]="['/audio/series', s.id]"
                  >
                    <div class="cover-wrap">
                      @if (cardCover(s); as img) {
                        <img class="cover" [src]="img" [alt]="s.title" loading="lazy" />
                      } @else if (s.groupIconName) {
                        <div class="cover fallback group-fallback">
                          <app-group-avatar
                            [iconName]="s.groupIconName"
                            [iconColor]="s.groupIconColor"
                            [label]="s.groupName || s.title"
                            [size]="64"
                          />
                        </div>
                      } @else {
                        <div class="cover fallback" aria-hidden="true">
                          <span class="material-symbols-rounded">headphones</span>
                        </div>
                      }
                      @if (isSeriesActive(s.id)) {
                        <span
                          class="series-playing-badge"
                          [attr.aria-label]="player.isPlaying() ? 'Now playing' : 'Paused'"
                        >
                          <span class="material-symbols-rounded filled" aria-hidden="true">
                            {{ player.isPlaying() ? 'equalizer' : 'graphic_eq' }}
                          </span>
                        </span>
                      }
                      <div class="series-scrim"></div>
                      <div class="series-meta">
                        <h3 class="series-title">{{ s.title }}</h3>
                        <p class="series-sub">
                          {{ s.trackCount }} {{ s.trackCount === 1 ? 'track' : 'tracks' }}
                          @if (s.language) {
                            · <span class="series-lang">{{ langLabel(s.language) }}</span>
                          }
                        </p>
                      </div>
                    </div>
                  </a>
                }
              </div>
            </section>
          }
        </div>
      } @else {
        <div class="series-grid">
          @for (s of displayedSeries(); track s.id) {
            <a
              class="series-card"
              [class.is-playing]="isSeriesActive(s.id)"
              [routerLink]="['/audio/series', s.id]"
            >
              <div class="cover-wrap">
                @if (cardCover(s); as img) {
                  <img class="cover" [src]="img" [alt]="s.title" loading="lazy" />
                } @else if (s.groupIconName) {
                  <div class="cover fallback group-fallback">
                    <app-group-avatar
                      [iconName]="s.groupIconName"
                      [iconColor]="s.groupIconColor"
                      [label]="s.groupName || s.title"
                      [size]="64"
                    />
                  </div>
                } @else {
                  <div class="cover fallback" aria-hidden="true">
                    <span class="material-symbols-rounded">headphones</span>
                  </div>
                }
                @if (isSeriesActive(s.id)) {
                  <span
                    class="series-playing-badge"
                    [attr.aria-label]="player.isPlaying() ? 'Now playing' : 'Paused'"
                  >
                    <span class="material-symbols-rounded filled" aria-hidden="true">
                      {{ player.isPlaying() ? 'equalizer' : 'graphic_eq' }}
                    </span>
                  </span>
                }
                <div class="series-scrim"></div>
                <div class="series-meta">
                  <h3 class="series-title">{{ s.title }}</h3>
                  <p class="series-sub">
                    {{ s.trackCount }} {{ s.trackCount === 1 ? 'track' : 'tracks' }}
                    @if (s.language) {
                      · <span class="series-lang">{{ langLabel(s.language) }}</span>
                    }
                  </p>
                </div>
              </div>
            </a>
          }
        </div>
      }

      @if (showQueue()) {
        <app-playback-queue-modal (closed)="showQueue.set(false)" />
      }
    </div>
  `,
  styles: [
    `
      .search-box {
        flex: 1 1 100%;
      }
      .audio-page {
        padding-top: 16px;
        padding-bottom: 84px;
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }

      .head-title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .queue-btn {
        position: relative;
        color: var(--on-surface);
      }

      .queue-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .queue-badge {
        position: absolute;
        top: 2px;
        right: 2px;
        min-width: 16px;
        height: 16px;
        padding: 0 var(--space-1);
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 10px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
      }

      .skeleton-grid ca-skeleton {
        border-radius: var(--radius-lg);
        overflow: hidden;
      }

      .page-head h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .header-filters {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
        max-width: 100%;
      }

      .lang-strip,
      .mode-strip,
      .sub-filter-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        min-width: 0;
        max-width: 100%;
      }

      .lang-strip::-webkit-scrollbar,
      .mode-strip::-webkit-scrollbar,
      .sub-filter-strip::-webkit-scrollbar {
        display: none;
      }

      .mode-strip {
        padding-bottom: 10px;
      }

      .sub-filter-strip {
        padding-bottom: 12px;
        margin-bottom: 8px;
      }

      .continue-card {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        margin-bottom: 18px;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .continue-card:active {
        background-color: var(--surface-variant);
      }

      .continue-cover-wrap {
        width: 56px;
        height: 56px;
        border-radius: var(--radius-md);
        overflow: hidden;
        flex-shrink: 0;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
      }

      .continue-cover {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .continue-cover-fallback {
        display: grid;
        place-items: center;
        color: var(--accent-text);
      }

      .continue-icon {
        font-size: 38px;
        color: var(--accent);
        flex-shrink: 0;
      }

      .continue-meta {
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
        min-width: 0;
        flex: 1 1 auto;
      }

      .continue-title {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .continue-label {
        font-size: var(--text-label-sm);
        font-weight: 700;
        text-transform: uppercase;
        color: var(--accent-text);
      }

      .continue-progress-track {
        height: 4px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        overflow: hidden;
        margin-top: 6px;
      }

      .continue-progress-fill {
        height: 100%;
        border-radius: inherit;
        background-color: var(--accent);
        transition: width var(--dur-fast) var(--ease-standard);
      }

      .muted {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .empty-cta-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-1);
      }

      .follow-channels-cta {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 10px var(--space-5);
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-weight: 600;
        font-size: var(--text-body-md);
        text-decoration: none;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .follow-channels-cta:active {
        background-color: var(--accent-pressed);
        transform: scale(0.98);
      }

      .archive-sections {
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
      }

      .category-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .section-title {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 700;
      }

      .see-all-btn {
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        padding: var(--space-1) var(--space-2);
        color: var(--accent-text);
        font-size: var(--text-body-sm);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .see-all-btn:active {
        background-color: var(--accent-soft);
      }

      .series-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
        gap: 18px 14px;
      }

      .series-card {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        text-decoration: none;
        border-radius: var(--radius-lg);
      }

      .series-card:focus-visible {
        outline: none;
      }

      .series-card:focus-visible .cover-wrap {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .continue-card:focus-visible,
      .see-all-btn:focus-visible,
      .follow-channels-cta:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .cover-wrap {
        position: relative;
        aspect-ratio: 1 / 1;
        border-radius: var(--radius-lg);
        overflow: hidden;
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .series-card:active .cover-wrap {
        transform: scale(0.98);
      }

      .series-scrim {
        position: absolute;
        inset: 0;
        background: linear-gradient(
          to bottom,
          transparent 40%,
          color-mix(in srgb, var(--scrim) 82%, transparent) 100%
        );
        pointer-events: none;
      }

      .series-meta {
        position: absolute;
        left: var(--space-2);
        right: var(--space-2);
        bottom: var(--space-2);
        display: flex;
        flex-direction: column;
        gap: var(--space-0-5);
        pointer-events: none;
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
        color: var(--accent-text);
      }

      .cover.group-fallback {
        font-size: 30px;
      }

      .series-title {
        margin: 0;
        font-size: var(--text-body-sm);
        font-weight: 700;
        line-height: 1.25;
        color: var(--on-scrim);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .series-sub {
        margin: 0;
        font-size: var(--text-label-sm);
        color: var(--on-scrim-muted);
      }

      .series-playing-badge {
        position: absolute;
        top: var(--space-2);
        right: var(--space-2);
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        display: grid;
        place-items: center;
        box-shadow: var(--shadow-1);
        pointer-events: none;
      }

      .series-playing-badge .material-symbols-rounded {
        font-size: 16px;
      }

      .series-card.is-playing .cover-wrap {
        border-color: var(--accent);
      }

      .status-msg {
        text-align: center;
        padding: 36px 0;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .queue-btn:hover {
          background-color: var(--surface-hover);
        }

        .continue-card:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }

        .follow-channels-cta:hover {
          background-color: var(--accent-hover);
        }

        .see-all-btn:hover {
          background-color: var(--accent-soft);
        }

        .series-card:hover .cover-wrap {
          border-color: var(--surface-border-strong);
        }

        .pill-chip:hover {
          background-color: var(--surface-hover);
        }
      }

      @media (pointer: coarse) {
        .pill-chip {
          min-height: var(--control-md);
        }

        .follow-channels-cta {
          min-height: var(--touch-min);
        }

        .see-all-btn {
          min-height: var(--control-md);
          padding-inline: var(--space-3);
        }
      }
    `,
  ],
})
export class AudioLibraryComponent implements OnInit {
  readonly library = inject(AudioLibraryService);
  readonly player = inject(AudioPlayerService);
  readonly screen = inject(ScreenClassService);
  readonly channelService = inject(ChannelService);
  private readonly videoLibrary = inject(VideoLibraryService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);
  readonly analytics = inject(WebAnalyticsService);

  readonly archiveCategories = ARCHIVE_CATEGORIES;
  readonly sortOptions = AUDIO_SORT_OPTIONS;
  readonly skeletonItems = [1, 2, 3, 4, 5, 6];

  readonly search = signal<string>('');
  readonly selectedLanguages = signal<string[]>(this.prefs.preferredLanguages());
  readonly format = signal<AudioFormat>('youtube');
  readonly sortBy = signal<AudioSortOption>('for_you');
  readonly selectedCategory = signal<string>('All');
  readonly archiveStatus = signal<ArchiveStatusFilter>('all');
  readonly songsStatus = signal<ArchiveStatusFilter>('all');
  readonly showQueue = signal<boolean>(false);

  readonly isSearching = signal<boolean>(false);
  private readonly backendSearchResults = signal<AudioSeries[] | null>(null);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchRequestSeq = 0;

  constructor() {
    effect(() => {
      this.selectedLanguages.set(this.prefs.preferredLanguages());
    });

    effect(() => {
      const q = this.search().trim();
      this.scheduleBackendSearch(q);
    });

    this.destroyRef.onDestroy(() => {
      if (this.searchTimer !== null) {
        clearTimeout(this.searchTimer);
        this.searchTimer = null;
      }
    });
  }

  readonly roundedProgress = computed(() => Math.round(this.player.progressPercent()));

  readonly quickLanguages = computed(() => {
    const counts = this.languageCounts();
    const pref = this.prefs.preferredLanguages().filter((l) => l.toLowerCase() !== 'all');
    const sel = this.selectedLanguages().filter((l) => l.toLowerCase() !== 'all');
    return Array.from(new Set([...pref, ...sel])).filter(
      (code) => (counts[code] ?? 0) > 0,
    );
  });

  readonly isAllQuickSelected = computed(() => {
    const quick = this.quickLanguages();
    const sel = new Set(this.selectedLanguages());
    return quick.length > 0 && quick.every((c) => sel.has(c));
  });

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  setFormat(fmt: AudioFormat): void {
    this.format.set(fmt);
  }

  selectCategory(category: string): void {
    this.selectedCategory.set(category);
    if (category === 'All') {
      this.archiveStatus.set('all');
    }
  }

  toggleInProgress(): void {
    this.archiveStatus.update((cur) => (cur === 'in_progress' ? 'all' : 'in_progress'));
  }

  toggleSongsInProgress(): void {
    this.songsStatus.update((cur) => (cur === 'in_progress' ? 'all' : 'in_progress'));
  }

  isSeriesActive(seriesId: string): boolean {
    return this.player.currentTrack()?.seriesId === seriesId;
  }

  selectAllQuickLanguages(): void {
    const quick = this.quickLanguages();
    this.selectedLanguages.set(quick.length > 0 ? quick : ['All']);
  }

  selectLanguageChip(code: string): void {
    const cur = this.selectedLanguages().filter((l) => l.toLowerCase() !== 'all');
    const next = cur.includes(code)
      ? cur.filter((c) => c !== code)
      : [...cur, code];
    if (next.length === 0) {
      this.selectAllQuickLanguages();
    } else {
      this.selectedLanguages.set(next);
    }
  }

  readonly languageCounts = computed(() => {
    const counts: Record<string, number> = { All: this.library.seriesList().length };
    for (const s of this.library.seriesList()) {
      const code = canonicalLanguageCode(s.language);
      counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  });

  readonly languages = computed(() => {
    const counts = this.languageCounts();
    return Object.keys(counts)
      .filter((k) => k !== 'All')
      .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  });

  private readonly subscribedChannelMatchers = computed(() => {
    const ids = this.channelService.subscribedIds();
    const idSet = new Set(ids);
    const nameSet = new Set<string>(ids.map((id) => id.trim().toLowerCase()).filter(Boolean));
    for (const ch of this.channelService.channels()) {
      if (idSet.has(ch.id) && ch.title?.trim()) {
        nameSet.add(ch.title.trim().toLowerCase());
      }
    }
    return { idSet, nameSet };
  });

  private readonly forYouChannelRanks = computed(() => {
    const ranked = rankChannels(
      this.channelService.channels(),
      this.videoLibrary.currentProfileHistory(),
      this.prefs.preferredLanguages(),
    );
    const byId = new Map<string, number>();
    const byName = new Map<string, number>();
    ranked.forEach((ch, idx) => {
      if (ch.id) byId.set(ch.id, idx);
      if (ch.title?.trim()) byName.set(ch.title.trim().toLowerCase(), idx);
    });
    return { byId, byName };
  });

  readonly displayedSeries = computed(() => {
    const q = this.search().trim().toLowerCase();
    const remoteMatches = this.backendSearchResults();
    const selLangs = this.selectedLanguages();
    const allLangs = selLangs.length === 0 || selLangs.includes('All');
    const langSet = new Set(selLangs.map((l) => l.toLowerCase()));
    const fmt = this.format();
    const selCategory = this.selectedCategory();
    const statusFilter = this.archiveStatus();
    const songsStatusFilter = this.songsStatus();
    const activeTrackSeriesId = this.player.currentTrack()?.seriesId ?? null;
    const inProgressIds = new Set(this.player.inProgressSeriesIds());
    const { idSet, nameSet } = this.subscribedChannelMatchers();

    const baseList = this.mergeSearchSources(this.library.seriesList(), remoteMatches, q);

    const filtered = baseList.filter((s) => {
      const cat = s.category.toLowerCase();
      const isSong = cat === 'songs';
      const isYouTube = cat === 'youtube';

      if (fmt === 'youtube' && !isYouTube) return false;
      if (fmt === 'songs' && !isSong) return false;
      if (fmt === 'archive' && (isSong || isYouTube)) return false;

      if (fmt === 'youtube') {
        const matchesId = Boolean(s.channelId && idSet.has(s.channelId));
        const matchesName = Boolean(
          s.channelName && nameSet.has(s.channelName.trim().toLowerCase()),
        );
        if (!matchesId && !matchesName) return false;
      }

      if (fmt === 'archive') {
        if (selCategory !== 'All' && cat !== selCategory.toLowerCase()) {
          return false;
        }
        if (statusFilter === 'in_progress' && s.id !== activeTrackSeriesId) {
          return false;
        }
      }

      if (fmt === 'songs' && songsStatusFilter === 'in_progress') {
        const hasSavedTrack = (s.tracks ?? []).some(
          (t) => this.player.getSavedPosition(t.id) > 0,
        );
        if (
          s.id !== activeTrackSeriesId &&
          !inProgressIds.has(s.id) &&
          !hasSavedTrack
        ) {
          return false;
        }
      }

      if (
        !allLangs &&
        s.language &&
        !langSet.has(canonicalLanguageCode(s.language).toLowerCase())
      ) {
        return false;
      }

      if (q) {
        const localMatch =
          s.title.toLowerCase().includes(q) ||
          s.speaker.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          (s.tracks ?? []).some(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.speaker.toLowerCase().includes(q),
          );
        const remoteMatch = remoteMatches?.some((r) => r.id === s.id) ?? false;
        if (!localMatch && !remoteMatch) return false;
      }

      return true;
    });

    if (fmt === 'youtube') {
      return this.sortYouTubeSeries(filtered);
    }
    return filtered;
  });

  readonly showGroupedArchive = computed(
    () =>
      this.format() === 'archive' &&
      this.selectedCategory() === 'All' &&
      this.archiveStatus() === 'all' &&
      !this.search().trim(),
  );

  readonly archiveSections = computed<ArchiveCategorySection[]>(() => {
    if (!this.showGroupedArchive()) return [];
    const grouped = new Map<string, AudioSeries[]>();
    for (const cat of ARCHIVE_CATEGORIES) {
      grouped.set(cat.toLowerCase(), []);
    }
    const labelByKey = new Map<string, string>(
      ARCHIVE_CATEGORIES.map((cat) => [cat.toLowerCase(), cat]),
    );

    for (const s of this.displayedSeries()) {
      const key = s.category.trim().toLowerCase();
      if (!grouped.has(key)) {
        grouped.set(key, []);
        labelByKey.set(key, s.category);
      }
      grouped.get(key)!.push(s);
    }

    const sections: ArchiveCategorySection[] = [];
    for (const [key, items] of grouped.entries()) {
      if (items.length === 0) continue;
      sections.push({
        category: labelByKey.get(key) ?? key,
        items: items.slice(0, CATEGORY_PREVIEW_LIMIT),
        totalCount: items.length,
      });
    }
    return sections;
  });

  ngOnInit(): void {
    void this.library.loadCatalog();
    const unregister = this.headerSearch.register({
      placeholder: 'Search audio series, tracks, or speakers...',
      onChange: (q) => this.search.set(q),
    });
    this.destroyRef.onDestroy(unregister);
  }

  toggleContinuePlay(track: { id: string; seriesId: string }): void {
    if (!this.player.isPlaying()) {
      this.analytics.trackFeatureAction('audio_sermons', 'audio_play', {
        trackId: track.id,
        seriesId: track.seriesId,
      });
    }
    this.player.togglePlay();
  }

  continueCover(track: AudioTrack): string | undefined {
    return track.coverUrl || track.thumbnailUrl || undefined;
  }

  cardCover(s: { category: string; channelThumbnail?: string; coverUrl?: string }): string | undefined {
    if (s.category.toLowerCase() === 'youtube' && s.channelThumbnail) {
      return s.channelThumbnail;
    }
    return s.coverUrl;
  }

  formatLabel(fmt: string): string {
    switch (fmt) {
      case 'youtube':
        return 'YouTube';
      case 'songs':
        return 'Songs';
      default:
        return 'Archive';
    }
  }

  private scheduleBackendSearch(q: string): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const seq = ++this.searchRequestSeq;
    if (!q) {
      this.backendSearchResults.set(null);
      this.isSearching.set(false);
      return;
    }

    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      this.isSearching.set(true);
      void this.library
        .searchCatalog(q)
        .then((results) => {
          if (seq !== this.searchRequestSeq) return;
          this.backendSearchResults.set(results);
        })
        .catch(() => {
          if (seq !== this.searchRequestSeq) return;
          this.backendSearchResults.set([]);
        })
        .finally(() => {
          if (seq === this.searchRequestSeq) {
            this.isSearching.set(false);
          }
        });
    }, SEARCH_DEBOUNCE_MS);
  }

  private mergeSearchSources(
    catalog: AudioSeries[],
    remote: AudioSeries[] | null,
    q: string,
  ): AudioSeries[] {
    if (!q || !remote || remote.length === 0) return catalog;
    const byId = new Map<string, AudioSeries>();
    for (const s of catalog) {
      byId.set(s.id, s);
    }
    for (const s of remote) {
      const existing = byId.get(s.id);
      if (existing) {
        if ((s.tracks?.length ?? 0) > 0 && (existing.tracks?.length ?? 0) === 0) {
          byId.set(s.id, { ...existing, tracks: s.tracks });
        }
      } else {
        byId.set(s.id, s);
      }
    }
    return Array.from(byId.values());
  }

  private sortYouTubeSeries(list: AudioSeries[]): AudioSeries[] {
    const mode = this.sortBy();
    const copy = [...list];
    switch (mode) {
      case 'most_tracks':
        return copy.sort(
          (a, b) =>
            (b.trackCount ?? 0) - (a.trackCount ?? 0) ||
            a.title.localeCompare(b.title),
        );
      case 'newest':
        return copy.sort((a, b) => {
          const da = a.latestPublishedAt ? Date.parse(a.latestPublishedAt) || 0 : 0;
          const db = b.latestPublishedAt ? Date.parse(b.latestPublishedAt) || 0 : 0;
          return db - da || a.title.localeCompare(b.title);
        });
      case 'az':
        return copy.sort((a, b) => a.title.localeCompare(b.title));
      case 'for_you':
      default: {
        const { byId, byName } = this.forYouChannelRanks();
        const rankOf = (s: AudioSeries) => {
          if (s.channelId && byId.has(s.channelId)) return byId.get(s.channelId)!;
          const nameKey = s.channelName?.trim().toLowerCase();
          if (nameKey && byName.has(nameKey)) return byName.get(nameKey)!;
          return Number.MAX_SAFE_INTEGER;
        };
        return copy.sort(
          (a, b) =>
            rankOf(a) - rankOf(b) ||
            (b.trackCount ?? 0) - (a.trackCount ?? 0) ||
            a.title.localeCompare(b.title),
        );
      }
    }
  }
}
