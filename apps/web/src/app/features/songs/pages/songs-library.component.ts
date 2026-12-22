import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { LibraryPageLanguages } from '../../../core/services/library-page-languages';
import { LibraryLanguageChipsComponent } from '../../../shared/ui/library-language-chips.component';
import { languageMetaFromCode } from '../../../shared/ui/language-meta';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { SongsService } from '../services/songs.service';

@Component({
  selector: 'app-songs-library',
  standalone: true,
  imports: [RouterLink, SearchInputComponent, LibraryLanguageChipsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-width-box songs-page">
      <header class="page-head">
        <div class="title-col">
          <div class="title-row">
            <h1 class="font-display">Songbook</h1>
            <span class="type-pill">Lyrics</span>
          </div>
          <p class="subtitle">{{ subtitleLabel() }}</p>
        </div>

        <div class="header-filters">
          <button
            type="button"
            class="icon-btn"
            aria-label="Refresh songs"
            title="Refresh songs"
            [disabled]="songsService.loading()"
            (click)="songsService.loadCatalog(true)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
          </button>
        </div>
      </header>

      @if (screen.isCompact()) {
        <div class="compact-search-wrap">
          <app-search-input
            placeholder="Search songs, lyrics, authors..."
            [value]="query()"
            (valueChange)="onSearchChange($event)"
          />
        </div>
      }

      <div class="lang-chips-wrap">
        <app-library-language-chips [languages]="pageLanguages" />
      </div>

      @if (searchingFullCatalog()) {
        <p class="search-hint" role="status" aria-live="polite">
          Loading full lyrics for search…
        </p>
      }

      @if (songsService.loading() && songsService.songs().length === 0) {
        <div class="songs-grid" role="status" aria-busy="true" aria-label="Loading songs">
          @for (_ of skeletons; track $index) {
            <div class="song-card skeleton-card" aria-hidden="true">
              <div class="sk-icon"></div>
              <div class="sk-lines">
                <div class="sk-line wide"></div>
                <div class="sk-line narrow"></div>
              </div>
            </div>
          }
        </div>
      } @else if (songsService.error()) {
        <div class="state-card ca-text-swap" role="alert">
          <span class="material-symbols-rounded state-ico" aria-hidden="true">error_outline</span>
          <h3>Unable to load songs</h3>
          <p class="muted">{{ songsService.error() }}</p>
          <button type="button" class="pill-chip active" (click)="songsService.loadCatalog(true)">
            Retry
          </button>
        </div>
      } @else if (filteredSongs().length === 0) {
        <div class="state-card ca-text-swap" role="status" aria-live="polite">
          <span class="material-symbols-rounded state-ico" aria-hidden="true">music_off</span>
          @if (query().trim().length > 0) {
            <h3>No songs found for "{{ query().trim() }}".</h3>
          } @else {
            <h3>No matching songs</h3>
          }
          <p class="muted">Try adjusting your search or language filter.</p>
          <button type="button" class="pill-chip active" (click)="resetFilters()">
            Reset Filters
          </button>
        </div>
      } @else {
        <div class="songs-grid">
          @for (song of visibleSongs(); track song.id) {
            <a
              class="song-card ca-stagger-item ca-interactive-card"
              [style.--stagger-i]="$index < 8 ? $index : 7"
              [routerLink]="['/song', song.id]"
              (click)="analytics.trackFeatureAction('songs', 'song_play', { songId: song.id })"
            >
              <div class="song-icon-box" aria-hidden="true">
                <span class="material-symbols-rounded">lyrics</span>
              </div>
              <div class="song-meta">
                <strong class="song-title">{{ song.title }}</strong>
                @if (song.titleRoman) {
                  <span class="song-roman">{{ song.titleRoman }}</span>
                }
                <div class="song-sub">{{ songMetaLine(song) }}</div>
              </div>
              <span class="material-symbols-rounded chevron" aria-hidden="true">chevron_right</span>
            </a>
          }
        </div>

        @if (filteredSongs().length > visibleLimit()) {
          <div class="load-more-wrap">
            <button
              type="button"
              class="pill-chip"
              (click)="visibleLimit.set(visibleLimit() + 60)"
            >
              Show more ({{ filteredSongs().length - visibleLimit() }} remaining)
            </button>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .songs-page {
        padding-top: 16px;
        padding-bottom: 32px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .page-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .title-col {
        min-width: 0;
        max-width: 100%;
      }

      .title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .page-head h1 {
        margin: 0;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: -0.3px;
      }

      .type-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 12px;
        font-weight: 600;
      }

      .subtitle {
        margin: 3px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .header-filters {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
        max-width: 100%;
      }

      .lang-chips-wrap {
        margin: 0 -16px;
      }

      .compact-search-wrap {
        width: 100%;
      }

      .search-hint {
        margin: -6px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .songs-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
        gap: 12px;
      }

      .song-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        text-decoration: none;
        min-width: 0;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          transform var(--dur-fast) var(--ease-standard);
      }

      .song-card:active {
        background-color: var(--surface-variant);
        border-color: var(--accent);
      }

      .song-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .song-card:hover {
          border-color: var(--accent);
          background-color: var(--surface-elevated);
        }
      }

      @media (pointer: coarse) {
        .pill-chip {
          min-height: 44px;
        }
      }

      .song-icon-box {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .song-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .song-title {
        font-size: 14px;
        font-weight: 600;
        line-height: 1.35;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .song-roman,
      .song-sub {
        font-size: 13px;
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .chevron {
        color: var(--on-surface-muted);
        font-size: 20px;
        flex-shrink: 0;
      }

      .state-card {
        max-width: 420px;
        margin: 24px auto;
        padding: 24px;
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }

      .state-ico {
        font-size: 36px;
        color: var(--on-surface-muted);
      }

      .state-card h3 {
        margin: 0;
        font-size: 16px;
      }

      .muted {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .load-more-wrap {
        display: flex;
        justify-content: center;
        padding-top: 8px;
      }

      .skeleton-card {
        pointer-events: none;
      }

      .sk-icon {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
      }

      .sk-lines {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .sk-line {
        height: 12px;
        border-radius: 6px;
        background-color: var(--surface-variant);
      }

      .sk-line.wide {
        width: 72%;
      }

      .sk-line.narrow {
        width: 44%;
      }
    `,
  ],
})
export class SongsLibraryComponent implements OnInit {
  readonly songsService = inject(SongsService);
  readonly screen = inject(ScreenClassService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);
  readonly analytics = inject(WebAnalyticsService);

  readonly query = signal('');
  readonly pageLanguages = new LibraryPageLanguages(
    this.prefs.preferredLanguages,
    computed(() => this.songsService.songs().map((s) => s.language ?? 'en')),
  );
  readonly visibleLimit = signal(60);
  readonly searchingFullCatalog = signal(false);
  readonly skeletons = Array.from({ length: 8 });

  constructor() {
    effect(() => {
      this.query();
      this.pageLanguages.effective();
      untracked(() => this.visibleLimit.set(60));
    });
  }

  readonly filteredSongs = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.songsService.songs().filter((song) => {
      if (!this.pageLanguages.matches(song.language)) {
        return false;
      }
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        (song.titleRoman ?? '').toLowerCase().includes(q) ||
        (song.author ?? '').toLowerCase().includes(q) ||
        (song.collection ?? '').toLowerCase().includes(q) ||
        song.verses.some((v) => v.toLowerCase().includes(q)) ||
        song.versesRoman.some((v) => v.toLowerCase().includes(q))
      );
    });
  });

  readonly visibleSongs = computed(() =>
    this.filteredSongs().slice(0, this.visibleLimit()),
  );

  readonly subtitleLabel = computed(() => {
    const count = this.filteredSongs().length;
    const noun = count === 1 ? 'song' : 'songs';
    const sel = this.pageLanguages.effective();
    if (this.pageLanguages.isAll()) {
      return `${count} ${noun} • All Languages`;
    }
    if (sel.length === 1) {
      return `${count} ${noun} • ${this.langLabel(sel[0])}`;
    }
    return `${count} ${noun} • ${sel.length} Languages`;
  });

  ngOnInit(): void {
    void this.songsService.loadCatalog();
    const unregister = this.headerSearch.register({
      placeholder: 'Search songs, lyrics, authors...',
      onChange: (q) => this.onSearchChange(q),
    });
    this.destroyRef.onDestroy(unregister);
  }

  onSearchChange(val: string): void {
    this.query.set(val);
    this.visibleLimit.set(60);
    if (val.trim().length > 0) {
      this.searchingFullCatalog.set(true);
      void this.songsService.ensureFullCatalogForSearch().finally(() => {
        this.searchingFullCatalog.set(false);
      });
    }
  }

  resetFilters(): void {
    this.query.set('');
    this.pageLanguages.clear();
    this.visibleLimit.set(60);
  }

  langLabel(code: string): string {
    return languageMetaFromCode(code).englishName;
  }

  songMetaLine(song: { language: string; collection?: string; author?: string }): string {
    const parts = [this.langLabel(song.language)];
    if (song.collection?.trim()) parts.push(song.collection.trim());
    if (song.author?.trim()) parts.push(song.author.trim());
    return parts.join(' · ');
  }
}
