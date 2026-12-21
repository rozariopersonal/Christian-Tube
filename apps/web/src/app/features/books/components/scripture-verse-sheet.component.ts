import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { BibleVersionPickerComponent } from '../../../shared/ui/bible-version-picker.component';
import { BibleVersionSelectionService } from '../../../core/services/bible-version-selection.service';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import {
  BOOK_ABBREVS,
  BibleVerse,
  LANGUAGE_TO_BIBLE_VERSIONS,
} from '../../bible/models/bible.model';
import { OnlineBibleService } from '../../bible/services/online-bible.service';
import { ParsedScriptureRef } from '../services/scripture-ref-parser.service';

@Component({
  selector: 'app-scripture-verse-sheet',
  standalone: true,
  imports: [ModalSheetComponent, BibleVersionPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet [title]="sheetTitle()" titleIcon="menu_book" (closed)="closed.emit()">
      <div class="ver-row">
        <app-bible-version-picker
          contextKey="books"
          [maxSelections]="1"
          (selectionChanged)="switchVersion($event.primary)"
        />
      </div>

      @if (loading()) {
        <p class="status-msg" role="status" aria-live="polite">Loading verse...</p>
      } @else if (error()) {
        <div class="status-box" role="alert">
          <p class="status-msg status-error">{{ error() }}</p>
          <button type="button" class="pill-chip active" (click)="retry()">
            <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
            Retry
          </button>
        </div>
      } @else if (matchedVerses().length === 0) {
        <p class="status-msg" role="status">
          Verse not found in {{ versionId().toUpperCase() }}.
        </p>
      } @else {
        @if (fallbackFrom(); as originalVer) {
          <div class="notice-banner" role="status">
            Showing {{ versionId().toUpperCase() }} fallback — unavailable in
            {{ originalVer.toUpperCase() }}.
          </div>
        }
        <div class="verses-box">
          @for (v of matchedVerses(); track v.verse) {
            <p class="verse-line">
              <sup class="v-num">{{ v.verse }}</sup>
              <span>{{ v.text }}</span>
            </p>
          }
        </div>

        <div class="sheet-actions">
          <button
            type="button"
            class="pill-chip"
            aria-live="polite"
            (click)="copyVerses()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">
              {{ copied() ? 'check' : 'content_copy' }}
            </span>
            {{ copied() ? 'Copied' : 'Copy' }}
          </button>
          <button type="button" class="pill-chip active" (click)="openInBible()">
            <span class="material-symbols-rounded" aria-hidden="true">menu_book</span>
            Open in Bible
          </button>
        </div>
      }
    </app-modal-sheet>
  `,
  styles: [
    `
      .ver-row {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }

      .status-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-4) 0;
      }

      .status-msg {
        margin: 0;
        padding: 20px 0;
        text-align: center;
        color: var(--on-surface-muted);
      }

      .status-box .status-msg {
        padding: 0;
      }

      .status-error {
        color: var(--error);
      }

      .notice-banner {
        margin-bottom: var(--space-2);
        padding: 8px 12px;
        border-radius: var(--radius-md);
        background-color: var(--warning-soft);
        border: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
      }

      .verses-box {
        padding: 12px 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        max-height: 45dvh;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .verse-line {
        margin: 0;
        font-size: 15px;
        line-height: 1.6;
      }

      .v-num {
        font-weight: 700;
        color: var(--accent);
        margin-right: 4px;
      }

      .sheet-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: var(--space-3);
      }

      @media (hover: hover) {
        .pill-chip:not(.active):hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border-strong);
        }

        .pill-chip.active:hover {
          border-color: var(--accent-hover);
        }
      }

      .pill-chip:active {
        opacity: 0.85;
      }

      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (pointer: coarse) {
        .sheet-actions .pill-chip,
        .status-box .pill-chip {
          min-height: var(--touch-min);
          padding-inline: var(--space-4);
        }
      }
    `,
  ],
})
export class ScriptureVerseSheetComponent implements OnInit, OnDestroy {
  private readonly releases = inject(ReleaseDataService);
  private readonly versionSelection = inject(BibleVersionSelectionService);
  private readonly onlineBible = inject(OnlineBibleService);
  private readonly router = inject(Router);

  readonly ref = input.required<ParsedScriptureRef>();
  readonly language = input<string | undefined>(undefined);
  readonly closed = output<void>();

  readonly versionId = signal<string>('nasb');
  readonly fallbackFrom = signal<string | null>(null);
  readonly verses = signal<BibleVerse[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly copied = signal<boolean>(false);
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  readonly sheetTitle = computed(() => {
    const r = this.ref();
    const range =
      r.endVerse && r.endVerse > r.startVerse
        ? `${r.startVerse}-${r.endVerse}`
        : `${r.startVerse}`;
    return `${r.bookName} ${r.chapter}:${range}`;
  });

  readonly matchedVerses = computed(() => {
    const r = this.ref();
    const end = r.endVerse ?? r.startVerse;
    return this.verses().filter(
      (v) => v.verse >= r.startVerse && v.verse <= end,
    );
  });

  ngOnInit(): void {
    const saved = this.versionSelection.getPrimaryVersion('books');
    const lang = this.language()?.trim().toLowerCase();
    if (lang && lang !== 'en' && lang !== 'all') {
      const candidates = LANGUAGE_TO_BIBLE_VERSIONS[lang] ?? [];
      if (candidates.length > 0 && !candidates.includes(saved)) {
        this.versionId.set(candidates[0]);
      } else {
        this.versionId.set(saved);
      }
    } else {
      this.versionId.set(saved);
    }
    void this.load();
  }

  ngOnDestroy(): void {
    if (this.copiedTimer) {
      clearTimeout(this.copiedTimer);
      this.copiedTimer = null;
    }
  }

  switchVersion(id: string): void {
    this.fallbackFrom.set(null);
    this.versionId.set(id);
    void this.load();
  }

  retry(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.fallbackFrom.set(null);
    const r = this.ref();
    const requested = this.versionId();
    try {
      const data = this.onlineBible.isOnlineVersion(requested)
        ? await this.onlineBible.fetchChapter(requested, r.bookNumber, r.chapter)
        : await this.releases.getJson<BibleVerse[]>(
            `bibles/${requested}/${r.bookNumber}/${r.chapter}.json`,
          );
      this.verses.set(data);
    } catch {
      if (requested !== 'kjv') {
        try {
          const fallback = await this.releases.getJson<BibleVerse[]>(
            `bibles/kjv/${r.bookNumber}/${r.chapter}.json`,
          );
          this.fallbackFrom.set(requested);
          this.versionId.set('kjv');
          this.verses.set(fallback);
          return;
        } catch {
          // fall through to error
        }
      }
      this.error.set('Unable to load verse text.');
    } finally {
      this.loading.set(false);
    }
  }

  copyVerses(): void {
    const text = this.matchedVerses()
      .map((v) => `${v.verse} ${v.text}`)
      .join(' ');
    void navigator.clipboard?.writeText(
      `${this.sheetTitle()} (${this.versionId().toUpperCase()}) — ${text}`,
    );
    this.copied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.copied.set(false);
      this.copiedTimer = null;
    }, 2000);
  }

  openInBible(): void {
    const r = this.ref();
    const abbrev = BOOK_ABBREVS[r.bookNumber] || String(r.bookNumber);
    this.closed.emit();
    void this.router.navigate(['/bible'], {
      queryParams: {
        version: this.versionId(),
        book: abbrev,
        chapter: r.chapter,
        verse: r.startVerse,
      },
    });
  }
}
