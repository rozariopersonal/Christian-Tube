import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BibleVersionSelectionEvent } from '../../../shared/ui/bible-version-picker.component';
import { BibleBook } from '../models/bible.model';

@Component({
  selector: 'app-bible-sidebar',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="nav-shell"
      [class.pinned]="pinned()"
      [class.open]="isOpen()"
      [class.in-drawer]="inDrawer()"
      (mouseenter)="hovered.set(true)"
      (mouseleave)="hovered.set(false)"
    >
      @if (!isOpen()) {
        <div class="collapsed-rail">
          <button
            type="button"
            class="rail-toggle-btn"
            title="Expand & pin Bible navigator"
            aria-label="Expand & pin Bible navigator"
            (click)="togglePin()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">left_panel_open</span>
          </button>
          <span class="rail-badge" [title]="versionLabel() + ' · Ch. ' + currentChapter()">
            <span class="material-symbols-rounded rail-ic" aria-hidden="true">menu_book</span>
            <span class="rail-ch">{{ currentChapter() }}</span>
          </span>
        </div>
      }

      <aside
        class="bible-sidebar"
        [class.floating]="!inDrawer() && !pinned() && hovered()"
        [class.hidden]="!isOpen()"
        [class.in-drawer]="inDrawer()"
        aria-label="Bible books and chapters"
      >
        <div class="sidebar-header">
          <div class="sidebar-ver-row">
            <span class="sidebar-title">Bible Navigator</span>
            @if (!inDrawer()) {
              <button
                type="button"
                class="pin-btn"
                [class.active]="pinned()"
                [attr.aria-pressed]="pinned()"
                [title]="pinned() ? 'Collapse navigator (hover to expand)' : 'Keep navigator expanded'"
                [attr.aria-label]="pinned() ? 'Collapse navigator' : 'Keep navigator expanded'"
                (click)="togglePin()"
              >
                <span class="material-symbols-rounded" aria-hidden="true">
                  {{ pinned() ? 'left_panel_close' : 'keep' }}
                </span>
              </button>
            }
          </div>

          <div class="sidebar-tabs" role="group" aria-label="Filter by testament">
            <button
              type="button"
              class="sidebar-tab"
              [class.active]="testament() === 'all'"
              [attr.aria-pressed]="testament() === 'all'"
              (click)="testament.set('all')"
            >
              All
            </button>
            <button
              type="button"
              class="sidebar-tab"
              [class.active]="testament() === 'ot'"
              [attr.aria-pressed]="testament() === 'ot'"
              (click)="testament.set('ot')"
            >
              OT
            </button>
            <button
              type="button"
              class="sidebar-tab"
              [class.active]="testament() === 'nt'"
              [attr.aria-pressed]="testament() === 'nt'"
              (click)="testament.set('nt')"
            >
              NT
            </button>
          </div>
          <input
            type="search"
            class="sidebar-filter"
            [ngModel]="filter()"
            (ngModelChange)="filter.set($event)"
            placeholder="Filter books..."
            aria-label="Filter Bible books"
          />
        </div>

        <nav class="sidebar-list" aria-label="Bible books">
          @if (filteredBooks().length === 0) {
            <p class="sidebar-empty" role="status">No matching books</p>
          } @else {
            @for (b of filteredBooks(); track b.bookNumber) {
              @let isExpanded = activeExpandedBook() === b.bookNumber;
              <div>
                <button
                  type="button"
                  class="sidebar-item"
                  [class.active]="b.bookNumber === currentBookNumber()"
                  [attr.aria-expanded]="isExpanded"
                  (click)="toggleBook(b.bookNumber)"
                >
                  <span class="sidebar-ch-title">{{ b.name }}</span>
                  <span class="sidebar-count">{{ b.chapters }}</span>
                </button>
                @if (isExpanded) {
                  <div class="sidebar-ch-grid" role="group" [attr.aria-label]="b.name + ' chapters'">
                    @for (ch of chaptersFor(b.chapters); track ch) {
                      @let isCurrentCh = b.bookNumber === currentBookNumber() && ch === currentChapter();
                      <button
                        type="button"
                        class="sidebar-ch-btn"
                        [class.active]="isCurrentCh"
                        [attr.aria-current]="isCurrentCh ? 'page' : null"
                        [attr.aria-label]="b.name + ' chapter ' + ch"
                        (click)="selectChapter.emit({ bookNumber: b.bookNumber, chapter: ch })"
                      >
                        {{ ch }}
                      </button>
                    }
                  </div>
                }
              </div>
            }
          }
        </nav>
      </aside>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        position: sticky;
        top: var(--shell-top-offset);
        align-self: flex-start;
        flex-shrink: 0;
        z-index: calc(var(--z-sticky) + 5);
      }

      .nav-shell {
        position: relative;
        width: 44px;
        height: calc(100dvh - var(--shell-top-offset));
      }

      .nav-shell.pinned {
        width: 268px;
      }

      .collapsed-rail {
        width: 44px;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 10px 4px;
        border-right: 1px solid var(--reader-border, var(--surface-border));
        background-color: color-mix(in srgb, var(--reader-bg, var(--bg)) 96%, var(--on-surface) 4%);
      }

      .rail-toggle-btn,
      .pin-btn {
        width: 30px;
        height: 30px;
        border-radius: var(--radius-sm);
        display: grid;
        place-items: center;
        color: var(--reader-muted, var(--on-surface-muted));
        flex-shrink: 0;
      }

      @media (hover: hover) {
        .rail-toggle-btn:hover,
        .pin-btn:hover {
          background-color: var(--surface-variant);
          color: var(--reader-fg, var(--on-surface));
        }
      }

      .rail-toggle-btn:active,
      .pin-btn:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .sidebar-title {
        font-size: 13px;
        font-weight: 700;
        color: var(--reader-fg, var(--on-surface));
      }

      .pin-btn.active {
        color: var(--accent-text);
        background-color: var(--accent-soft);
      }

      .rail-toggle-btn .material-symbols-rounded,
      .pin-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .rail-badge {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        padding: 6px 4px;
        border-radius: var(--radius-sm);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        width: 34px;
      }

      .rail-ic {
        font-size: 16px;
      }

      .rail-ch {
        font-size: 11px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .bible-sidebar {
        width: 268px;
        height: calc(100dvh - var(--shell-top-offset));
        display: flex;
        flex-direction: column;
        border-right: 1px solid var(--reader-border, var(--surface-border));
        background-color: color-mix(in srgb, var(--reader-bg, var(--bg)) 96%, var(--on-surface) 4%);
      }

      .bible-sidebar.floating {
        position: absolute;
        top: 0;
        left: 0;
        z-index: var(--z-topbar);
        background-color: var(--reader-bg, var(--surface));
        box-shadow: var(--shadow-2);
      }

      .bible-sidebar.hidden {
        display: none;
      }

      .nav-shell.in-drawer {
        position: static;
        width: 100%;
        height: auto;
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }

      .bible-sidebar.in-drawer {
        position: static;
        top: auto;
        width: 100%;
        height: auto;
        flex: 1;
        min-height: 0;
        border-right: none;
        background-color: transparent;
      }

      .sidebar-header {
        padding: 12px 12px 10px;
        border-bottom: 1px solid var(--reader-border, var(--surface-border));
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .sidebar-ver-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        min-width: 0;
      }

      .sidebar-ver-row app-bible-version-picker {
        flex: 1;
        min-width: 0;
      }

      .sidebar-tabs {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .sidebar-tab {
        height: 32px;
        padding: 0 8px;
        border-radius: var(--radius-sm);
        font-size: 11px;
        font-weight: 700;
        flex-shrink: 0;
        color: var(--reader-muted, var(--on-surface-muted));
        background-color: var(--reader-bg, var(--bg));
        border: 1px solid var(--reader-border, var(--surface-border));
      }

      .sidebar-tab.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .sidebar-filter {
        width: 100%;
        padding: 7px 10px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--reader-border, var(--surface-border));
        background-color: var(--reader-bg, var(--bg));
        color: var(--reader-fg, var(--on-surface));
        font-size: 13px;
      }

      .sidebar-list {
        flex: 1;
        overflow-y: auto;
        padding: 8px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .sidebar-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        padding: 7px 10px;
        border-radius: var(--radius-sm);
        text-align: left;
        font-size: 13px;
        color: var(--reader-fg, var(--on-surface));
      }

      @media (hover: hover) {
        .sidebar-item:hover {
          background-color: var(--surface-hover);
        }

        .sidebar-tab:hover {
          border-color: var(--accent);
        }
      }

      .sidebar-item:active,
      .sidebar-tab:active {
        background-color: var(--accent-soft);
      }

      .sidebar-empty {
        margin: 0;
        padding: var(--space-4) var(--space-2);
        text-align: center;
        font-size: 13px;
        color: var(--reader-muted, var(--on-surface-muted));
      }

      .sidebar-item.active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-weight: 700;
      }

      .sidebar-ch-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .sidebar-count {
        font-size: 11px;
        opacity: 0.65;
        font-variant-numeric: tabular-nums;
      }

      .sidebar-ch-grid {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 4px;
        padding: 6px 6px 10px;
      }

      .sidebar-ch-btn {
        height: 28px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--reader-border, var(--surface-border));
        background-color: var(--reader-bg, var(--bg));
        color: var(--reader-fg, var(--on-surface));
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      @media (hover: hover) {
        .sidebar-ch-btn:hover {
          border-color: var(--accent);
          color: var(--accent-text);
        }
      }

      .sidebar-ch-btn:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .rail-toggle-btn:focus-visible,
      .pin-btn:focus-visible,
      .sidebar-tab:focus-visible,
      .sidebar-filter:focus-visible,
      .sidebar-item:focus-visible,
      .sidebar-ch-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .sidebar-ch-btn.active {
        background-color: var(--accent-text);
        border-color: var(--accent);
        color: var(--on-accent);
      }

      @media (pointer: coarse) {
        .rail-toggle-btn,
        .pin-btn,
        .sidebar-tab,
        .sidebar-item,
        .sidebar-ch-btn {
          min-height: var(--touch-min);
        }

        .rail-toggle-btn,
        .pin-btn {
          min-width: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleSidebarComponent {
  readonly books = input.required<BibleBook[]>();
  readonly currentBookNumber = input.required<number>();
  readonly currentChapter = input.required<number>();
  readonly versionLabel = input<string>('NASB');
  readonly inDrawer = input<boolean>(false);
  readonly selectChapter = output<{ bookNumber: number; chapter: number }>();
  readonly versionChanged = output<BibleVersionSelectionEvent>();

  readonly testament = signal<'all' | 'ot' | 'nt'>('all');
  readonly filter = signal<string>('');
  readonly manualExpanded = signal<number | null>(null);
  readonly pinned = signal<boolean>(this.readPinned());
  readonly hovered = signal<boolean>(false);

  readonly isOpen = computed(() => this.inDrawer() || this.pinned() || this.hovered());

  togglePin(): void {
    const next = !this.pinned();
    this.pinned.set(next);
    try {
      localStorage.setItem('bible_nav_pinned', next ? '1' : '0');
    } catch {
      // ignore
    }
  }

  private readPinned(): boolean {
    try {
      return localStorage.getItem('bible_nav_pinned') === '1';
    } catch {
      return false;
    }
  }

  readonly activeExpandedBook = computed(
    () => this.manualExpanded() ?? this.currentBookNumber(),
  );

  readonly filteredBooks = computed(() => {
    const test = this.testament();
    const q = this.filter().trim().toLowerCase();
    return this.books().filter((b) => {
      if (test === 'ot' && b.bookNumber > 39) return false;
      if (test === 'nt' && b.bookNumber <= 39) return false;
      if (q && !b.name.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  toggleBook(bookNumber: number): void {
    this.manualExpanded.set(
      this.activeExpandedBook() === bookNumber ? -1 : bookNumber,
    );
  }

  chaptersFor(count: number): number[] {
    return Array.from({ length: count }, (_, i) => i + 1);
  }
}
