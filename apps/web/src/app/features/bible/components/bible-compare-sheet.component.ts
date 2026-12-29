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
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { BIBLE_VERSIONS, BibleVerse } from '../models/bible.model';

interface ComparedTranslation {
  id: string;
  label: string;
  fullName: string;
  text: string;
}

const COMPARE_IDS = ['nasb', 'kjv', 'asv', 'nlt', 'web', 'msg', 'ylt'];

@Component({
  selector: 'app-bible-compare-sheet',
  standalone: true,
  imports: [CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" [title]="sheetTitle()" (closed)="closed.emit()">
      @if (loading()) {
        <div class="status-state" role="status" aria-live="polite" aria-busy="true">
          <span class="material-symbols-rounded status-icon spin" aria-hidden="true">
            progress_activity
          </span>
          <p>Loading translations...</p>
        </div>
      } @else if (error(); as errMsg) {
        <div class="status-state" role="alert">
          <span class="material-symbols-rounded status-icon" aria-hidden="true">
            error_outline
          </span>
          <p>{{ errMsg }}</p>
          <button type="button" class="retry-btn" (click)="retry()">
            <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
            Retry
          </button>
        </div>
      } @else if (items().length === 0) {
        <div class="status-state" role="status" aria-live="polite">
          <span class="material-symbols-rounded status-icon" aria-hidden="true">
            translate
          </span>
          <p>No translations available for this verse.</p>
          <button type="button" class="retry-btn" (click)="retry()">
            <span class="material-symbols-rounded" aria-hidden="true">refresh</span>
            Retry
          </button>
        </div>
      } @else {
        @if (failedCount() > 0) {
          <p class="partial-note" role="status">
            Showing {{ items().length }} of {{ totalTargets() }} translations.
          </p>
        }
        <div class="compare-list" role="list">
          @for (item of items(); track item.id) {
            <article class="compare-card" role="listitem">
              <div class="compare-head">
                <div class="head-meta">
                  <span class="ver-badge">{{ item.label }}</span>
                  <span class="muted">{{ item.fullName }}</span>
                </div>
                <button
                  type="button"
                  class="copy-btn"
                  [attr.aria-label]="
                    copiedId() === item.id
                      ? 'Copied ' + item.label
                      : 'Copy ' + item.label + ' verse'
                  "
                  (click)="copyTranslation(item)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">
                    {{ copiedId() === item.id ? 'check' : 'content_copy' }}
                  </span>
                </button>
              </div>
              <p class="compare-text">{{ item.text }}</p>
            </article>
          }
        </div>
      }
    </ca-modal-sheet>
  `,
  styles: [
    `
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
        animation: compare-spin 1s linear infinite;
      }

      @keyframes compare-spin {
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

      .partial-note {
        margin: 0;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      .compare-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: 60dvh;
        overflow-y: auto;
        padding-right: 2px;
      }

      .compare-card {
        padding: 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .compare-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 6px;
      }

      .head-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .ver-badge {
        padding: 2px 8px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 11px;
        font-weight: 700;
        flex-shrink: 0;
      }

      .muted {
        font-size: 12px;
        color: var(--on-surface-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .copy-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        flex-shrink: 0;
      }

      @media (hover: hover) {
        .copy-btn:hover {
          background-color: var(--surface);
          color: var(--accent-text);
        }

        .retry-btn:hover {
          border-color: var(--accent);
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }
      }

      .copy-btn:active,
      .retry-btn:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .copy-btn .material-symbols-rounded {
        font-size: 17px;
      }

      .copy-btn:focus-visible,
      .retry-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .compare-text {
        margin: 0;
        font-size: 14px;
        line-height: 1.55;
        color: var(--on-surface);
      }

      @media (pointer: coarse) {
        .copy-btn,
        .retry-btn {
          min-width: var(--touch-min);
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleCompareSheetComponent implements OnInit, OnDestroy {
  private readonly releases = inject(ReleaseDataService);
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;

  readonly bookNumber = input.required<number>();
  readonly chapter = input.required<number>();
  readonly verse = input.required<number>();
  readonly referenceLabel = input.required<string>();
  readonly closed = output<void>();

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<ComparedTranslation[]>([]);
  readonly failedCount = signal<number>(0);
  readonly totalTargets = signal<number>(0);
  readonly copiedId = signal<string | null>(null);

  readonly sheetTitle = computed(() => `Compare · ${this.referenceLabel()}`);

  ngOnInit(): void {
    void this.loadAll();
  }

  ngOnDestroy(): void {
    if (this.copyResetTimer) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  retry(): void {
    void this.loadAll();
  }

  copyTranslation(item: ComparedTranslation): void {
    const text = `${this.referenceLabel()} (${item.label}): ${item.text}`;
    void navigator.clipboard?.writeText(text);
    this.copiedId.set(item.id);
    if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
    this.copyResetTimer = setTimeout(() => {
      this.copiedId.set(null);
      this.copyResetTimer = null;
    }, 1800);
  }

  private async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.failedCount.set(0);
    const targets = BIBLE_VERSIONS.filter((v) => COMPARE_IDS.includes(v.id));
    this.totalTargets.set(targets.length);

    let failures = 0;
    const loaded = await Promise.all(
      targets.map(async (v) => {
        try {
          const verses = await this.releases.getJson<BibleVerse[]>(
            `bibles/${v.id}/${this.bookNumber()}/${this.chapter()}.json`,
          );
          const match = verses.find((x) => x.verse === this.verse());
          return match
            ? {
                id: v.id,
                label: v.label,
                fullName: v.fullName,
                text: match.text,
              }
            : null;
        } catch {
          failures++;
          return null;
        }
      }),
    );

    const resolved = loaded.filter((x): x is ComparedTranslation => x !== null);
    this.failedCount.set(failures);
    this.items.set(resolved);
    if (resolved.length === 0 && failures > 0) {
      this.error.set('Unable to load translations right now.');
    }
    this.loading.set(false);
  }
}
