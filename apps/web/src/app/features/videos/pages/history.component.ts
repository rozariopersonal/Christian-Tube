import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { ToastService } from '../../../shared/ui/toast.service';
import { VideoCardComponent } from '../../../shared/ui/video-card.component';
import { VideoLibraryService } from '../services/video-library.service';

@Component({
  selector: 'app-history-page',
  standalone: true,
  imports: [RouterLink, VideoCardComponent, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="library-page max-width-box max-width-box--standard">
      <header class="page-head">
        <div>
          <h1 class="font-display">Watch History</h1>
          <p class="sub">{{ history().length }} {{ history().length === 1 ? 'video' : 'videos' }} watched</p>
        </div>
        @if (history().length > 0) {
          <button
            type="button"
            class="pill-chip"
            (click)="clearConfirmOpen.set(true)"
          >
            <span class="material-symbols-rounded btn-icon">delete_sweep</span>
            Clear History
          </button>
        }
      </header>

      @if (history().length > 0) {
        <div class="search-bar">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            class="search-input"
            placeholder="Search watch history..."
            aria-label="Search watch history"
            [value]="searchQuery()"
            (input)="onSearchInput($event)"
          />
          @if (searchQuery()) {
            <button
              type="button"
              class="clear-search-btn"
              aria-label="Clear search"
              (click)="clearSearch()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
      }

      @if (history().length === 0) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon">history</span>
          <h2>Your watch history is empty</h2>
          <p class="muted">Videos you watch will appear here with resume progress.</p>
          <a class="pill-chip active" routerLink="/feed">Explore Videos</a>
        </div>
      } @else if (filteredHistory().length === 0) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon">search_off</span>
          <h2>No matching videos</h2>
          <p class="muted">No videos in your watch history match "{{ searchQuery().trim() }}".</p>
          <button type="button" class="pill-chip" (click)="clearSearch()">Clear Search</button>
        </div>
      } @else {
        <div class="video-grid">
          @for (entry of filteredHistory(); track entry.video.id) {
            <div class="history-item">
              <app-video-card [video]="entry.video" />
              <button
                type="button"
                class="remove-link"
                (click)="removeItem(entry.video.id)"
              >
                Remove from history
              </button>
            </div>
          }
        </div>
      }
    </div>

    @if (clearConfirmOpen()) {
      <app-modal-sheet
        title="Clear watch history?"
        (closed)="clearConfirmOpen.set(false)"
      >
        <p class="confirm-copy">
          This will remove all watched videos and reset your resume progress.
        </p>
        <div class="confirm-actions">
          <button
            type="button"
            class="pill-chip"
            (click)="clearConfirmOpen.set(false)"
          >
            Cancel
          </button>
          <button
            type="button"
            class="pill-chip confirm-danger"
            (click)="confirmClearHistory()"
          >
            Clear History
          </button>
        </div>
      </app-modal-sheet>
    }
  `,
  styles: [
    `
      .library-page {
        padding-top: 16px;
        padding-bottom: 40px;
      }

      .page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 18px;
      }

      .page-head h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .sub,
      .muted {
        margin: 2px 0 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .btn-icon {
        font-size: 18px;
      }

      .search-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        margin-bottom: 18px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-pill);
      }

      .search-bar:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 20px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .search-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--on-surface);
        font-size: 14px;
      }

      .search-input:focus:not(:focus-visible) {
        outline: none;
      }

      .search-input::placeholder {
        color: var(--on-surface-muted);
      }

      .clear-search-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 2px;
        border: 0;
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        border-radius: var(--radius-pill);
      }

      @media (hover: hover) {
        .clear-search-btn:hover {
          color: var(--on-surface);
        }
      }

      .clear-search-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .video-grid {
        display: grid;
        gap: 24px 16px;
        grid-template-columns: 1fr;
      }

      @media (min-width: 600px) {
        .video-grid {
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        }
      }

      .history-item {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .remove-link {
        align-self: flex-start;
        font-size: 12px;
        color: var(--on-surface-muted);
      }

      @media (hover: hover) {
        .remove-link:hover {
          color: var(--error);
        }
      }

      .state-card {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 36px 24px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        text-align: center;
      }

      .state-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .confirm-copy {
        margin: 0;
        font-size: 14px;
        color: var(--on-surface-muted);
        line-height: 1.5;
      }

      .confirm-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 8px;
      }

      .confirm-danger {
        background-color: var(--error);
        border-color: var(--error);
        color: var(--on-error);
      }
    `,
  ],
})
export class HistoryComponent {
  readonly library = inject(VideoLibraryService);
  private readonly toast = inject(ToastService);

  readonly searchQuery = signal('');
  readonly clearConfirmOpen = signal(false);

  readonly history = this.library.currentProfileHistory;

  readonly filteredHistory = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const items = this.history();
    if (!query) return items;
    return items.filter(
      (entry) =>
        entry.video.title.toLowerCase().includes(query) ||
        entry.video.channelTitle.toLowerCase().includes(query),
    );
  });

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }

  removeItem(videoId: string): void {
    this.library.removeFromHistory(videoId);
    this.toast.show('Removed from watch history', 'info');
  }

  confirmClearHistory(): void {
    this.clearConfirmOpen.set(false);
    this.library.clearHistory();
    this.searchQuery.set('');
    this.toast.show('Watch history cleared', 'success');
  }
}
