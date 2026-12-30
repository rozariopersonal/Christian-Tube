import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { BOOK_ABBREVS, BibleVerse, CrossRefTarget } from '../models/bible.model';
import { BibleService } from '../services/bible.service';

@Component({
  selector: 'app-bible-cross-refs-sheet',
  standalone: true,
  imports: [CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" [title]="sheetTitle()" (closed)="closed.emit()">
      @if (effectiveLoading()) {
        <div class="status-state" role="status" aria-live="polite" aria-busy="true">
          <span class="material-symbols-rounded status-icon spin" aria-hidden="true">
            progress_activity
          </span>
          <p>Loading cross-references...</p>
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
      } @else if (refs().length === 0) {
        <div class="status-state" role="status" aria-live="polite">
          <span class="material-symbols-rounded status-icon" aria-hidden="true">
            link_off
          </span>
          <p>No cross-references for this verse.</p>
        </div>
      } @else {
        <p class="count-label">
          {{ refs().length }} cross-reference{{ refs().length === 1 ? '' : 's' }}
        </p>
        <div class="ref-list" role="list">
          @for (r of refs(); track refKey(r) + '-' + $index) {
            @let label = formatRefLabel(r);
            @let preview = previewTextFor(r);
            @let abbrev = resolveAbbrev(r);
            <button
              type="button"
              class="ref-card"
              role="listitem"
              [attr.aria-label]="'Jump to ' + label"
              (click)="jumpTo.emit({ abbrev, chapter: r.c, verse: r.v })"
            >
              <div class="ref-head">
                <span class="ref-badge">{{ label }}</span>
                <span class="material-symbols-rounded ref-arrow" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
              @if (preview) {
                <p class="ref-text">{{ preview }}</p>
              } @else if (resolving()) {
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
    </ca-modal-sheet>
  `,
  styles: [
    `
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
        animation: xref-spin 1s linear infinite;
      }

      @keyframes xref-spin {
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

      .ref-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 60dvh;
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

        .retry-btn:hover {
          border-color: var(--accent);
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }
      }

      .ref-card:active,
      .retry-btn:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .ref-card:focus-visible,
      .retry-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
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

      @media (pointer: coarse) {
        .ref-card,
        .retry-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleCrossRefsSheetComponent {
  private readonly bible = inject(BibleService, { optional: true });
  private resolveSeq = 0;

  readonly referenceLabel = input.required<string>();
  readonly refs = input.required<CrossRefTarget[]>();
  readonly loading = input<boolean | undefined>(undefined);
  readonly error = input<string | null | undefined>(undefined);
  readonly jumpTo = output<{ abbrev: string; chapter: number; verse?: number }>();
  readonly closed = output<void>();
  readonly retried = output<void>();

  readonly resolving = signal<boolean>(false);
  readonly resolvedTexts = signal<Readonly<Record<string, string>>>({});

  readonly effectiveLoading = computed(
    () => this.loading() ?? (this.bible?.crossRefsLoading() ?? false),
  );
  readonly effectiveError = computed(
    () => this.error() !== undefined ? this.error() : (this.bible?.crossRefsError() ?? null),
  );

  readonly sheetTitle = computed(
    () => `Cross-References · ${this.referenceLabel()}`,
  );

  constructor() {
    effect(() => {
      const list = this.refs();
      const version = this.bible?.version() ?? '';
      untracked(() => {
        void this.resolveVersePreviews(list, version);
      });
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
    return this.resolvedTexts()[this.refKey(ref)] ?? null;
  }

  private async resolveVersePreviews(
    refs: readonly CrossRefTarget[],
    version: string,
  ): Promise<void> {
    const seq = ++this.resolveSeq;
    if (!this.bible || !version || refs.length === 0) {
      this.resolvedTexts.set({});
      this.resolving.set(false);
      return;
    }

    this.resolving.set(true);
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

    this.resolvedTexts.set(previews);
    this.resolving.set(false);
  }

  onRetry(): void {
    this.retried.emit();
    void this.bible?.retryCrossRefs();
  }
}
