import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import { SUPPORTED_LANGUAGES, languageMetaFromCode } from '../../../shared/ui/language-meta';
import { ArticlesService } from '../../articles/services/articles.service';
import { BookCardComponent } from '../../books/components/book-card.component';
import { BooksService } from '../../books/services/books.service';
import { SongsService } from '../../songs/services/songs.service';

@Component({
  selector: 'app-library-hub',
  standalone: true,
  imports: [RouterLink, LanguageDropdownComponent, BookCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-width-box library-page max-width-box--standard">
      <header class="page-head">
        <div>
          <h1 class="font-display">Library</h1>
          <p class="subtitle">Books • Articles • Songbook</p>
        </div>
        <div class="header-actions">
          @if (availableLanguages().length > 0) {
            <app-language-dropdown
              [selectedLanguages]="selectedLanguages()"
              [availableLanguages]="availableLanguages()"
              [itemCounts]="languageCounts()"
              itemNoun="items"
              headerTitle="Library Languages"
              (languagesChange)="onLanguagesChange($event)"
            />
          }
          <button
            type="button"
            class="icon-btn"
            aria-label="Refresh library"
            title="Refresh library"
            (click)="refresh()"
          >
            <span class="material-symbols-rounded">refresh</span>
          </button>
        </div>
      </header>

      @if (availableLanguages().length > 1) {
        <div class="lang-strip" role="group" aria-label="Library languages">
          <button
            type="button"
            class="pill-chip"
            [class.active]="isAllSelected()"
            [attr.aria-pressed]="isAllSelected()"
            (click)="selectAllLanguages()"
          >
            All
          </button>
          @for (code of availableLanguages(); track code) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="!isAllSelected() && isLanguageSelected(code)"
              [attr.aria-pressed]="!isAllSelected() && isLanguageSelected(code)"
              (click)="selectLanguageChip(code)"
            >
              {{ langName(code) }}
            </button>
          }
        </div>
      }

      @if (continueReading(); as hero) {
        <section class="continue-hero" aria-label="Continue reading">
          <a class="continue-cover" [routerLink]="hero.resumeRoute" aria-hidden="true" tabindex="-1">
            @if (hero.coverUrl) {
              <img
                [src]="hero.coverUrl"
                [alt]="hero.title"
                loading="lazy"
                (error)="onHeroCoverError($event, hero.coverUrls)"
              />
            } @else {
              <span class="material-symbols-rounded cover-fallback-ico">menu_book</span>
            }
          </a>
          <div class="continue-body">
            <div class="continue-kicker-row">
              <span class="continue-kicker">Continue Reading</span>
              @if (hero.langLabel) {
                <span class="lang-badge">{{ hero.langLabel }}</span>
              }
            </div>
            <h2 class="continue-title">{{ hero.title }}</h2>
            <p class="continue-progress-label">
              Chapter {{ hero.chapterIndex }} of {{ hero.totalChapters }}
            </p>
            <div
              class="progress-track"
              role="progressbar"
              [attr.aria-valuenow]="hero.progressPercent"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-label]="'Reading progress for ' + hero.title"
            >
              <div class="progress-fill" [style.width.%]="hero.progressPercent"></div>
            </div>
          </div>
          <a class="resume-btn" [routerLink]="hero.resumeRoute">
            <span>Resume</span>
          </a>
        </section>
      }

      @if (allCatalogsFailed()) {
        <div class="state-card error-card" role="alert">
          <span class="material-symbols-rounded state-ico error-ico">error_outline</span>
          <p class="muted">Unable to load library catalogs. Please check your connection and try again.</p>
          <button type="button" class="pill-chip active" (click)="refresh()">
            Retry
          </button>
        </div>
      } @else if (!hasAnyContent() && isLoading()) {
        <div class="kpi-grid" aria-hidden="true">
          @for (_ of [1, 2, 3]; track $index) {
            <div class="sk-kpi-card"></div>
          }
        </div>
        <div class="shelf-skeletons" aria-hidden="true">
          @for (_ of [1, 2, 3]; track $index) {
            <div class="sk-row">
              <div class="sk-title"></div>
              <div class="sk-cards">
                @for (__ of [1, 2, 3, 4]; track $index) {
                  <div class="sk-card"></div>
                }
              </div>
            </div>
          }
        </div>
      } @else {
        <section class="kpi-grid" aria-label="Library overview">
          <a class="kpi-card" routerLink="/books">
            <div class="kpi-top">
              <span class="kpi-icon-box">
                <span class="material-symbols-rounded">collections_bookmark</span>
              </span>
              @if (inProgressBooksCount() > 0) {
                <span class="status-badge">{{ inProgressBooksCount() }} Active</span>
              }
            </div>
            <div class="kpi-main">
              <h2 class="kpi-title">Books</h2>
              <p class="kpi-subtitle">
                {{ filteredBooks().length }} {{ filteredBooks().length === 1 ? 'Book' : 'Books' }}@if (inProgressBooksCount() > 0) { · {{ inProgressBooksCount() }} In Progress }
              </p>
              <p class="kpi-highlight">
                {{ filteredBooks()[0]?.title || 'Explore the Books catalog' }}
              </p>
            </div>
            <div class="kpi-footer">
              <span class="kpi-tag">{{ filteredBooks().length > 0 ? 'Offline & Reader' : 'Catalog' }}</span>
              <span class="material-symbols-rounded chevron">chevron_right</span>
            </div>
          </a>

          <a class="kpi-card" routerLink="/articles">
            <div class="kpi-top">
              <span class="kpi-icon-box">
                <span class="material-symbols-rounded">article</span>
              </span>
            </div>
            <div class="kpi-main">
              <h2 class="kpi-title">Articles</h2>
              <p class="kpi-subtitle">
                {{ filteredArticles().length }} {{ filteredArticles().length === 1 ? 'Article' : 'Articles' }}
              </p>
              <p class="kpi-highlight">
                {{ filteredArticles()[0]?.title || 'No articles for the selected language' }}
              </p>
            </div>
            <div class="kpi-footer">
              <span class="kpi-tag">Word for the Week</span>
              <span class="material-symbols-rounded chevron">chevron_right</span>
            </div>
          </a>

          <a class="kpi-card" routerLink="/songs">
            <div class="kpi-top">
              <span class="kpi-icon-box">
                <span class="material-symbols-rounded">lyrics</span>
              </span>
            </div>
            <div class="kpi-main">
              <h2 class="kpi-title">Songbook</h2>
              <p class="kpi-subtitle">
                {{ filteredSongs().length }} {{ filteredSongs().length === 1 ? 'Song' : 'Songs' }}
              </p>
              <p class="kpi-highlight">
                {{ filteredSongs()[0]?.title || 'No songs for the selected language' }}
              </p>
            </div>
            <div class="kpi-footer">
              <span class="kpi-tag">Lyrics</span>
              <span class="material-symbols-rounded chevron">chevron_right</span>
            </div>
          </a>
        </section>

        @if (!hasAnyContent()) {
          <div class="state-card">
            <span class="material-symbols-rounded state-ico">search_off</span>
            <p class="muted">No library content found for the selected language.</p>
          </div>
        } @else {
          @if (shelfBooks().length > 0) {
            <section class="shelf-section">
              <div class="section-head">
                <div class="section-title">
                  <span class="material-symbols-rounded sec-ico">collections_bookmark</span>
                  <h2>Books</h2>
                </div>
                <a class="see-all-link" routerLink="/books">
                  <span>See all</span>
                  <span class="material-symbols-rounded">chevron_right</span>
                </a>
              </div>
              <div class="books-shelf">
                @for (book of shelfBooks(); track book.id) {
                  <div class="book-shelf-item">
                    <app-book-card
                      [book]="book"
                      [progress]="booksService.progressMap()[book.id]"
                    />
                  </div>
                }
              </div>
            </section>
          }

          @if (shelfSongs().length > 0) {
            <section class="shelf-section">
              <div class="section-head">
                <div class="section-title">
                  <span class="material-symbols-rounded sec-ico">music_note</span>
                  <h2>Songs</h2>
                </div>
                <a class="see-all-link" routerLink="/songs">
                  <span>See all</span>
                  <span class="material-symbols-rounded">chevron_right</span>
                </a>
              </div>
              <div class="songs-shelf">
                @for (song of shelfSongs(); track song.id) {
                  <a class="song-shelf-card" [routerLink]="['/song', song.id]">
                    <div class="song-ico-box">
                      <span class="material-symbols-rounded">music_note</span>
                    </div>
                    <div class="song-shelf-meta">
                      <strong>{{ song.title }}</strong>
                      @if (song.titleRoman || song.author || song.collection) {
                        <span>{{ song.titleRoman || song.collection || song.author }}</span>
                      }
                    </div>
                  </a>
                }
              </div>
            </section>
          }

          @if (shelfArticles().length > 0) {
            <section class="shelf-section">
              <div class="section-head">
                <div class="section-title">
                  <span class="material-symbols-rounded sec-ico">article</span>
                  <h2>Articles</h2>
                </div>
                <a class="see-all-link" routerLink="/articles">
                  <span>See all</span>
                  <span class="material-symbols-rounded">chevron_right</span>
                </a>
              </div>
              <div class="articles-shelf">
                @for (entry of shelfArticles(); track entry.id + ':' + entry.lang) {
                  <a
                    class="article-row-card"
                    [routerLink]="['/article', entry.id]"
                    [queryParams]="{ lang: entry.lang }"
                  >
                    <div class="article-ico-box">
                      <span class="material-symbols-rounded">menu_book</span>
                    </div>
                    <div class="article-row-meta">
                      <strong>{{ entry.title }}</strong>
                      <span>{{ entry.date }}</span>
                    </div>
                    <span class="material-symbols-rounded chevron">chevron_right</span>
                  </a>
                }
              </div>
            </section>
          }
        }
      }
    </div>
  `,
  styles: [
    `
      .library-page {
        padding-top: 12px;
        padding-bottom: 40px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
      }

      .header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .page-head h1 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
      }

      .subtitle {
        margin: 2px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .lang-strip {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .continue-hero {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 16px;
        border-radius: 16px;
        background: linear-gradient(90deg, var(--surface-elevated), var(--surface-variant));
        border: 1px solid var(--surface-border);
      }

      .continue-cover {
        width: 52px;
        height: 74px;
        border-radius: 10px;
        overflow: hidden;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        color: var(--accent-text);
        text-decoration: none;
      }

      .continue-cover img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .cover-fallback-ico {
        font-size: 26px;
      }

      .continue-body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .continue-kicker-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .continue-kicker {
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .lang-badge {
        padding: 1px 6px;
        border-radius: 4px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        font-size: 10px;
        font-weight: 600;
        color: var(--on-surface-muted);
        text-transform: uppercase;
      }

      .continue-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        color: var(--on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .continue-progress-label {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .progress-track {
        height: 6px;
        border-radius: 4px;
        background-color: var(--surface);
        overflow: hidden;
        margin-top: 4px;
      }

      .progress-fill {
        height: 100%;
        background-color: var(--accent);
        border-radius: 4px;
        transition: width 200ms ease;
      }

      .resume-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 36px;
        padding: 0 16px;
        border-radius: 10px;
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 13px;
        font-weight: 600;
        text-decoration: none;
        flex-shrink: 0;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .resume-btn:hover {
          background-color: var(--accent-hover);
        }
      }

      .resume-btn:active {
        background-color: var(--accent-pressed);
      }

      .resume-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .kpi-grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 12px;
      }

      @media (min-width: 600px) {
        .kpi-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (min-width: 960px) {
        .kpi-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
      }

      .kpi-card {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        border-radius: var(--radius-lg);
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

      @media (hover: hover) {
        .kpi-card:hover {
          border-color: var(--accent);
          background-color: var(--surface-elevated);
        }
      }

      .kpi-card:active {
        transform: scale(0.985);
      }

      .kpi-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .kpi-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .kpi-icon-box {
        width: 44px;
        height: 44px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .status-badge {
        padding: 3px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        border: 1px solid color-mix(in srgb, var(--accent) 24%, transparent);
        color: var(--accent-text);
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
      }

      .kpi-main {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }

      .kpi-title {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .kpi-subtitle {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
      }

      .kpi-highlight {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .kpi-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: auto;
        padding-top: 10px;
        border-top: 1px solid var(--surface-border);
      }

      .kpi-tag {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface-muted);
        font-size: 11px;
        font-weight: 600;
      }

      .shelf-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .section-title {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .sec-ico {
        font-size: 20px;
        color: var(--accent-text);
      }

      .section-title h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
      }

      .see-all-link {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
        border-radius: var(--radius-sm);
        padding: 2px 4px;
        text-decoration: none;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .see-all-link:hover {
          background-color: var(--accent-soft);
        }
      }

      .see-all-link:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .see-all-link .material-symbols-rounded {
        font-size: 18px;
      }

      .books-shelf {
        display: flex;
        gap: 12px;
        overflow-x: auto;
        max-width: 100%;
        min-width: 0;
        padding-bottom: 6px;
        scrollbar-width: thin;
      }

      .book-shelf-item {
        width: 126px;
        flex-shrink: 0;
      }

      .songs-shelf {
        display: flex;
        gap: 10px;
        overflow-x: auto;
        max-width: 100%;
        min-width: 0;
        padding-bottom: 6px;
        scrollbar-width: thin;
      }

      .song-shelf-card {
        width: 220px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        text-decoration: none;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .song-shelf-card:hover {
          border-color: var(--accent);
          background-color: var(--surface-elevated);
        }
      }

      .song-shelf-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .song-ico-box,
      .article-ico-box {
        width: 40px;
        height: 40px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .song-shelf-meta,
      .article-row-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .song-shelf-meta strong,
      .article-row-meta strong {
        font-size: 14px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .song-shelf-meta span,
      .article-row-meta span {
        font-size: 12px;
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .articles-shelf {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
        gap: 10px;
      }

      .article-row-card {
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
          background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .article-row-card:hover {
          border-color: var(--accent);
          background-color: var(--surface-elevated);
        }
      }

      .article-row-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .chevron {
        color: var(--on-surface-muted);
        font-size: 20px;
        flex-shrink: 0;
      }

      .state-card {
        max-width: 440px;
        margin: 24px auto;
        padding: 24px;
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .state-ico {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .error-ico {
        color: var(--error);
      }

      .muted {
        margin: 0;
        font-size: 14px;
        color: var(--on-surface-muted);
      }

      .sk-kpi-card {
        height: 152px;
        border-radius: 16px;
        background-color: var(--surface-variant);
      }

      .shelf-skeletons {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .sk-row {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sk-title {
        width: 120px;
        height: 18px;
        border-radius: 6px;
        background-color: var(--surface-variant);
      }

      .sk-cards {
        display: flex;
        gap: 12px;
        overflow: hidden;
      }

      .sk-card {
        width: 126px;
        height: 180px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        flex-shrink: 0;
      }

      @media (max-width: 480px) {
        .continue-hero {
          flex-wrap: wrap;
        }

        .resume-btn {
          width: 100%;
        }
      }
    `,
  ],
})
export class LibraryHubComponent implements OnInit {
  readonly booksService = inject(BooksService);
  readonly songsService = inject(SongsService);
  readonly articlesService = inject(ArticlesService);
  private readonly prefs = inject(ContentPreferencesService);

  readonly selectedLanguages = signal<string[]>(
    this.normalizeLanguages(this.prefs.preferredLanguages()),
  );

  constructor() {
    effect(() => {
      this.selectedLanguages.set(
        this.normalizeLanguages(this.prefs.preferredLanguages()),
      );
    });
  }

  readonly isAllSelected = computed(() => {
    const sel = this.selectedLanguages();
    return sel.length === 0 || sel.some((l) => l.toLowerCase() === 'all');
  });

  readonly selectedLang = computed(() => {
    if (this.isAllSelected()) return 'all';
    return this.selectedLanguages()[0]?.toLowerCase() ?? 'all';
  });

  readonly isLoading = computed(
    () =>
      this.booksService.loading() ||
      this.songsService.loading() ||
      this.articlesService.loading(),
  );

  readonly availableLanguages = computed(() => {
    const set = new Set<string>();
    for (const b of this.booksService.catalog()) {
      const code = this.booksService.inferBookLanguage(b.id, b.lang);
      if (code) set.add(code);
    }
    for (const s of this.songsService.songs()) {
      if (s.language) set.add(s.language.toLowerCase());
    }
    for (const a of this.articlesService.entries()) {
      if (a.lang) set.add(a.lang.toLowerCase());
    }
    return Array.from(set).sort();
  });

  readonly languageCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    for (const b of this.booksService.catalog()) {
      const code = this.booksService.inferBookLanguage(b.id, b.lang);
      if (code) {
        counts[code] = (counts[code] ?? 0) + 1;
        total += 1;
      }
    }
    for (const s of this.songsService.songs()) {
      const code = s.language?.toLowerCase();
      if (code) {
        counts[code] = (counts[code] ?? 0) + 1;
        total += 1;
      }
    }
    for (const a of this.articlesService.entries()) {
      const code = a.lang?.toLowerCase();
      if (code) {
        counts[code] = (counts[code] ?? 0) + 1;
        total += 1;
      }
    }
    counts['All'] = total;
    return counts;
  });

  readonly continueReading = computed(() => {
    const recent = this.booksService.recentBooks()[0];
    if (!recent) return null;
    const book = this.booksService.catalog().find((b) => b.id === recent.bookId);
    const lang = this.booksService.inferBookLanguage(recent.bookId, book?.lang);
    const coverFile = recent.coverFile || book?.coverFile;
    const coverUrls = coverFile ? this.booksService.coverUrls(coverFile) : [];
    const totalChapters = Math.max(1, recent.totalChapters || 1);
    const chapterIndex = Math.min(Math.max(1, recent.chapterIndex || 1), totalChapters);
    const progressPercent = Math.round(
      Math.min(100, Math.max(0, (chapterIndex / totalChapters) * 100)),
    );
    return {
      bookId: recent.bookId,
      title: book?.title || recent.title,
      author: book?.author || recent.author,
      coverUrls,
      coverUrl: coverUrls[0] ?? '',
      chapterIndex,
      totalChapters,
      progressPercent,
      lang,
      langLabel: lang ? (SUPPORTED_LANGUAGES[lang]?.englishName ?? lang.toUpperCase()) : '',
      resumeRoute: ['/books', recent.bookId, 'chapter', chapterIndex],
    };
  });

  readonly filteredBooks = computed(() => {
    const progress = this.booksService.progressMap();
    const filtered = this.booksService.catalog().filter((b) =>
      this.matchesLanguage(this.booksService.inferBookLanguage(b.id, b.lang)),
    );
    return [...filtered].sort((a, b) => {
      const ta = Date.parse(progress[a.id]?.updatedAt ?? '') || 0;
      const tb = Date.parse(progress[b.id]?.updatedAt ?? '') || 0;
      return tb - ta;
    });
  });

  readonly inProgressBooksCount = computed(() => {
    const progress = this.booksService.progressMap();
    return this.filteredBooks().filter((b) => Boolean(progress[b.id])).length;
  });

  readonly filteredSongs = computed(() =>
    this.songsService.songs().filter((s) => this.matchesLanguage(s.language)),
  );

  readonly filteredArticles = computed(() =>
    this.articlesService.entries().filter((a) => this.matchesLanguage(a.lang)),
  );

  readonly shelfBooks = computed(() => this.filteredBooks().slice(0, 12));
  readonly shelfSongs = computed(() => this.filteredSongs().slice(0, 10));
  readonly shelfArticles = computed(() => this.filteredArticles().slice(0, 8));

  readonly hasAnyRawContent = computed(
    () =>
      this.booksService.catalog().length > 0 ||
      this.songsService.songs().length > 0 ||
      this.articlesService.entries().length > 0,
  );

  readonly hasAnyContent = computed(
    () =>
      this.filteredBooks().length > 0 ||
      this.filteredSongs().length > 0 ||
      this.filteredArticles().length > 0,
  );

  readonly allCatalogsFailed = computed(
    () =>
      !this.isLoading() &&
      !this.hasAnyRawContent() &&
      Boolean(this.booksService.error()) &&
      Boolean(this.articlesService.error()) &&
      Boolean(this.songsService.error()),
  );

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    void this.booksService.loadCatalog();
    void this.songsService.loadCatalog();
    void this.articlesService.loadIndex();
  }

  onLanguagesChange(next: string[]): void {
    this.selectedLanguages.set(this.normalizeLanguages(next));
  }

  selectAllLanguages(): void {
    this.selectedLanguages.set(['All']);
  }

  selectLanguageChip(code: string): void {
    this.selectedLanguages.set([code.toLowerCase()]);
  }

  isLanguageSelected(code: string): boolean {
    const clean = code.toLowerCase();
    return this.selectedLanguages().some((l) => l.toLowerCase() === clean);
  }

  onHeroCoverError(event: Event, coverUrls: string[]): void {
    const img = event.target as HTMLImageElement | null;
    if (!img) return;
    const nextIdx = Number(img.dataset['fallbackIdx'] ?? '0') + 1;
    if (nextIdx < coverUrls.length) {
      img.dataset['fallbackIdx'] = String(nextIdx);
      img.src = coverUrls[nextIdx];
      return;
    }
    img.style.display = 'none';
  }

  langName(code: string): string {
    return (
      SUPPORTED_LANGUAGES[code.toLowerCase()]?.englishName ??
      languageMetaFromCode(code).englishName
    );
  }

  private matchesLanguage(code: string | undefined): boolean {
    if (this.isAllSelected()) return true;
    const clean = (code ?? '').trim().toLowerCase();
    if (!clean) return false;
    return this.selectedLanguages().some((l) => l.toLowerCase() === clean);
  }

  private normalizeLanguages(codes: string[]): string[] {
    if (!Array.isArray(codes) || codes.length === 0) return ['All'];
    if (codes.some((c) => c.toLowerCase() === 'all')) return ['All'];
    return Array.from(new Set(codes.map((c) => c.toLowerCase())));
  }
}
