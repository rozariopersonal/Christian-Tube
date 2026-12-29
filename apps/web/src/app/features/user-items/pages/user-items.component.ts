import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import {
  SyncUserItem,
  UserItemsSyncService,
} from '../../../core/services/user-items-sync.service';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { CaButtonComponent } from '../../../shared/ui/primitives/ca-button.component';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { CaSearchBarComponent } from '../../../shared/ui/inputs/ca-search-bar.component';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';

export type UserItemTypeFilter = 'all' | SyncUserItem['itemType'];
export type UserItemFeatureFilter = 'all' | SyncUserItem['feature'];

export interface UserItemSourceRoute {
  readonly commands: string[];
  readonly queryParams?: Record<string, string>;
}

const TYPE_OPTIONS: ReadonlyArray<{
  value: UserItemTypeFilter;
  label: string;
  icon: string;
}> = [
  { value: 'all', label: 'All', icon: 'apps' },
  { value: 'highlight', label: 'Highlights', icon: 'ink_highlighter' },
  { value: 'bookmark', label: 'Bookmarks', icon: 'bookmarks' },
  { value: 'note', label: 'Notes', icon: 'edit_note' },
  { value: 'text_range', label: 'Text Ranges', icon: 'format_ink_highlighter' },
];

const FEATURE_OPTIONS: ReadonlyArray<{
  value: UserItemFeatureFilter;
  label: string;
}> = [
  { value: 'all', label: 'All Sources' },
  { value: 'bible', label: 'Bible' },
  { value: 'book', label: 'Books' },
  { value: 'article', label: 'Articles' },
  { value: 'video', label: 'Videos' },
  { value: 'short', label: 'Shorts' },
];

@Component({
  selector: 'app-user-items',
  standalone: true,
  imports: [FormsModule, RouterLink, CaButtonComponent, CaChipComponent, CaSearchBarComponent, CaEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-width-box user-items-page max-width-box--standard">
      <header class="page-head">
        <div class="head-copy">
          <h1 class="font-display">Saved Items</h1>
          <p class="subtitle">
            Highlights, bookmarks, and notes synced across your devices
          </p>
        </div>

        @if (auth.currentUser()) {
          <div class="head-actions">
            <span
              class="sync-pill"
              [class.is-syncing]="itemsSync.isSyncing()"
              [class.is-error]="!!itemsSync.syncError()"
              [class.is-pending]="!itemsSync.isSyncing() && itemsSync.pendingCount() > 0"
              role="status"
              aria-live="polite"
            >
              <span class="material-symbols-rounded sync-ico" aria-hidden="true">
                @if (itemsSync.isSyncing()) {
                  sync
                } @else if (itemsSync.syncError()) {
                  cloud_off
                } @else if (itemsSync.pendingCount() > 0) {
                  cloud_upload
                } @else {
                  cloud_done
                }
              </span>
              <span>{{ syncStatusLabel() }}</span>
            </span>

            <ca-button
              variant="outlined"
              size="sm"
              leadingIcon="refresh"
              label="Sync"
              ariaLabel="Sync saved items"
              [loading]="itemsSync.isSyncing()"
              (clicked)="syncNow()"
            />
          </div>
        }
      </header>

      @if (!auth.currentUser()) {
        <section class="state-card" aria-label="Sign in required">
          <span class="material-symbols-rounded state-ico" aria-hidden="true">
            cloud_sync
          </span>
          <h2>Sign in to view synced items</h2>
          <p class="muted">
            Your Bible highlights, bookmarks, book annotations, and video notes sync automatically when you sign in.
          </p>
          <a class="ca-link-btn variant-filled size-sm" routerLink="/bible">Open Bible</a>
        </section>
      } @else {
        @if (itemsSync.syncError(); as errMsg) {
          <div class="error-banner" role="alert">
            <span class="material-symbols-rounded error-ico" aria-hidden="true">error</span>
            <p class="error-text">{{ errMsg }}</p>
            <div class="error-actions">
              <ca-button
                variant="ghost"
                size="sm"
                label="Dismiss"
                (clicked)="itemsSync.clearSyncError()"
              />
              <ca-button
                variant="filled"
                size="sm"
                label="Retry"
                (clicked)="syncNow()"
              />
            </div>
          </div>
        }

        @if (lastDeletedItem(); as deleted) {
          <div class="undo-bar" role="status" aria-live="polite">
            <span>Removed "{{ itemReference(deleted) }}".</span>
            <ca-button variant="ghost" size="sm" class="undo-btn" label="Undo" (clicked)="undoDelete()" />
          </div>
        }

        <div class="controls-bar">
          <ca-search-bar
            class="filter-search"
            placeholder="Search saved items..."
            ariaLabel="Search saved items"
            [value]="searchQuery()"
            (valueChange)="searchQuery.set($event)"
          />

          <div class="type-tabs" role="tablist" aria-label="Filter by item type">
            @for (opt of typeOptions; track opt.value) {
              <button
                type="button"
                role="tab"
                class="tab-chip"
                [class.active]="typeFilter() === opt.value"
                [attr.aria-selected]="typeFilter() === opt.value"
                (click)="typeFilter.set(opt.value)"
              >
                <span>{{ opt.label }}</span>
                <span class="count-badge">{{ countForType(opt.value) }}</span>
              </button>
            }
          </div>

          <div class="feature-strip" role="group" aria-label="Filter by source">
            @for (opt of featureOptions; track opt.value) {
              <ca-chip
                variant="filter"
                [label]="opt.label"
                [selected]="featureFilter() === opt.value"
                (clicked)="featureFilter.set(opt.value)"
              />
            }
          </div>
        </div>

        @if (itemsSync.isSyncing() && allItems().length === 0) {
          <div class="skeleton-list" aria-busy="true" aria-label="Loading saved items">
            @for (_ of [1, 2, 3, 4]; track $index) {
              <div class="sk-card"></div>
            }
          </div>
        } @else if (allItems().length === 0) {
          <section class="state-card" aria-label="No saved items">
            <span class="material-symbols-rounded state-ico" aria-hidden="true">
              bookmarks
            </span>
            <h2>No saved items yet</h2>
            <p class="muted">
              Highlight verses, bookmark chapters, or save notes while reading and watching. They will appear here automatically.
            </p>
            <div class="empty-links">
              <a class="ca-link-btn variant-filled size-sm" routerLink="/bible">Read Bible</a>
              <a class="ca-link-btn variant-outlined size-sm" routerLink="/library">Browse Library</a>
            </div>
          </section>
        } @else if (filteredItems().length === 0) {
          <ca-empty-state
            icon="search_off"
            title="No matching items"
            description="Try adjusting your search or filter selections."
            actionLabel="Clear Filters"
            (actionClick)="clearFilters()"
          />
        } @else {
          <section class="items-list" aria-label="Saved items list">
            @for (item of filteredItems(); track item.id) {
              <article class="item-card">
                <div class="item-main">
                  <div class="item-meta">
                    @if (item.color) {
                      <span
                        class="color-dot"
                        [style.background-color]="item.color"
                        aria-hidden="true"
                      ></span>
                    }
                    <span class="meta-badge">{{ featureLabel(item.feature) }}</span>
                    <span class="meta-badge subtle">{{ typeLabel(item.itemType) }}</span>
                    @if (isPending(item.id)) {
                      <span class="meta-badge pending">Pending</span>
                    }
                  </div>

                  <div class="item-title-row">
                    <strong class="item-ref">{{ itemReference(item) }}</strong>
                    @if (formattedDate(item.updatedAt); as dateText) {
                      <span class="item-date">{{ dateText }}</span>
                    }
                  </div>

                  @if (item.text) {
                    <p class="item-text">{{ item.text }}</p>
                  }

                  @if (item.contextText) {
                    <p class="item-context">{{ item.contextText }}</p>
                  }
                </div>

                <div class="item-actions">
                  @if (sourceRoute(item); as link) {
                    <a
                      class="icon-btn"
                      [routerLink]="link.commands"
                      [queryParams]="link.queryParams"
                      [attr.aria-label]="'Open ' + itemReference(item)"
                      title="Open source"
                    >
                      <span class="material-symbols-rounded" aria-hidden="true">
                        open_in_new
                      </span>
                    </a>
                  }
                  <button
                    type="button"
                    class="icon-btn danger"
                    [attr.aria-label]="'Delete ' + itemReference(item)"
                    title="Delete item"
                    (click)="deleteItem(item)"
                  >
                    <span class="material-symbols-rounded" aria-hidden="true">delete</span>
                  </button>
                </div>
              </article>
            }
          </section>
        }
      }
    </div>
  `,
  styles: [
    `
      .user-items-page {
        min-width: 0;
        padding-top: var(--space-3);
        padding-bottom: var(--space-10);
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .page-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-3);
      }

      .head-copy {
        min-width: 0;
        flex: 1 1 200px;
      }

      .page-head h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        line-height: 1.2;
        font-weight: 700;
        color: var(--on-surface);
      }

      .subtitle {
        margin: 4px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .head-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .sync-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .sync-pill.is-pending {
        border-color: var(--accent);
        color: var(--accent-text);
        background-color: var(--accent-soft);
      }

      .sync-pill.is-error {
        border-color: color-mix(in srgb, var(--error) 45%, transparent);
        background-color: var(--error-soft);
        color: var(--error);
      }

      .sync-ico {
        font-size: 16px;
      }

      .sync-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px var(--space-3);
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
        font-weight: 600;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .sync-btn:hover:not(:disabled) {
          border-color: var(--accent);
          background-color: var(--surface-hover);
          color: var(--accent-text);
        }
      }

      .sync-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      .sync-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .error-banner {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        padding: var(--space-3) 14px;
        border-radius: var(--radius-md);
        border: 1px solid color-mix(in srgb, var(--error) 35%, transparent);
        background-color: var(--error-soft);
        color: var(--on-surface);
      }

      .error-ico {
        color: var(--error);
        font-size: 20px;
        flex-shrink: 0;
      }

      .error-text {
        flex: 1 1 200px;
        margin: 0;
        font-size: var(--text-body-sm);
        overflow-wrap: anywhere;
      }

      .error-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .undo-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: 10px 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface-elevated);
        border: 1px solid var(--surface-border);
        box-shadow: var(--shadow-1);
        color: var(--on-surface);
        font-size: var(--text-body-sm);
      }

      .undo-btn {
        font-size: var(--text-body-sm);
        font-weight: 700;
        color: var(--accent-text);
        padding: var(--space-1) 10px;
        border-radius: var(--radius-pill);
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .undo-btn:hover {
          background-color: var(--accent-soft);
        }
      }

      .controls-bar {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .filter-box {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 0 var(--space-3);
        min-height: 40px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .filter-box:focus-within {
        border-color: var(--accent);
        outline: 2px solid var(--accent-soft);
        outline-offset: 1px;
      }

      .filter-ico {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .filter-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
        outline: none;
      }

      .clear-btn {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .clear-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }
      }

      .type-tabs,
      .feature-strip {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .tab-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: var(--control-sm, 32px);
        padding: 0 var(--space-3);
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-size: var(--text-label-md);
        font-weight: 500;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .tab-chip.active {
        background-color: var(--accent-text);
        border-color: var(--accent-text);
        color: var(--on-accent);
      }

      .count-badge {
        padding: 1px 6px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: var(--text-label-sm);
        font-weight: 700;
      }

      .tab-chip.active .count-badge {
        background-color: var(--surface);
        color: var(--accent-text);
      }

      .feature-chip {
        padding: 5px 10px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--surface);
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
        font-weight: 600;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .feature-chip:hover:not(.active) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .feature-chip.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .items-list,
      .skeleton-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sk-card {
        height: 92px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
      }

      .item-card {
        min-width: 0;
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding: 14px;
        border-radius: var(--radius-md);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .item-card:hover {
          border-color: color-mix(in srgb, var(--accent) 35%, var(--surface-border));
          box-shadow: var(--shadow-1);
        }
      }

      .item-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .item-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .color-dot {
        width: 10px;
        height: 10px;
        border-radius: var(--radius-pill);
        flex-shrink: 0;
      }

      .meta-badge {
        padding: 2px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-label-sm);
        font-weight: 700;
      }

      .meta-badge.subtle {
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
      }

      .meta-badge.pending {
        border: 1px solid var(--accent);
      }

      .item-title-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px;
      }

      .item-ref {
        font-size: var(--text-title-sm);
        color: var(--on-surface);
        overflow-wrap: anywhere;
      }

      .item-date {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .item-text {
        margin: 0;
        font-size: var(--text-body-sm);
        line-height: 1.5;
        color: var(--on-surface);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .item-context {
        margin: 0;
        padding: 6px 10px;
        border-left: 2px solid var(--accent);
        border-radius: var(--radius-xs);
        background-color: var(--accent-soft);
        font-size: var(--text-label-md);
        color: var(--on-surface);
        overflow-wrap: anywhere;
      }

      .item-actions {
        display: flex;
        align-items: center;
        gap: var(--space-1);
        flex-shrink: 0;
      }

      .icon-btn {
        width: 34px;
        height: 34px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        color: var(--on-surface-muted);
        text-decoration: none;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .icon-btn:hover {
          background-color: var(--surface-variant);
          color: var(--on-surface);
        }

        .icon-btn.danger:hover {
          background-color: var(--error-soft);
          color: var(--error);
        }
      }

      .sync-btn:focus-visible,
      .clear-btn:focus-visible,
      .feature-chip:focus-visible,
      .pill-chip:focus-visible,
      .undo-btn:focus-visible,
      .icon-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .state-card {
        width: 100%;
        max-width: 460px;
        margin: var(--space-6) auto;
        padding: var(--space-6);
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
      }

      .state-ico {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .state-card h2 {
        margin: 0;
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .muted {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .empty-links {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }

      @media (max-width: 360px) {
        .item-card {
          flex-direction: column;
        }

        .item-actions {
          align-self: flex-end;
        }
      }
    `,
  ],
})
export class UserItemsComponent {
  readonly auth = inject(AuthService);
  readonly itemsSync = inject(UserItemsSyncService);
  private readonly toast = inject(CaToastService);

  readonly typeOptions = TYPE_OPTIONS;
  readonly featureOptions = FEATURE_OPTIONS;

  readonly typeFilter = signal<UserItemTypeFilter>('all');
  readonly featureFilter = signal<UserItemFeatureFilter>('all');
  readonly searchQuery = signal('');
  readonly lastDeletedItem = signal<SyncUserItem | null>(null);

  readonly allItems = computed<SyncUserItem[]>(() =>
    this.itemsSync.mergedItems(),
  );

  readonly filteredItems = computed<SyncUserItem[]>(() => {
    const type = this.typeFilter();
    const feature = this.featureFilter();
    const q = this.searchQuery().trim().toLowerCase();
    return this.allItems().filter((item) => {
      if (type !== 'all' && item.itemType !== type) return false;
      if (feature !== 'all' && item.feature !== feature) return false;
      if (!q) return true;
      return (
        this.itemReference(item).toLowerCase().includes(q) ||
        (item.text ?? '').toLowerCase().includes(q) ||
        (item.contextText ?? '').toLowerCase().includes(q) ||
        item.feature.toLowerCase().includes(q) ||
        item.itemType.toLowerCase().includes(q)
      );
    });
  });

  readonly syncStatusLabel = computed<string>(() => {
    if (this.itemsSync.isSyncing()) return 'Syncing…';
    if (this.itemsSync.syncError()) return 'Sync issue';
    const pending = this.itemsSync.pendingCount();
    if (pending > 0) return `${pending} pending`;
    if (this.itemsSync.lastSyncedAt()) return 'Synced';
    return 'Ready';
  });

  countForType(type: UserItemTypeFilter): number {
    const items = this.allItems();
    if (type === 'all') return items.length;
    return items.filter((item) => item.itemType === type).length;
  }

  isPending(itemId: string): boolean {
    return Boolean(this.itemsSync.pendingItems()[itemId]);
  }

  syncNow(): void {
    void this.itemsSync.pullAndFlush(true);
  }

  clearFilters(): void {
    this.typeFilter.set('all');
    this.featureFilter.set('all');
    this.searchQuery.set('');
  }

  deleteItem(item: SyncUserItem): void {
    this.lastDeletedItem.set(item);
    this.itemsSync.deleteItemOptimistically(item);
    this.toast.show(`Removed "${this.itemReference(item)}"`, 'info');
  }

  undoDelete(): void {
    const item = this.lastDeletedItem();
    if (!item) return;
    this.itemsSync.restoreItem(item);
    this.lastDeletedItem.set(null);
    this.toast.show(`Restored "${this.itemReference(item)}"`, 'success');
  }

  featureLabel(feature: SyncUserItem['feature']): string {
    switch (feature) {
      case 'bible':
        return 'Bible';
      case 'book':
        return 'Book';
      case 'article':
        return 'Article';
      case 'video':
        return 'Video';
      case 'short':
        return 'Short';
    }
  }

  typeLabel(itemType: SyncUserItem['itemType']): string {
    switch (itemType) {
      case 'highlight':
        return 'Highlight';
      case 'bookmark':
        return 'Bookmark';
      case 'note':
        return 'Note';
      case 'text_range':
        return 'Text Range';
    }
  }

  itemReference(item: SyncUserItem): string {
    if (item.feature === 'bible' && item.book && item.chapter) {
      if (item.verseStart) {
        const range =
          item.verseEnd && item.verseEnd > item.verseStart
            ? `${item.verseStart}-${item.verseEnd}`
            : String(item.verseStart);
        return `${item.book} ${item.chapter}:${range}`;
      }
      return `${item.book} ${item.chapter}`;
    }
    if (item.feature === 'book') {
      const ref = this.parseBookTarget(item);
      if (ref.bookId) {
        return ref.chapter
          ? `${ref.bookId} · Chapter ${ref.chapter}`
          : ref.bookId;
      }
    }
    return item.targetId || `${this.featureLabel(item.feature)} ${this.typeLabel(item.itemType)}`;
  }

  sourceRoute(item: SyncUserItem): UserItemSourceRoute | null {
    if (item.feature === 'bible') {
      if (item.book && item.chapter) {
        if (item.versionId) {
          return {
            commands: item.verseStart
              ? ['/bible', item.versionId, item.book, String(item.chapter), String(item.verseStart)]
              : ['/bible', item.versionId, item.book, String(item.chapter)],
          };
        }
        return {
          commands: ['/bible'],
          queryParams: {
            book: item.book,
            chapter: String(item.chapter),
            ...(item.verseStart ? { verse: String(item.verseStart) } : {}),
          },
        };
      }
      return { commands: ['/bible'] };
    }
    if (item.feature === 'book') {
      const ref = this.parseBookTarget(item);
      if (ref.bookId) {
        return {
          commands: ref.chapter
            ? ['/books', ref.bookId, 'chapter', String(ref.chapter)]
            : ['/books', ref.bookId],
        };
      }
      return null;
    }
    if (item.feature === 'article') {
      const parts = item.targetId.split(':');
      const id = parts[0] === 'article' && parts[1] ? parts[1] : item.targetId;
      const lang = parts[0] === 'article' && parts[2] ? parts[2] : undefined;
      return id
        ? {
            commands: ['/article', id],
            ...(lang ? { queryParams: { lang } } : {}),
          }
        : { commands: ['/articles'] };
    }
    if (item.feature === 'video' && item.targetId) {
      return { commands: ['/watch', item.targetId] };
    }
    if (item.feature === 'short') {
      return item.targetId
        ? { commands: ['/shorts'], queryParams: { shortId: item.targetId } }
        : { commands: ['/shorts'] };
    }
    return null;
  }

  sourceLink(item: SyncUserItem): string[] | null {
    return this.sourceRoute(item)?.commands ?? null;
  }

  private parseBookTarget(item: SyncUserItem): { bookId: string; chapter?: number } {
    let bookId = item.book?.trim() || '';
    let chapter =
      typeof item.chapter === 'number' && Number.isFinite(item.chapter)
        ? item.chapter
        : undefined;
    if ((!bookId || chapter === undefined) && item.targetId.startsWith('book:')) {
      const parts = item.targetId.split(':');
      if (!bookId && parts[1]) {
        bookId = parts[1].trim();
      }
      if (chapter === undefined && parts[2]) {
        const parsed = Number(parts[2].trim());
        if (Number.isFinite(parsed)) {
          chapter = parsed;
        }
      }
    }
    return { bookId, chapter };
  }

  formattedDate(iso: string): string {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(new Date(ms));
    } catch {
      return '';
    }
  }
}
