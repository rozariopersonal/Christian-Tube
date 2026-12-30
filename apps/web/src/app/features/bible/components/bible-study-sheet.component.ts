import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import {
  BOOK_ABBREVS,
  BibleVerse,
  CrossRefTarget,
  StudyTerm,
} from '../models/bible.model';
import { BibleService } from '../services/bible.service';

@Component({
  selector: 'app-bible-study-sheet',
  standalone: true,
  imports: [CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" [title]="sheetTitle()" (closed)="closed.emit()">
      <div class="study-tabs" role="tablist" aria-label="Study sections">
        <button
          type="button"
          role="tab"
          id="study-tab-concepts"
          class="study-tab"
          [class.active]="activeTab() === 'concepts'"
          [attr.aria-selected]="activeTab() === 'concepts'"
          [attr.tabindex]="activeTab() === 'concepts' ? 0 : -1"
          aria-controls="study-panel-concepts"
          (click)="activeTab.set('concepts')"
          (keydown)="onTabKeydown($event)"
        >
          Concepts ({{ terms().length }})
        </button>
        <button
          type="button"
          role="tab"
          id="study-tab-references"
          class="study-tab"
          [class.active]="activeTab() === 'references'"
          [attr.aria-selected]="activeTab() === 'references'"
          [attr.tabindex]="activeTab() === 'references' ? 0 : -1"
          aria-controls="study-panel-references"
          (click)="activeTab.set('references')"
          (keydown)="onTabKeydown($event)"
        >
          References ({{ crossRefs().length }})
        </button>
      </div>

      @if (activeTab() === 'references') {
        <div
          role="tabpanel"
          id="study-panel-references"
          aria-labelledby="study-tab-references"
          class="tab-panel"
        >
          @if (crossRefs().length === 0) {
            <div class="status-state" role="status" aria-live="polite">
              <span class="material-symbols-rounded status-icon" aria-hidden="true">
                link_off
              </span>
              <p>No cross-references for this verse.</p>
            </div>
          } @else {
            <p class="count-label">
              {{ crossRefs().length }} cross-reference{{ crossRefs().length === 1 ? '' : 's' }}
            </p>
            <div class="ref-list" role="list">
              @for (r of crossRefs(); track refKey(r) + '-' + $index) {
                @let label = formatRefLabel(r);
                @let preview = previewTextFor(r);
                @let abbrev = resolveAbbrev(r);
                <button
                  type="button"
                  class="ref-card"
                  role="listitem"
                  [attr.aria-label]="'Jump to ' + label"
                  (click)="jumpToCrossRef.emit({ abbrev, chapter: r.c, verse: r.v })"
                >
                  <div class="ref-head">
                    <span class="ref-badge">{{ label }}</span>
                    <span class="material-symbols-rounded ref-arrow" aria-hidden="true">
                      arrow_forward
                    </span>
                  </div>
                  @if (preview) {
                    <p class="ref-text">{{ preview }}</p>
                  } @else if (resolvingRefs()) {
                    <p class="ref-text ref-placeholder">Loading verse text...</p>
                  } @else {
                    <p class="ref-text ref-placeholder">
                      Text not available in this translation
                    </p>
                  }
                </button>
              }
            </div>
          }
        </div>
      } @else {
        <div
          role="tabpanel"
          id="study-panel-concepts"
          aria-labelledby="study-tab-concepts"
          class="tab-panel"
        >
          @if (effectiveLoading()) {
            <div class="status-state" role="status" aria-live="polite" aria-busy="true">
              <span class="material-symbols-rounded status-icon spin" aria-hidden="true">
                progress_activity
              </span>
              <p>Loading study concepts...</p>
            </div>
          } @else if (effectiveError(); as errMsg) {
            <div class="status-state" role="alert">
              <span class="material-symbols-rounded status-icon" aria-hidden="true">
                error_outline
              </span>
              <p>{{ errMsg }}</p>
              <button type="button" class="retry-btn" (click)="onRetry()">
                <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
                Retry
              </button>
            </div>
          } @else if (terms().length === 0) {
            <div class="status-state" role="status" aria-live="polite">
              <span class="material-symbols-rounded status-icon" aria-hidden="true">
                menu_book
              </span>
              <p>No study concepts available for this verse.</p>
            </div>
          } @else {
            <p class="count-label">
              {{ terms().length }} study {{ terms().length === 1 ? 'concept' : 'concepts' }}
            </p>
            <div class="study-list" role="list">
          @for (t of terms(); track $index; let i = $index) {
            @let origLemma = t.original_language?.lemma || t.lemma;
            @let origMeta = formatOriginalMeta(t);
            @let hasDeepDive = hasDeepDiveContent(t);
            @let isExpanded = isCardExpanded(i);
            <article class="study-card" role="listitem">
              @if (origLemma || origMeta) {
                <header class="card-orig-header">
                  @if (origLemma) {
                    <span
                      class="orig-lemma"
                      [attr.dir]="isRtlLemma(t, origLemma) ? 'rtl' : 'ltr'"
                    >
                      {{ origLemma }}
                    </span>
                  }
                  @if (origMeta) {
                    <span class="orig-badge">{{ origMeta }}</span>
                  }
                  @if (t.original_language?.lexical_meaning) {
                    <p class="orig-lexical">{{ t.original_language?.lexical_meaning }}</p>
                  }
                </header>
              }

              <div class="card-body">
                @if (t.definition) {
                  <span class="section-label">Word Meaning</span>
                  <p class="definition-text">{{ t.definition }}</p>
                }

                @if (t.concept_name || t.english_name) {
                  <span class="section-label">Concept</span>
                  <h3 class="concept-title">{{ t.concept_name || t.english_name }}</h3>
                }

                @if (t.surface_forms?.length) {
                  <div class="surface-forms" aria-label="Surface forms">
                    @for (form of t.surface_forms; track form) {
                      <span class="surface-chip">{{ form }}</span>
                    }
                  </div>
                }
              </div>

              <footer class="card-footer">
                @if (hasDeepDive) {
                  <button
                    type="button"
                    class="deep-dive-toggle"
                    [attr.aria-expanded]="isExpanded"
                    [attr.aria-controls]="'study-deep-dive-' + i"
                    (click)="toggleExpanded(i)"
                  >
                    <span>Deep Dive (Biblical &amp; Historical Context)</span>
                    <span class="material-symbols-rounded" aria-hidden="true">
                      {{ isExpanded ? 'expand_less' : 'expand_more' }}
                    </span>
                  </button>
                } @else {
                  <span></span>
                }

                <button
                  type="button"
                  class="copy-btn"
                  [attr.aria-label]="
                    copiedIndex() === i
                      ? 'Copied concept'
                      : 'Copy ' + (t.concept_name || t.english_name || 'concept')
                  "
                  (click)="copyConcept(t, i)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">
                    {{ copiedIndex() === i ? 'check' : 'content_copy' }}
                  </span>
                  <span class="copy-label">{{ copiedIndex() === i ? 'Copied' : 'Copy' }}</span>
                </button>
              </footer>

              @if (hasDeepDive && isExpanded) {
                <div [id]="'study-deep-dive-' + i" class="deep-dive-panel">
                  @if (t.biblical_meaning) {
                    <div class="deep-dive-section">
                      <h4>Biblical Meaning</h4>
                      <p>{{ t.biblical_meaning }}</p>
                    </div>
                  }
                  @if (t.historical_context) {
                    <div class="deep-dive-section">
                      <h4>Historical Context</h4>
                      <p>{{ t.historical_context }}</p>
                    </div>
                  }
                  @if (t.cultural_context) {
                    <div class="deep-dive-section">
                      <h4>Cultural Context</h4>
                      <p>{{ t.cultural_context }}</p>
                    </div>
                  }
                  @if (t.citations?.length) {
                    <div class="deep-dive-section">
                      <h4>Citations</h4>
                      <div class="surface-forms">
                        @for (cite of t.citations; track cite) {
                          <span class="surface-chip">{{ cite }}</span>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            </article>
          }
        </div>
      }
        </div>
      }
    </ca-modal-sheet>
  `,
  styles: [
    `
      .study-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        border-bottom: 1px solid var(--surface-border);
      }

      .study-tab {
        min-height: var(--touch-desktop, 40px);
        padding: 10px 8px;
        font-size: 13px;
        font-weight: 700;
        color: var(--on-surface-muted);
        border: none;
        border-bottom: 2px solid transparent;
        background: transparent;
        cursor: pointer;
        transition:
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .study-tab.active {
        color: var(--accent-text);
        border-bottom-color: var(--accent);
      }

      @media (hover: hover) {
        .study-tab:hover:not(.active) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }
      }

      .study-tab:focus-visible,
      .ref-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .tab-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 10px;
      }

      .ref-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 55dvh;
        overflow-y: auto;
        padding-right: 2px;
      }

      .ref-card {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
        width: 100%;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        border-left: 3px solid var(--accent);
        color: var(--on-surface);
        text-align: left;
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ref-card:hover {
          background-color: var(--surface);
          border-color: var(--accent);
        }
      }

      .ref-card:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .ref-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .ref-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 12px;
        font-weight: 700;
      }

      .ref-arrow {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .ref-text {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.5;
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
      }

      .ref-placeholder {
        font-style: italic;
        color: var(--on-surface-disabled);
      }

      .count-label {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .status-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 32px 16px;
        text-align: center;
        color: var(--on-surface-muted);
        font-size: 14px;
      }

      .status-state p {
        margin: 0;
      }

      .status-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .spin {
        animation: study-spin 1s linear infinite;
      }

      @keyframes study-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      .retry-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 40px;
        padding: 8px 16px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }

      .retry-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .study-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
        max-height: 60dvh;
        overflow-y: auto;
        padding-right: 2px;
      }

      .study-card {
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        overflow: hidden;
      }

      .card-orig-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 14px 16px;
        background-color: var(--surface-variant);
        border-bottom: 1px solid var(--surface-border);
      }

      .orig-lemma {
        font-family: Georgia, 'Times New Roman', serif;
        font-size: 24px;
        font-weight: 600;
        line-height: 1.25;
        color: var(--on-surface);
      }

      .orig-badge {
        padding: 3px 10px;
        border-radius: var(--radius-pill);
        background-color: var(--bg);
        border: 1px solid var(--surface-border);
        color: var(--on-surface-muted);
        font-size: 12px;
        font-weight: 500;
      }

      .orig-lexical {
        width: 100%;
        margin: 2px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .card-body {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 14px 16px;
      }

      .section-label {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.4px;
        text-transform: uppercase;
        color: var(--accent-text);
        margin-top: 4px;
      }

      .section-label:first-child {
        margin-top: 0;
      }

      .definition-text {
        margin: 0;
        font-size: 15px;
        font-weight: 500;
        line-height: 1.5;
        color: var(--on-surface);
      }

      .concept-title {
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        line-height: 1.35;
        color: var(--on-surface);
      }

      .surface-forms {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 6px;
      }

      .surface-chip {
        padding: 2px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface-muted);
        font-size: 12px;
      }

      .card-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 12px;
        border-top: 1px solid var(--surface-border);
      }

      .deep-dive-toggle {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 40px;
        padding: 6px 8px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--accent-text);
        font-size: 13px;
        font-weight: 600;
        text-align: left;
        cursor: pointer;
      }

      .deep-dive-toggle .material-symbols-rounded {
        font-size: 18px;
      }

      .copy-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 40px;
        padding: 6px 12px;
        border: none;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        flex-shrink: 0;
      }

      .copy-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .deep-dive-panel {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 12px 16px 16px;
        border-top: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
      }

      .deep-dive-section h4 {
        margin: 0 0 4px;
        font-size: 13px;
        font-weight: 600;
        color: var(--on-surface);
      }

      .deep-dive-section p {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.55;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .retry-btn:hover {
          border-color: var(--accent);
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }

        .deep-dive-toggle:hover {
          background-color: var(--accent-soft);
        }

        .copy-btn:hover {
          background-color: color-mix(in srgb, var(--accent) 20%, transparent);
        }
      }

      .retry-btn:active,
      .deep-dive-toggle:active,
      .copy-btn:active {
        background-color: var(--accent-soft);
        opacity: 0.85;
      }

      .deep-dive-toggle:focus-visible,
      .copy-btn:focus-visible,
      .retry-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (pointer: coarse) {
        .study-tab,
        .ref-card,
        .retry-btn,
        .deep-dive-toggle,
        .copy-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleStudySheetComponent implements OnDestroy {
  private readonly bible = inject(BibleService, { optional: true });
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveSeq = 0;

  readonly verseNumber = input.required<number>();
  readonly terms = input.required<StudyTerm[]>();
  readonly crossRefs = input<CrossRefTarget[]>([]);
  readonly initialTab = input<'concepts' | 'references'>('concepts');
  readonly loading = input<boolean | undefined>(undefined);
  readonly error = input<string | null | undefined>(undefined);
  readonly jumpToCrossRef = output<{ abbrev: string; chapter: number; verse?: number }>();
  readonly closed = output<void>();
  readonly retried = output<void>();

  readonly activeTab = signal<'concepts' | 'references'>('concepts');
  readonly expandedIndices = signal<ReadonlySet<number>>(new Set());
  readonly copiedIndex = signal<number | null>(null);
  readonly resolvingRefs = signal<boolean>(false);
  readonly resolvedRefTexts = signal<Readonly<Record<string, string>>>({});

  readonly effectiveLoading = computed(
    () => this.loading() ?? (this.bible?.studyLoading() ?? false),
  );
  readonly effectiveError = computed(
    () => this.error() !== undefined ? this.error() : (this.bible?.studyError() ?? null),
  );

  readonly sheetTitle = computed(
    () => `Study & Lexicon · Verse ${this.verseNumber()}`,
  );

  constructor() {
    effect(() => {
      const tab = this.initialTab();
      untracked(() => this.activeTab.set(tab));
    });

    effect(() => {
      const list = this.crossRefs();
      const version = this.bible?.version() ?? '';
      untracked(() => {
        void this.resolveVersePreviews(list, version);
      });
    });
  }

  onTabKeydown(event: KeyboardEvent): void {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const next: 'concepts' | 'references' =
      event.key === 'Home'
        ? 'concepts'
        : event.key === 'End'
          ? 'references'
          : this.activeTab() === 'concepts'
            ? 'references'
            : 'concepts';
    this.activeTab.set(next);
    const id = next === 'concepts' ? 'study-tab-concepts' : 'study-tab-references';
    queueMicrotask(() => {
      document.getElementById(id)?.focus();
    });
  }

  resolveAbbrev(ref: CrossRefTarget): string {
    if (ref.bt && ref.bt.trim()) return ref.bt.trim().toUpperCase();
    if (ref.b && BOOK_ABBREVS[ref.b]) return BOOK_ABBREVS[ref.b];
    return '';
  }

  resolveBookNumber(ref: CrossRefTarget): number {
    if (ref.b && ref.b >= 1 && ref.b <= 66) return ref.b;
    const abbrev = this.resolveAbbrev(ref);
    const idx = BOOK_ABBREVS.indexOf(abbrev);
    return idx > 0 ? idx : 0;
  }

  refKey(ref: CrossRefTarget): string {
    return `${this.resolveBookNumber(ref)}_${ref.c}_${ref.v}_${ref.e ?? ''}`;
  }

  formatRefLabel(ref: CrossRefTarget): string {
    const abbrev = this.resolveAbbrev(ref);
    const bookNum = this.resolveBookNumber(ref);
    const bookName = this.bible
      ? this.bible.bookNameForAbbrev(abbrev, bookNum || undefined)
      : abbrev;
    const range = ref.e && ref.e > ref.v ? `${ref.v}-${ref.e}` : `${ref.v}`;
    return `${bookName} ${ref.c}:${range}`;
  }

  previewTextFor(ref: CrossRefTarget): string | null {
    return this.resolvedRefTexts()[this.refKey(ref)] ?? null;
  }

  private async resolveVersePreviews(
    refs: readonly CrossRefTarget[],
    version: string,
  ): Promise<void> {
    const seq = ++this.resolveSeq;
    if (!this.bible || !version || refs.length === 0) {
      this.resolvedRefTexts.set({});
      this.resolvingRefs.set(false);
      return;
    }

    this.resolvingRefs.set(true);
    const uniqueChapters = new Map<string, { bookNum: number; ch: number }>();
    for (const ref of refs) {
      const bookNum = this.resolveBookNumber(ref);
      if (!bookNum) continue;
      const chKey = `${bookNum}:${ref.c}`;
      if (!uniqueChapters.has(chKey)) {
        uniqueChapters.set(chKey, { bookNum, ch: ref.c });
      }
    }

    const chapterMap = new Map<string, BibleVerse[]>();
    await Promise.all(
      Array.from(uniqueChapters.entries()).map(async ([chKey, target]) => {
        const verses = await this.bible!.fetchChapterVerses(
          version,
          target.bookNum,
          target.ch,
          false,
        );
        if (verses.length > 0) {
          chapterMap.set(chKey, verses);
        }
      }),
    );

    if (seq !== this.resolveSeq) return;

    const previews: Record<string, string> = {};
    for (const ref of refs) {
      const bookNum = this.resolveBookNumber(ref);
      if (!bookNum) continue;
      const verses = chapterMap.get(`${bookNum}:${ref.c}`);
      if (!verses) continue;
      const end = ref.e && ref.e > ref.v ? ref.e : ref.v;
      const matched = verses.filter((v) => v.verse >= ref.v && v.verse <= end);
      if (matched.length > 0) {
        previews[this.refKey(ref)] =
          matched.length === 1
            ? matched[0].text
            : matched.map((v) => `${v.verse}. ${v.text}`).join(' ');
      }
    }

    this.resolvedRefTexts.set(previews);
    this.resolvingRefs.set(false);
  }

  ngOnDestroy(): void {
    if (this.copyResetTimer) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  isCardExpanded(index: number): boolean {
    if (this.terms().length === 1 && !this.expandedIndices().has(-1 - index)) {
      return this.expandedIndices().has(index) || this.hasDeepDiveContent(this.terms()[index]);
    }
    return this.expandedIndices().has(index);
  }

  toggleExpanded(index: number): void {
    const currentlyExpanded = this.isCardExpanded(index);
    const next = new Set(this.expandedIndices());
    if (currentlyExpanded) {
      next.delete(index);
      if (this.terms().length === 1) {
        next.add(-1 - index);
      }
    } else {
      next.add(index);
      next.delete(-1 - index);
    }
    this.expandedIndices.set(next);
  }

  hasDeepDiveContent(term: StudyTerm): boolean {
    return Boolean(
      term.biblical_meaning ||
        term.historical_context ||
        term.cultural_context ||
        term.citations?.length,
    );
  }

  formatOriginalMeta(term: StudyTerm): string {
    const orig = term.original_language;
    if (!orig) return '';
    return [orig.strongs, orig.transliteration]
      .filter((s): s is string => Boolean(s && s.trim()))
      .join(' · ');
  }

  isRtlLemma(term: StudyTerm, lemma: string): boolean {
    const strongs = term.original_language?.strongs ?? '';
    if (strongs.toUpperCase().startsWith('H')) return true;
    for (const ch of lemma) {
      const code = ch.codePointAt(0) ?? 0;
      if ((code >= 0x0590 && code <= 0x05ff) || (code >= 0xfb1d && code <= 0xfb4f)) {
        return true;
      }
    }
    return false;
  }

  copyConcept(term: StudyTerm, index: number): void {
    const title = term.concept_name || term.english_name || term.lemma || 'Study concept';
    const body = term.definition || term.biblical_meaning || '';
    const text = body ? `${title}: ${body}` : title;
    void navigator.clipboard?.writeText(text);
    this.copiedIndex.set(index);
    if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
    this.copyResetTimer = setTimeout(() => {
      this.copiedIndex.set(null);
      this.copyResetTimer = null;
    }, 1800);
  }

  onRetry(): void {
    this.retried.emit();
    void this.bible?.retryStudy();
  }
}
