import {
  ChangeDetectionStrategy,
  Component,
  OnChanges,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  DICTIONARY_LANGUAGES,
  DictionaryEntry,
  DictionaryService,
  GlossaryEntry,
} from '../../../core/services/dictionary.service';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';

@Component({
  selector: 'app-dictionary-sheet',
  standalone: true,
  imports: [CaModalSheetComponent, CaButtonComponent, CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" [title]="sheetTitle()" (closed)="closed.emit()">
      <div class="dict-body">
        <div class="dict-toolbar">
          <div class="lang-chips" role="group" aria-label="Dictionary language">
            @for (lang of languages; track lang.code) {
              <button
                type="button"
                class="lang-chip"
                [class.active]="selectedLang() === lang.code"
                [attr.aria-pressed]="selectedLang() === lang.code"
                [attr.aria-label]="'Look up in ' + lang.label"
                (click)="selectLanguage(lang.code)"
              >
                {{ lang.nativeLabel }}
              </button>
            }
          </div>
          <button
            type="button"
            class="search-toggle"
            [attr.aria-expanded]="showSearch()"
            aria-label="Search another word"
            (click)="toggleSearch()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">
              {{ showSearch() ? 'close' : 'search' }}
            </span>
          </button>
        </div>

        @if (showSearch()) {
          <form
            class="search-row"
            role="search"
            aria-label="Look up dictionary word"
            (submit)="onSearchSubmit($event)"
          >
            <input
              type="search"
              class="search-input"
              [value]="searchDraft()"
              placeholder="Type a word in any language..."
              aria-label="Word to look up"
              (input)="onSearchInput($event)"
            />
            <button type="submit" class="search-btn">Look up</button>
          </form>
        }

        @if (glossaryEntry(); as g) {
          <section class="glossary-card" aria-label="Biblical glossary entry">
            <div class="dict-head">
              <div class="head-titles">
                <strong class="dict-word">{{ g.headword }}</strong>
                @if (g.transliteration) {
                  <span class="dict-phonetic">{{ g.transliteration }}</span>
                }
              </div>
              <div class="badges-row">
                @if (formatStrongs(g.strongs); as code) {
                  <span class="strongs-badge" [attr.aria-label]="'Strongs number ' + code">
                    {{ code }}
                  </span>
                }
                <span class="source-pill">{{ resolvePosTa(g.pos, g.posTa) }}</span>
              </div>
            </div>

            @if (g.glossEn) {
              <p class="gloss-line">{{ g.glossEn }}</p>
            }

            @if (g.originalLemma) {
              <div class="origin-box">
                <span class="origin-label">{{ g.originalLang || 'Original' }}</span>
                <strong class="origin-lemma">{{ g.originalLemma }}</strong>
                @if (g.originalTranslit) {
                  <span class="dict-phonetic">({{ g.originalTranslit }})</span>
                }
                @if (g.rootDefinitionEn) {
                  <p class="def-text">{{ g.rootDefinitionEn }}</p>
                }
                @if (g.rootDefinitionTa) {
                  <p class="def-example">{{ g.rootDefinitionTa }}</p>
                }
              </div>
            }

            @if (g.definitionTa) {
              <div class="meaning-block">
                <span class="pos-tag">தமிழ் விளக்கம்</span>
                <p class="def-text">{{ g.definitionTa }}</p>
              </div>
            }

            @if (g.definitionEn) {
              <div class="meaning-block">
                <span class="pos-tag">English Definition</span>
                <p class="def-text">{{ g.definitionEn }}</p>
              </div>
            }

            @if (g.modernEquivalents?.length) {
              <div class="meta-group">
                <span class="meta-label">Modern equivalents</span>
                <div class="chip-wrap">
                  @for (eq of g.modernEquivalents; track eq) {
                    <span class="equiv-chip">{{ eq }}</span>
                  }
                </div>
              </div>
            }

            @if (g.examples?.length) {
              <div class="meta-group">
                <span class="meta-label">Examples</span>
                @for (ex of g.examples; track $index) {
                  <div class="example-item">
                    @if (ex.sentenceTa) {
                      <p class="def-text">{{ ex.sentenceTa }}</p>
                    }
                    @if (ex.sentenceEn) {
                      <p class="def-example">"{{ ex.sentenceEn }}"</p>
                    }
                  </div>
                }
              </div>
            }

            @if (g.notes) {
              <p class="note-line">{{ g.notes }}</p>
            }
          </section>
        } @else if (loading()) {
          <div class="status-box" role="status" aria-live="polite">
            <span class="spinner" aria-hidden="true"></span>
            <p class="status-msg">Looking up "{{ activeWord() }}"...</p>
          </div>
        } @else if (error()) {
          <div class="status-box status-error" role="alert">
            <span class="material-symbols-rounded status-icon" aria-hidden="true">
              menu_book
            </span>
            <p class="status-msg">{{ error() }}</p>
            <div class="status-actions">
              <ca-button class="retry-btn" variant="outlined" size="sm" (clicked)="retry()">
                Retry
              </ca-button>
              @if (selectedLang() !== 'en') {
                <ca-chip
                  variant="action"
                  size="sm"
                  label="Try English"
                  (clicked)="selectLanguage('en')"
                />
              }
            </div>
          </div>
        } @else if (entry(); as res) {
          @if (res.usedFallback) {
            <div class="notice-banner" role="status">
              Showing English fallback — no entry found in
              {{ languageLabel(res.fallbackFrom) }}.
            </div>
          }

          @if (res.matchedHeadword) {
            <div class="notice-banner notice-subtle">
              Matched root form: <strong>{{ res.matchedHeadword }}</strong>
            </div>
          }

          <div class="dict-head">
            <div class="head-titles">
              <strong class="dict-word">{{ res.word }}</strong>
              @if (res.phonetic) {
                <span class="dict-phonetic">{{ res.phonetic }}</span>
              }
              @if (res.transliteration) {
                <span class="dict-phonetic">{{ res.transliteration }}</span>
              }
            </div>
            <div class="badges-row">
              @if (formatStrongs(res.strongs); as code) {
                <span class="strongs-badge" [attr.aria-label]="'Strongs number ' + code">
                  {{ code }}
                </span>
              }
              <span class="source-pill">{{ res.source }}</span>
              @if (res.audioUrl) {
                <ca-button
                  variant="outlined"
                  size="sm"
                  leadingIcon="volume_up"
                  [ariaLabel]="'Listen to pronunciation of ' + res.word"
                  (clicked)="playPronunciation(res.audioUrl!)"
                >
                  Listen
                </ca-button>
              }
            </div>
          </div>

          @if (res.meanings.length === 0) {
            <div class="status-box" role="status">
              <p class="status-msg">No definitions available for "{{ res.word }}".</p>
            </div>
          } @else {
            <div class="meanings-list">
              @for (m of res.meanings; track $index) {
                <div class="meaning-block">
                  @if (m.partOfSpeech) {
                    <span class="pos-tag">{{ m.partOfSpeech }}</span>
                  }
                  <ol class="def-list">
                    @for (d of m.definitions; track $index) {
                      <li>
                        <p class="def-text">{{ d.definition }}</p>
                        @if (d.example) {
                          <p class="def-example">"{{ d.example }}"</p>
                        }
                      </li>
                    }
                  </ol>
                </div>
              }
            </div>
          }
        } @else {
          <div class="status-box" role="status">
            <span class="material-symbols-rounded status-icon" aria-hidden="true">
              search
            </span>
            <p class="status-msg">Enter a word above to view definitions.</p>
          </div>
        }
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .dict-body {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        max-height: 68dvh;
        overflow-y: auto;
      }

      .dict-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .lang-chips {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
        flex: 1;
        min-width: 0;
      }

      .lang-chips::-webkit-scrollbar {
        display: none;
      }

      .lang-chip {
        flex-shrink: 0;
        padding: 4px 10px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .lang-chip.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent);
      }

      .lang-chip:focus-visible,
      .search-toggle:focus-visible,
      .search-btn:focus-visible,
      .retry-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .search-toggle {
        flex-shrink: 0;
        width: 34px;
        height: 34px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .search-row {
        display: flex;
        gap: var(--space-2);
        align-items: center;
      }

      .search-input {
        flex: 1;
        min-width: 0;
        padding: 8px 12px;
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-body-md);
      }

      .search-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 1px;
      }

      .search-btn,
      .retry-btn {
        flex-shrink: 0;
        padding: 8px 14px;
        border-radius: var(--radius-pill);
        border: none;
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-label-md);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .lang-chip:not(.active):hover,
        .search-toggle:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
          border-color: var(--surface-border-strong);
        }

        .search-btn:hover,
        .retry-btn:hover {
          background-color: var(--accent-hover);
        }
      }

      .lang-chip:active,
      .search-toggle:active {
        background-color: var(--surface-elevated);
      }

      .search-btn:active,
      .retry-btn:active {
        background-color: var(--accent-pressed);
      }

      @media (pointer: coarse) {
        .lang-chip {
          display: inline-flex;
          align-items: center;
          min-height: var(--touch-min);
          padding-inline: var(--space-3);
        }

        .search-toggle {
          width: var(--touch-min);
          height: var(--touch-min);
        }

        .search-input,
        .search-btn,
        .retry-btn,
        .pill-chip {
          min-height: var(--touch-min);
        }
      }

      .status-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        padding: var(--space-6) var(--space-3);
        text-align: center;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .status-error {
        border-color: var(--surface-border-strong);
      }

      .status-icon {
        font-size: 30px;
        color: var(--on-surface-muted);
      }

      .status-msg {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
      }

      .status-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }

      .spinner {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 3px solid var(--surface-border);
        border-top-color: var(--accent);
        animation: dict-spin 0.8s linear infinite;
      }

      @keyframes dict-spin {
        to {
          transform: rotate(360deg);
        }
      }

      .notice-banner {
        padding: 8px 12px;
        border-radius: var(--radius-md);
        background-color: var(--warning-soft);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
        border: 1px solid var(--surface-border);
      }

      .notice-subtle {
        background-color: var(--accent-soft);
      }

      .dict-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .head-titles {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 8px;
      }

      .dict-word {
        font-size: var(--text-headline-md);
        color: var(--on-surface);
      }

      .dict-phonetic {
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
        font-style: italic;
      }

      .badges-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .strongs-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        background-color: var(--accent-soft);
        color: var(--accent);
        font-family: var(--font-mono);
        font-size: var(--text-label-sm);
        font-weight: 700;
      }

      .source-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface-muted);
        font-size: var(--text-label-sm);
        font-weight: 600;
      }

      .glossary-card,
      .meanings-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .gloss-line {
        margin: 0;
        font-size: var(--text-title-sm);
        font-weight: 600;
        color: var(--accent);
      }

      .origin-box,
      .meaning-block {
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .origin-box {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .origin-label,
      .pos-tag,
      .meta-label {
        display: inline-block;
        font-size: var(--text-label-sm);
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--accent);
        margin-bottom: 4px;
      }

      .origin-lemma {
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .def-list {
        margin: 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .def-text {
        margin: 0;
        font-size: var(--text-body-md);
        line-height: 1.5;
        color: var(--on-surface);
        white-space: pre-line;
      }

      .def-example {
        margin: 2px 0 0;
        font-size: var(--text-body-sm);
        font-style: italic;
        color: var(--on-surface-muted);
      }

      .meta-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .equiv-chip {
        padding: 3px 9px;
        border-radius: 999px;
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
      }

      .example-item {
        padding-left: 10px;
        border-left: 2px solid var(--accent);
      }

      .note-line {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }
    `,
  ],
})
export class DictionarySheetComponent implements OnChanges {
  private readonly dictionary = inject(DictionaryService);
  private requestSeq = 0;

  readonly languages = DICTIONARY_LANGUAGES;

  readonly word = input.required<string>();
  readonly preferredLanguage = input<string | null>(null);
  readonly glossaryEntry = input<GlossaryEntry | null>(null);
  readonly closed = output<void>();

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly entry = signal<DictionaryEntry | null>(null);
  readonly selectedLang = signal<string>('auto');
  readonly activeWord = signal<string>('');
  readonly searchDraft = signal<string>('');
  readonly showSearch = signal<boolean>(false);

  readonly sheetTitle = computed(() => {
    const label = this.glossaryEntry() ? 'Glossary' : 'Dictionary';
    const current = this.activeWord() || this.word();
    return current ? `${label} · ${current}` : label;
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['preferredLanguage']) {
      const pref = this.preferredLanguage();
      if (pref && pref.trim()) {
        this.selectedLang.set(pref.trim().toLowerCase());
      } else {
        this.selectedLang.set('auto');
      }
    }

    if (changes['word']) {
      const incoming = this.word();
      this.activeWord.set(incoming);
      this.searchDraft.set(DictionaryService.cleanWord(incoming));
    }

    if (this.glossaryEntry()) {
      this.loading.set(false);
      this.error.set(null);
      return;
    }

    void this.fetch();
  }

  selectLanguage(code: string): void {
    if (this.selectedLang() === code) return;
    this.selectedLang.set(code);
    if (!this.glossaryEntry()) {
      void this.fetch();
    }
  }

  toggleSearch(): void {
    const next = !this.showSearch();
    this.showSearch.set(next);
    if (next) {
      this.searchDraft.set(DictionaryService.cleanWord(this.activeWord()));
    }
  }

  onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    this.searchDraft.set(target?.value ?? '');
  }

  onSearchSubmit(event: Event): void {
    event.preventDefault();
    const cleaned = DictionaryService.cleanWord(this.searchDraft());
    if (!cleaned) {
      this.error.set('Enter a valid word to look up.');
      this.entry.set(null);
      this.loading.set(false);
      return;
    }
    this.activeWord.set(cleaned);
    this.showSearch.set(false);
    void this.fetch();
  }

  retry(): void {
    void this.fetch();
  }

  formatStrongs(strongs?: string | null): string | null {
    return DictionaryService.formatStrongs(strongs);
  }

  resolvePosTa(pos: string, explicitTa?: string): string {
    return DictionaryService.resolvePosTa(pos, explicitTa);
  }

  languageLabel(code?: string): string {
    if (!code) return 'the selected language';
    return (
      DICTIONARY_LANGUAGES.find((item) => item.code === code)?.label ??
      code.toUpperCase()
    );
  }

  playPronunciation(url: string): void {
    if (typeof Audio === 'undefined') return;
    void new Audio(url).play().catch(() => null);
  }

  private async fetch(): Promise<void> {
    const query = this.activeWord() || this.word();
    const seq = ++this.requestSeq;
    this.loading.set(true);
    this.error.set(null);
    this.entry.set(null);

    try {
      const res = await this.dictionary.lookup(query, {
        langCode: this.selectedLang(),
      });
      if (seq !== this.requestSeq) return;
      this.entry.set(res);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.error.set(
        err instanceof Error ? err.message : 'Word definition not found.',
      );
    } finally {
      if (seq === this.requestSeq) {
        this.loading.set(false);
      }
    }
  }
}
