import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { SearchInputComponent } from '../../../shared/ui/search-input.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { WordFeedItem } from '../models/words-feed.model';

@Component({
  selector: 'app-words-saved-drawer',
  standalone: true,
  imports: [ModalSheetComponent, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Saved Verses" (closed)="closed.emit()">
      <div class="saved-body">
        @if (savedCards().length > 0) {
          <app-search-input
            placeholder="Search saved verses..."
            [value]="query()"
            (valueChange)="query.set($event)"
          />

          <div class="saved-scroll" role="list" aria-label="Saved verses">
            @for (item of filteredCards(); track item.id) {
              <div
                class="saved-row"
                role="listitem"
                [class.active]="activeCardId() === item.id"
              >
                <button
                  type="button"
                  class="saved-main"
                  [attr.aria-current]="activeCardId() === item.id ? 'true' : null"
                  (click)="selected.emit(item)"
                >
                  <div class="saved-head">
                    <strong class="saved-ref">{{ item.referenceLabel }}</strong>
                    <div class="saved-meta">
                      @if (item.category || item.theme) {
                        <span class="saved-pill">{{ item.theme || item.category }}</span>
                      }
                      @if (item.resolvedVersion) {
                        <span class="saved-ver">{{ item.resolvedVersion.toUpperCase() }}</span>
                      }
                    </div>
                  </div>
                  @if (item.verseText) {
                    <p class="saved-snippet">“{{ item.verseText }}”</p>
                  }
                </button>

                <div class="saved-actions">
                  <button
                    type="button"
                    class="row-icon-btn"
                    title="Copy verse"
                    [attr.aria-label]="'Copy ' + item.referenceLabel"
                    (click)="copyItem(item)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">content_copy</span>
                  </button>
                  <button
                    type="button"
                    class="row-icon-btn"
                    title="Share verse"
                    [attr.aria-label]="'Share ' + item.referenceLabel"
                    (click)="shareItem(item)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">share</span>
                  </button>
                  <button
                    type="button"
                    class="row-icon-btn"
                    title="Open in Bible"
                    [attr.aria-label]="'Open ' + item.referenceLabel + ' in Bible'"
                    (click)="openInBible.emit(item)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">menu_book</span>
                  </button>
                  <button
                    type="button"
                    class="row-icon-btn danger"
                    title="Remove from saved"
                    [attr.aria-label]="'Remove ' + item.referenceLabel"
                    (click)="removed.emit(item)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">bookmark_remove</span>
                  </button>
                </div>
              </div>
            } @empty {
              <div class="empty-state" role="status" aria-live="polite">
                <span class="material-symbols-rounded empty-icon" aria-hidden="true">search_off</span>
                <p>No saved verses match “{{ query().trim() }}”.</p>
                <button
                  type="button"
                  class="btn-secondary"
                  (click)="query.set('')"
                >
                  Clear Search
                </button>
              </div>
            }
          </div>
        } @else {
          <div class="empty-state" role="status" aria-live="polite">
            <span class="material-symbols-rounded empty-icon" aria-hidden="true">bookmarks</span>
            <p class="empty-title">No saved verses yet</p>
            <p class="empty-sub">
              Tap the bookmark icon while reading to keep verses here for quick study.
            </p>
            <button
              type="button"
              class="btn-primary empty-cta"
              (click)="closed.emit()"
            >
              Browse Daily Word
            </button>
          </div>
        }
      </div>

      @if (savedCards().length > 0) {
        <div class="sheet-footer">
          @if (confirmingClear()) {
            <span class="confirm-text" role="status" aria-live="polite">Clear all {{ savedCards().length }} saved?</span>
            <div class="footer-btns">
              <button
                type="button"
                class="btn-secondary"
                (click)="confirmingClear.set(false)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="btn-danger"
                (click)="confirmClear()"
              >
                Confirm Clear
              </button>
            </div>
          } @else {
            <span class="saved-count">
              {{ savedCards().length }} {{ savedCards().length === 1 ? 'verse' : 'verses' }} saved
            </span>
            <div class="footer-btns">
              <button
                type="button"
                class="btn-secondary danger-outline"
                (click)="confirmingClear.set(true)"
              >
                Clear All
              </button>
              <button
                type="button"
                class="btn-primary"
                (click)="browseAll.emit()"
              >
                Browse Saved Deck
              </button>
            </div>
          }
        </div>
      }
    </app-modal-sheet>
  `,
  styles: [
    `
      .saved-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .saved-scroll {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 56dvh;
        overflow-y: auto;
        padding: 2px 4px 4px 0;
        scrollbar-width: thin;
        scrollbar-color: var(--surface-border) transparent;
      }

      .saved-scroll::-webkit-scrollbar {
        width: 5px;
      }

      .saved-scroll::-webkit-scrollbar-thumb {
        border-radius: var(--radius-pill);
        background-color: var(--surface-border);
      }

      .saved-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        min-width: 0;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .saved-row.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        border-left: var(--border-accent-bar) solid var(--accent);
      }

      .saved-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        text-align: left;
        border-radius: var(--radius-sm);
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .saved-main:active {
        opacity: 0.78;
      }

      .saved-main:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .saved-head {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .saved-ref {
        font-size: 13.5px;
        font-weight: 700;
        color: var(--on-surface);
        overflow-wrap: break-word;
      }

      .saved-meta {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .saved-pill {
        font-size: 10.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 2px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        color: var(--on-surface-muted);
      }

      .saved-ver {
        font-size: 10.5px;
        font-weight: 700;
        color: var(--on-surface-muted);
      }

      .saved-snippet {
        margin: 0;
        font-size: 12.5px;
        line-height: 1.4;
        color: var(--on-surface-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .saved-actions {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .row-icon-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .row-icon-btn:active {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }

      .row-icon-btn.danger:active {
        color: var(--error);
        background-color: var(--error-soft);
      }

      .row-icon-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .row-icon-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        gap: 8px;
        padding: 28px 16px;
        color: var(--on-surface-muted);
      }

      .empty-icon {
        font-size: 36px;
        opacity: 0.65;
      }

      .empty-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        color: var(--on-surface);
      }

      .empty-sub {
        margin: 0;
        font-size: 13px;
        max-width: 280px;
        line-height: 1.45;
      }

      .empty-cta {
        margin-top: 6px;
        flex: none;
      }

      .sheet-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        padding-top: 12px;
        border-top: 1px solid var(--surface-border);
      }

      .saved-count,
      .confirm-text {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .confirm-text {
        color: var(--error);
      }

      .footer-btns {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .btn-secondary {
        height: 36px;
        padding: 0 14px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: 12.5px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .btn-secondary:active {
        background-color: var(--surface-variant);
      }

      .btn-secondary:focus-visible,
      .btn-danger:focus-visible,
      .btn-primary:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .btn-secondary.danger-outline {
        color: var(--error);
        border-color: color-mix(in srgb, var(--error) 35%, var(--surface-border));
      }

      .btn-secondary.danger-outline:active {
        background-color: var(--error-soft);
      }

      .btn-danger {
        height: 36px;
        padding: 0 14px;
        border-radius: var(--radius-pill);
        background-color: var(--error);
        color: var(--on-error);
        font-size: 12.5px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .btn-danger:active {
        background-color: var(--error-hover);
      }

      .btn-primary {
        height: 36px;
        padding: 0 16px;
        border-radius: var(--radius-pill);
        background-color: var(--accent);
        color: var(--on-accent);
        font-size: 12.5px;
        font-weight: 600;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .btn-primary:active {
        background-color: var(--accent-pressed);
      }

      @media (hover: hover) {
        .saved-row:hover {
          border-color: var(--accent);
        }

        .row-icon-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }

        .row-icon-btn.danger:hover {
          color: var(--error);
          background-color: var(--error-soft);
        }

        .btn-secondary:hover {
          background-color: var(--surface-variant);
        }

        .btn-secondary.danger-outline:hover {
          background-color: var(--error-soft);
        }

        .btn-danger:hover {
          background-color: var(--error-hover);
        }

        .btn-primary:hover {
          background-color: var(--accent-hover);
        }
      }

      @media (pointer: coarse) {
        .row-icon-btn {
          min-width: 44px;
          min-height: 44px;
        }

        .btn-secondary,
        .btn-danger,
        .btn-primary {
          min-height: 44px;
        }
      }
    `,
  ],
})
export class WordsSavedDrawerComponent {
  private readonly toast = inject(ToastService);

  readonly savedCards = input.required<WordFeedItem[]>();
  readonly activeCardId = input<string | null>(null);

  readonly selected = output<WordFeedItem>();
  readonly openInBible = output<WordFeedItem>();
  readonly removed = output<WordFeedItem>();
  readonly cleared = output<void>();
  readonly browseAll = output<void>();
  readonly closed = output<void>();

  readonly query = signal<string>('');
  readonly confirmingClear = signal<boolean>(false);

  readonly filteredCards = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.savedCards();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.referenceLabel.toLowerCase().includes(q) ||
        (item.verseText?.toLowerCase().includes(q) ?? false) ||
        (item.category?.toLowerCase().includes(q) ?? false) ||
        (item.theme?.toLowerCase().includes(q) ?? false) ||
        (item.tags?.some((t) => t.toLowerCase().includes(q)) ?? false),
    );
  });

  async copyItem(item: WordFeedItem): Promise<void> {
    const text = this.formatVerseText(item);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        this.toast.show('Scripture copied to clipboard', 'success');
        return;
      } catch {
        // Fall through to error toast
      }
    }
    this.toast.show('Unable to copy scripture', 'error');
  }

  async shareItem(item: WordFeedItem): Promise<void> {
    const text = this.formatVerseText(item);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: item.referenceLabel, text });
        return;
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        this.toast.show('Scripture copied to clipboard', 'success');
        return;
      } catch {
        // Fall through to error toast
      }
    }
    this.toast.show('Unable to share scripture', 'error');
  }

  confirmClear(): void {
    this.confirmingClear.set(false);
    this.query.set('');
    this.cleared.emit();
  }

  private formatVerseText(item: WordFeedItem): string {
    const verse = item.verseText?.trim();
    if (!verse) return item.referenceLabel;
    const version = item.resolvedVersion?.trim().toUpperCase();
    const ref = version ? `${item.referenceLabel} (${version})` : item.referenceLabel;
    return `“${verse}” — ${ref}`;
  }
}
