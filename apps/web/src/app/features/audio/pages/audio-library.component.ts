import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaErrorStateComponent } from '../../../shared/ui/feedback/ca-error-state.component';
import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { WebAnalyticsService } from '../../../core/analytics/web-analytics.service';
import { ScreenClassService } from '../../../core/layout/screen-class.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { HeaderSearchService } from '../../../core/services/header-search.service';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { AudioLibraryService } from '../services/audio-library.service';
import { AudioPlayerService } from '../services/audio-player.service';

@Component({
  selector: 'app-audio-library',
  standalone: true,
  imports: [CaEmptyStateComponent, CaErrorStateComponent, FormsModule, RouterLink, LanguageDropdownComponent],
  template: `
    <div class="audio-page max-width-box">
      <header class="page-head">
        <div class="head-title-row">
          <h1 class="font-display">Audio Library</h1>
          <a
            class="icon-btn"
            [routerLink]="auth.isAdmin() ? '/curated-videos' : '/submit-video'"
            [queryParams]="{ kind: format() === 'songs' ? 'SONG' : 'VIDEO' }"
            [attr.aria-label]="auth.isAdmin() ? 'Add' : 'New'"
            [title]="auth.isAdmin() ? 'Add' : 'New'"
          >
            <span class="material-symbols-rounded">add</span>
          </a>
          <button
            type="button"
            class="icon-btn"
            title="Refresh Library"
            (click)="library.loadCatalog(true)"
          >
            <span class="material-symbols-rounded">refresh</span>
          </button>
        </div>

        <div class="header-filters">
          @if (screen.isCompact()) {
            <div class="search-box">
              <span class="material-symbols-rounded">search</span>
              <input
                type="search"
                placeholder="Search series or speakers..."
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
              />
            </div>
          }
          <div class="lang-strip">
            <button
              type="button"
              class="pill-chip"
              [class.active]="isAllQuickSelected()"
              (click)="selectAllQuickLanguages()"
            >
              All
            </button>
            @for (code of quickLanguages(); track code) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="selectedLanguages().includes(code)"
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

      <div class="mode-strip">
        @for (fmt of ['youtube', 'archive', 'songs']; track fmt) {
          <button
            type="button"
            class="pill-chip"
            [class.active]="format() === fmt"
            (click)="format.set($any(fmt))"
          >
            {{ formatLabel(fmt) }}
          </button>
        }
      </div>

      @if (player.currentTrack(); as last) {
        <div class="continue-card" (click)="toggleContinuePlay(last)">
          <span class="material-symbols-rounded filled continue-icon">
            {{ player.isPlaying() ? 'pause_circle' : 'play_circle' }}
          </span>
          <div class="continue-meta">
            <span class="continue-label">Continue Listening</span>
            <strong>{{ last.title }}</strong>
            <span class="muted">{{ last.speaker }} · {{ last.seriesTitle }}</span>
          </div>
        </div>
      }

      @if (library.loading()) {
        <p class="status-msg" role="status">Loading audio series...</p>
      } @else if (library.error()) {
        <ca-error-state title="Could not load audio" [message]="library.error() ?? ''" (retry)="library.loadCatalog(true)" />
      } @else if (displayedSeries().length === 0) {
        <ca-empty-state icon="headphones" title="No audio series found." />
      } @else {
        <div class="series-grid">
          @for (s of displayedSeries(); track s.id) {
            <a class="series-card" [routerLink]="['/audio/series', s.id]">
              <div class="cover-wrap">
                @if (cardCover(s); as img) {
                  <img class="cover" [src]="img" [alt]="s.title" loading="lazy" />
                } @else {
                  <div class="cover fallback">
                    <span class="material-symbols-rounded">headphones</span>
                  </div>
                }
                <div class="series-scrim"></div>
                <div class="series-meta">
                  <h3 class="series-title">{{ s.title }}</h3>
                  <p class="series-sub">{{ s.trackCount }} tracks</p>
                </div>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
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
        align-items: center;
        gap: 8px;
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

      .lang-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        min-width: 0;
        max-width: 100%;
      }

      .lang-strip::-webkit-scrollbar {
        display: none;
      }

      .search-box {
        flex: 1;
        min-width: 200px;
        display: flex;
        align-items: center;
        gap: 8px;
        height: 42px;
        padding: 0 12px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
      }

      .search-box input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
      }

      .lang-select {
        height: 42px;
        padding: 0 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
      }

      .mode-strip {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding-bottom: 12px;
        margin-bottom: 12px;
      }

      .continue-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        margin-bottom: 18px;
        cursor: pointer;
      }

      .continue-icon {
        font-size: 40px;
        color: var(--accent);
      }

      .continue-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .continue-label {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        color: var(--accent);
      }

      .muted {
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .series-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
        gap: 18px 14px;
      }

      .series-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .cover-wrap {
        position: relative;
        aspect-ratio: 1 / 1;
        border-radius: 14px;
        overflow: hidden;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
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
        left: 8px;
        right: 8px;
        bottom: 8px;
        display: flex;
        flex-direction: column;
        gap: 2px;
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
        color: var(--accent);
      }

      .series-title {
        margin: 0;
        font-size: 13px;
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
        font-size: 11px;
        color: var(--on-scrim-muted);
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
  readonly auth = inject(AuthService);
  readonly library = inject(AudioLibraryService);
  readonly player = inject(AudioPlayerService);
  readonly screen = inject(ScreenClassService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly headerSearch = inject(HeaderSearchService);
  private readonly destroyRef = inject(DestroyRef);
  readonly analytics = inject(WebAnalyticsService);

  readonly search = signal<string>('');
  readonly selectedLanguages = signal<string[]>(this.prefs.preferredLanguages());
  readonly format = signal<'youtube' | 'archive' | 'songs'>('youtube');

  constructor() {
    effect(() => {
      this.selectedLanguages.set(this.prefs.preferredLanguages());
    });
  }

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

  readonly displayedSeries = computed(() => {
    const q = this.search().trim().toLowerCase();
    const selLangs = this.selectedLanguages();
    const allLangs = selLangs.length === 0 || selLangs.includes('All');
    const langSet = new Set(selLangs.map((l) => l.toLowerCase()));
    const fmt = this.format();
    return this.library.seriesList().filter((s) => {
      const cat = s.category.toLowerCase();
      const isSong = cat === 'songs';
      const isYouTube = cat === 'youtube';
      if (fmt === 'youtube' && !isYouTube) return false;
      if (fmt === 'songs' && !isSong) return false;
      if (fmt === 'archive' && (isSong || isYouTube)) return false;
      if (!allLangs && s.language && !langSet.has(canonicalLanguageCode(s.language).toLowerCase())) {
        return false;
      }
      if (
        q &&
        !s.title.toLowerCase().includes(q) &&
        !s.speaker.toLowerCase().includes(q) &&
        !s.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  });

  ngOnInit(): void {
    void this.library.loadCatalog();
    const unregister = this.headerSearch.register({
      placeholder: 'Search audio series or speakers...',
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
}
