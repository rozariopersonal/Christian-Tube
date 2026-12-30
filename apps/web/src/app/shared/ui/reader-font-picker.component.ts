import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ReaderAppearanceService,
  ReaderFontCategory,
  ReaderFontGroup,
  ReaderFontLanguageCode,
  ReaderFontOption,
} from '../../core/services/reader-appearance.service';

type CategoryFilter = 'all' | ReaderFontCategory;

@Component({
  selector: 'app-reader-font-picker',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!browsing()) {
      <div class="font-tile-wrap">
        <div class="section-head">
          <span class="label">Font Family</span>
          <button type="button" class="browse-link-btn" (click)="openBrowser()">
            <span>Browse all fonts</span>
            <span class="material-symbols-rounded browse-arrow" aria-hidden="true">chevron_right</span>
          </button>
        </div>

        <button type="button" class="selected-font-tile" (click)="openBrowser()">
          <span
            class="font-glyph-badge"
            [style.font-family]="appearance.activeFont().cssFamily"
            aria-hidden="true"
          >
            Aa
          </span>
          <span class="font-tile-meta">
            <span class="font-tile-name">{{ appearance.activeFont().label }}</span>
            <span class="font-tile-sub">
              {{ appearance.activeFont().subtitle || 'Reading Typeface' }}
            </span>
          </span>
          <span class="font-tile-action">
            @if (appearance.isFontDownloading(appearance.activeFont())) {
              <span class="status-pill downloading">Downloading</span>
            } @else {
              <span class="status-pill">Change</span>
            }
            <span class="material-symbols-rounded chevron" aria-hidden="true">chevron_right</span>
          </span>
        </button>
      </div>
    } @else {
      <div class="font-browser">
        <div class="browser-head">
          <button
            type="button"
            class="back-btn"
            aria-label="Back to appearance settings"
            (click)="closeBrowser()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">chevron_left</span>
            <span>Appearance</span>
          </button>
          <span class="browser-title">Typography</span>
          @if (appearance.canQueryLocalFonts()) {
            <button
              type="button"
              class="sys-scan-btn"
              [disabled]="appearance.scanningSystemFonts()"
              (click)="appearance.scanLocalSystemFonts()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">computer</span>
              <span>{{ appearance.scanningSystemFonts() ? 'Scanning...' : 'System Fonts' }}</span>
            </button>
          }
        </div>

        <div class="search-row">
          <span class="material-symbols-rounded search-ic" aria-hidden="true">search</span>
          <input
            type="search"
            class="font-search-input"
            aria-label="Search fonts"
            placeholder="Search fonts or styles (e.g. Literata, Serif)..."
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
          />
          @if (searchQuery()) {
            <button
              type="button"
              class="clear-search-btn"
              aria-label="Clear search"
              (click)="searchQuery.set('')"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>

        <div class="filter-strip" role="group" aria-label="Language filter">
          <button
            type="button"
            class="filter-chip"
            [class.active]="selectedLang() === 'all'"
            [attr.aria-pressed]="selectedLang() === 'all'"
            (click)="selectedLang.set('all')"
          >
            All
          </button>
          @for (grp of fontGroups(); track grp.code) {
            <button
              type="button"
              class="filter-chip"
              [class.active]="selectedLang() === grp.code"
              [attr.aria-pressed]="selectedLang() === grp.code"
              (click)="selectedLang.set(grp.code)"
            >
              {{ grp.code === 'en' ? 'English' : grp.nativeLabel }}
            </button>
          }
        </div>

        <div class="filter-strip" role="group" aria-label="Category filter">
          @for (cat of categories; track cat.id) {
            <button
              type="button"
              class="filter-chip subtle"
              [class.active]="selectedCategory() === cat.id"
              [attr.aria-pressed]="selectedCategory() === cat.id"
              (click)="selectedCategory.set(cat.id)"
            >
              {{ cat.label }}
            </button>
          }
        </div>

        <div class="specimen-list">
          @if (filteredGroups().length === 0) {
            <div class="empty-state" role="status">
              <span class="material-symbols-rounded empty-ic" aria-hidden="true">font_download_off</span>
              <span>No fonts match your current filter.</span>
            </div>
          } @else {
            @for (grp of filteredGroups(); track grp.code) {
              <div class="group-section">
                <div class="group-head">
                  <span class="group-title">
                    {{ grp.label }}
                    @if (grp.nativeLabel !== grp.label) {
                      <span class="group-native">· {{ grp.nativeLabel }}</span>
                    }
                    <span class="group-count">({{ grp.fonts.length }})</span>
                  </span>
                  @if (grp.downloadedCount < grp.onDemandCount) {
                    <button
                      type="button"
                      class="dl-all-btn"
                      [disabled]="appearance.isLanguageDownloading(grp.code)"
                      (click)="appearance.downloadLanguageFonts(grp.code)"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">download</span>
                      <span>
                        {{
                          appearance.isLanguageDownloading(grp.code)
                            ? 'Downloading...'
                            : 'Download All (' + (grp.onDemandCount - grp.downloadedCount) + ')'
                        }}
                      </span>
                    </button>
                  }
                </div>

                <div class="specimen-grid">
                  @for (f of grp.fonts; track f.id) {
                    @let isSelected = appearance.fontId() === f.id;
                    @let isDownloading = appearance.isFontDownloading(f);
                    @let isDownloaded = appearance.isFontDownloaded(f);
                    <button
                      type="button"
                      class="specimen-card"
                      [class.active]="isSelected"
                      [attr.aria-pressed]="isSelected"
                      (click)="selectFont(f)"
                    >
                      <div class="specimen-top">
                        <span
                          class="specimen-avatar"
                          [style.font-family]="f.cssFamily"
                          aria-hidden="true"
                        >
                          Aa
                        </span>
                        <span class="specimen-info">
                          <span class="specimen-name">{{ f.label }}</span>
                          <span class="specimen-sub">
                            {{ f.subtitle || categoryLabel(f) }}
                          </span>
                        </span>
                        <span class="specimen-badge">
                          @if (isSelected) {
                            <span class="material-symbols-rounded badge-ic selected" aria-hidden="true">
                              check_circle
                            </span>
                            <span class="sr-only">Selected</span>
                          } @else if (isDownloading) {
                            <span class="material-symbols-rounded badge-ic downloading" aria-hidden="true">
                              downloading
                            </span>
                            <span class="sr-only">Downloading</span>
                          } @else if (!isDownloaded) {
                            <span
                              class="material-symbols-rounded badge-ic cloud"
                              title="Downloaded on demand"
                              aria-hidden="true"
                            >
                              cloud_download
                            </span>
                            <span class="sr-only">Available to download</span>
                          } @else if (f.source === 'system') {
                            <span class="source-tag">System</span>
                          }
                        </span>
                      </div>
                      <div
                        class="specimen-sample"
                        [style.font-family]="f.cssFamily"
                      >
                        {{ appearance.fontSampleText(f) }}
                      </div>
                    </button>
                  }
                </div>
              </div>
            }
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-inline-size: 0;
      }

      button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .font-tile-wrap {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .section-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .label {
        font-size: var(--text-label-md);
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--on-surface-muted);
      }

      .browse-link-btn {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        border: none;
        background: transparent;
        color: var(--accent-text);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        padding: 2px var(--space-1);
        border-radius: var(--radius-sm);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .browse-link-btn:active {
        background: var(--accent-soft);
        transform: scale(0.98);
      }

      @media (hover: hover) {
        .browse-link-btn:hover {
          background: var(--accent-soft);
        }
      }

      .browse-arrow {
        font-size: 16px;
      }

      .selected-font-tile {
        width: 100%;
        min-inline-size: 0;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: 10px var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        text-align: left;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .selected-font-tile:active {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      @media (hover: hover) {
        .selected-font-tile:hover {
          border-color: var(--accent);
          background: var(--surface-hover);
        }
      }

      .font-glyph-badge {
        width: var(--control-md);
        height: var(--control-md);
        flex-shrink: 0;
        border-radius: var(--radius-sm);
        background: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        display: grid;
        place-items: center;
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--accent-text);
      }

      .font-tile-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .font-tile-name {
        font-size: var(--text-body-md);
        font-weight: 600;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .font-tile-sub {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .font-tile-action {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        flex-shrink: 0;
      }

      .status-pill {
        font-size: var(--text-label-sm);
        font-weight: 600;
        padding: 3px var(--space-2);
        border-radius: var(--radius-pill);
        background: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface-muted);
      }

      .status-pill.downloading {
        color: var(--accent-text);
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .chevron {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      /* ── Level 2 Font Browser ── */
      .font-browser {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-inline-size: 0;
      }

      .browser-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .back-btn {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 5px 10px 5px var(--space-1);
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .back-btn:active {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .back-btn:hover {
          border-color: var(--accent);
          background: var(--surface-hover);
          color: var(--accent-text);
        }
      }

      .back-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .browser-title {
        flex: 1;
        min-width: 0;
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .sys-scan-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .sys-scan-btn:active:not(:disabled) {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .sys-scan-btn:hover:not(:disabled) {
          border-color: var(--accent);
          background: var(--surface-hover);
          color: var(--accent-text);
        }
      }

      .sys-scan-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }

      .sys-scan-btn .material-symbols-rounded {
        font-size: 15px;
      }

      .search-row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 7px 10px;
        border-radius: var(--radius-sm);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .search-row:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }

      .search-ic {
        font-size: 18px;
        color: var(--on-surface-muted);
      }

      .font-search-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-sm);
      }

      .clear-search-btn {
        border: none;
        background: transparent;
        color: var(--on-surface-muted);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 2px;
        border-radius: var(--radius-pill);
      }

      .clear-search-btn:active {
        background: var(--surface-variant);
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .clear-search-btn:hover {
          background: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .clear-search-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .filter-strip {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }

      .filter-strip::-webkit-scrollbar {
        display: none;
      }

      .filter-chip {
        flex-shrink: 0;
        padding: 5px 11px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .filter-chip:active {
        background: var(--accent-soft);
        border-color: var(--accent);
      }

      @media (hover: hover) {
        .filter-chip:hover {
          border-color: var(--accent);
          background: var(--surface-hover);
        }
      }

      .filter-chip.subtle {
        padding: var(--space-1) 10px;
        font-size: var(--text-label-sm);
      }

      .filter-chip.active {
        background: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .specimen-list {
        display: flex;
        flex-direction: column;
        gap: 14px;
        max-height: min(56vh, 420px);
        overflow-y: auto;
        padding-right: 2px;
      }

      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 28px var(--space-4);
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
      }

      .empty-ic {
        font-size: 28px;
      }

      .group-section {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .group-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .group-title {
        font-size: var(--text-label-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .group-native {
        color: var(--accent-text);
      }

      .group-count {
        color: var(--on-surface-muted);
        font-weight: 500;
        margin-left: var(--space-1);
      }

      .dl-all-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-1) 9px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--accent);
        background: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-label-sm);
        font-weight: 600;
        cursor: pointer;
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .dl-all-btn:active:not(:disabled) {
        transform: scale(0.98);
      }

      @media (hover: hover) {
        .dl-all-btn:hover:not(:disabled) {
          background: var(--accent-text);
          color: var(--on-accent);
        }
      }

      .dl-all-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }

      .dl-all-btn .material-symbols-rounded {
        font-size: 14px;
      }

      .specimen-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
        gap: var(--space-2);
      }

      .specimen-card {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-inline-size: 0;
        padding: 11px var(--space-3);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background: var(--surface-variant);
        color: var(--on-surface);
        text-align: left;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .specimen-card:active {
        background: var(--accent-soft);
        border-color: var(--accent);
      }

      @media (hover: hover) {
        .specimen-card:hover {
          border-color: var(--accent);
          background: var(--surface-hover);
        }
      }

      .specimen-card.active {
        background: var(--accent-soft);
        border-color: var(--accent);
        box-shadow: inset 0 0 0 1px var(--accent);
      }

      .specimen-top {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .specimen-avatar {
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        border-radius: var(--radius-sm);
        background: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        display: grid;
        place-items: center;
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--on-surface);
      }

      .specimen-card.active .specimen-avatar {
        color: var(--accent-text);
        border-color: var(--accent);
      }

      .specimen-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .specimen-name {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .specimen-sub {
        font-size: var(--text-label-sm);
        color: var(--on-surface-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .specimen-badge {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
      }

      .badge-ic {
        font-size: 18px;
      }

      .badge-ic.selected,
      .badge-ic.downloading {
        color: var(--accent-text);
      }

      .badge-ic.cloud {
        color: var(--on-surface-muted);
      }

      .source-tag {
        font-size: var(--text-label-sm);
        font-weight: 600;
        padding: 2px 6px;
        border-radius: var(--radius-xs);
        background: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface-muted);
      }

      .specimen-sample {
        font-size: var(--text-body-md);
        line-height: 1.4;
        color: var(--on-surface);
        opacity: 0.88;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        padding-top: var(--space-1);
        border-top: var(--border-hairline) dashed var(--surface-border);
      }

      @media (pointer: coarse) {
        .browse-link-btn,
        .back-btn,
        .sys-scan-btn,
        .dl-all-btn,
        .filter-chip {
          min-block-size: var(--touch-min);
        }

        .clear-search-btn {
          min-inline-size: var(--touch-min);
          min-block-size: var(--touch-min);
        }
      }
    `,
  ],
})
export class ReaderFontPickerComponent {
  readonly appearance = inject(ReaderAppearanceService);
  readonly browsing = input<boolean>(false);
  readonly browsingChange = output<boolean>();

  readonly selectedLang = signal<'all' | ReaderFontLanguageCode>('all');
  readonly selectedCategory = signal<CategoryFilter>('all');
  readonly searchQuery = signal<string>('');

  readonly categories: readonly { id: CategoryFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'serif', label: 'Serif' },
    { id: 'sans', label: 'Sans' },
    { id: 'display', label: 'Display' },
    { id: 'handwriting', label: 'Script' },
  ];

  readonly fontGroups = this.appearance.fontsByLanguage;

  readonly filteredGroups = computed<readonly ReaderFontGroup[]>(() => {
    const lang = this.selectedLang();
    const cat = this.selectedCategory();
    const q = this.searchQuery().trim().toLowerCase();

    return this.fontGroups()
      .filter((g) => lang === 'all' || g.code === lang)
      .map((g) => {
        const fonts = g.fonts.filter((f) => {
          if (cat !== 'all' && this.appearance.fontCategory(f) !== cat) {
            return false;
          }
          if (q) {
            const hay = `${f.label} ${f.subtitle ?? ''} ${f.shortLabel ?? ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return { ...g, fonts };
      })
      .filter((g) => g.fonts.length > 0);
  });

  openBrowser(): void {
    this.browsingChange.emit(true);
  }

  closeBrowser(): void {
    this.browsingChange.emit(false);
  }

  selectFont(font: ReaderFontOption): void {
    this.appearance.setFont(font.id);
  }

  categoryLabel(font: ReaderFontOption): string {
    const cat = this.appearance.fontCategory(font);
    switch (cat) {
      case 'serif':
        return 'Serif';
      case 'sans':
        return 'Sans-Serif';
      case 'display':
        return 'Display';
      case 'handwriting':
        return 'Script & Calligraphy';
      case 'mono':
        return 'Monospace';
    }
  }
}
