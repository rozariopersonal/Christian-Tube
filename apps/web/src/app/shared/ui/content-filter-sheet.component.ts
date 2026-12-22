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
import { Channel } from '../../features/channels/models/channel.model';
import { ChannelService } from '../../features/channels/services/channel.service';
import { CaModalSheetComponent } from './feedback/ca-modal-sheet.component';
import { GroupAvatarComponent } from './group-avatar.component';
import { CaButtonComponent } from './primitives/ca-button.component';

export type ContentFilterWatchStatus = 'all' | 'unwatched' | 'in_progress' | 'watched';

export interface ContentFilterGroupOption {
  id: string;
  name: string;
  iconName?: string;
  iconColor?: string;
  videoCount?: number;
}

export interface ContentFilterSelection {
  watchStatus: ContentFilterWatchStatus;
  channelIds: string[];
  groupIds: string[];
}

const WATCH_STATUS_OPTIONS: ReadonlyArray<{
  value: ContentFilterWatchStatus;
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'unwatched', label: 'Unwatched' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'watched', label: 'Watched' },
];

@Component({
  selector: 'app-content-filter-sheet',
  standalone: true,
  imports: [CaModalSheetComponent, GroupAvatarComponent, CaButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet
      [open]="open()"
      accessibleLabel="Filters"
      [maxWidth]="560"
      (closed)="closed.emit()"
    >
      <div class="filter-sheet-content">
        @if (sourceChannels().length > 0 || channelOptions() !== null) {
          <div class="channel-search">
            <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
            <input
              type="search"
              class="channel-search-input"
              placeholder="Search channels"
              aria-label="Search channels"
              [value]="channelQuery()"
              (input)="onChannelQueryInput($event)"
            />
            @if (channelQuery()) {
              <button
                type="button"
                class="clear-query-btn"
                aria-label="Clear channel search"
                (click)="channelQuery.set('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>
        }

        <section class="filter-section">
          <div class="chip-wrap" role="group" aria-label="Watch status">
            @for (opt of watchStatusOptions; track opt.value) {
              <button
                type="button"
                class="pill-chip status-pill"
                [class.active]="draftWatchStatus() === opt.value"
                [attr.aria-pressed]="draftWatchStatus() === opt.value"
                (click)="draftWatchStatus.set(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
        </section>

        @if (availableGroups().length > 0) {
          <section class="filter-section">
            <div class="section-head">
              <h3 class="section-label">
                @if (draftGroupIds().length === 0) {
                  Groups ({{ availableGroups().length }})
                } @else {
                  Groups ({{ draftGroupIds().length }} selected)
                }
              </h3>
            </div>
            <div class="chip-wrap" role="group" aria-label="Groups">
              @for (group of availableGroups(); track group.id) {
                <button
                  type="button"
                  class="pill-chip group-chip"
                  [class.active]="isGroupSelected(group.id)"
                  [attr.aria-pressed]="isGroupSelected(group.id)"
                  (click)="toggleGroup(group.id)"
                >
                  <app-group-avatar
                    [iconName]="group.iconName"
                    [iconColor]="group.iconColor"
                    [size]="18"
                  />
                  <span>{{ group.name }}</span>
                </button>
              }
            </div>
          </section>
        }

        <section class="filter-section">
          @if (filteredChannels().length === 0) {
            <div class="empty-channels-wrap" role="status">
              <p class="empty-channels">
                @if (sourceChannels().length === 0) {
                  No followed channels yet.
                } @else {
                  No channels matching "{{ channelQuery() }}"
                }
              </p>
              @if (sourceChannels().length > 0 && channelQuery()) {
                <button
                  type="button"
                  class="clear-search-link"
                  (click)="channelQuery.set('')"
                >
                  Clear
                </button>
              }
            </div>
          } @else {
            <div class="channel-list" role="group" aria-label="Subscribed channels">
              @for (ch of filteredChannels(); track ch.id) {
                <button
                  type="button"
                  class="channel-row"
                  [class.selected]="isChannelSelected(ch.id)"
                  [attr.aria-pressed]="isChannelSelected(ch.id)"
                  (click)="toggleChannel(ch.id)"
                >
                  @if (ch.avatarUrl) {
                    <img class="channel-avatar" [src]="ch.avatarUrl" [alt]="ch.title" />
                  } @else {
                    <span class="channel-avatar fallback" aria-hidden="true">
                      {{ ch.title.slice(0, 1).toUpperCase() }}
                    </span>
                  }
                  <span class="channel-title">{{ ch.title }}</span>
                  <span
                    class="material-symbols-rounded check-icon"
                    [class.visible]="isChannelSelected(ch.id)"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                </button>
              }
            </div>
          }
        </section>
      </div>

      <div sheetFooter class="sheet-actions">
        @if (draftActiveCount() > 0) {
          <ca-button
            variant="ghost"
            size="md"
            label="Reset"
            (clicked)="resetDraft()"
          />
        }
        <ca-button
          variant="filled"
          size="md"
          [label]="applyLabel()"
          (clicked)="apply()"
        />
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .filter-sheet-content {
        display: flex;
        flex-direction: column;
        gap: var(--space-5);
      }

      .filter-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .section-label {
        margin: 0;
        font-size: var(--text-body-sm);
        font-weight: 700;
        letter-spacing: 0.02em;
        text-transform: uppercase;
        color: var(--on-surface-muted);
      }

      .section-count {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--accent-text);
      }

      .chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .status-pill:focus-visible,
      .group-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .status-pill:active,
      .group-chip:active {
        opacity: 0.9;
      }

      .group-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .channel-search {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--control-md);
        padding: 0 var(--space-3);
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .channel-search:focus-within {
        background-color: var(--surface);
        border-color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }

      .search-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .channel-search-input {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        outline: none;
        color: var(--on-surface);
        font-size: 14px;
      }

      .channel-search-input::-webkit-search-cancel-button {
        display: none;
      }

      .clear-query-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--control-sm);
        height: var(--control-sm);
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .clear-query-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (hover: hover) {
        .clear-query-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .clear-query-btn:active {
        background-color: var(--surface-variant);
      }

      .clear-query-btn .material-symbols-rounded {
        font-size: 16px;
      }

      @media (pointer: coarse) {
        .channel-search {
          min-height: var(--touch-min, 48px);
        }

        .clear-query-btn {
          width: var(--touch-desktop, 40px);
          height: var(--touch-desktop, 40px);
        }

        .channel-row {
          min-height: var(--touch-min, 48px);
        }
      }

      .channel-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 260px;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .channel-row {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-height: var(--control-md);
        padding: var(--space-2) 10px;
        border-radius: var(--radius-md);
        text-align: start;
        color: var(--on-surface);
        border: var(--border-hairline) solid transparent;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .channel-row:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      @media (hover: hover) {
        .channel-row:hover {
          background-color: var(--surface-hover);
        }
      }

      .channel-row:active {
        background-color: var(--surface-variant);
      }

      .channel-row.selected {
        background-color: var(--accent-soft);
        border-color: color-mix(in srgb, var(--accent) 45%, transparent);
      }

      .channel-avatar {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        object-fit: cover;
        flex-shrink: 0;
      }

      .channel-avatar.fallback {
        display: grid;
        place-items: center;
        font-size: var(--text-label-md);
        font-weight: 700;
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .channel-title {
        flex: 1;
        min-width: 0;
        font-size: var(--text-body-md);
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .check-icon {
        font-size: var(--icon-md);
        color: var(--accent-text);
        opacity: 0;
        flex-shrink: 0;
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .check-icon.visible {
        opacity: 1;
      }

      .empty-channels-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-4) 0;
      }

      .empty-channels {
        margin: 0;
        text-align: center;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .clear-search-link {
        border: none;
        background: transparent;
        color: var(--accent-text);
        font-size: var(--text-body-sm);
        font-weight: 600;
        cursor: pointer;
        padding: var(--space-1) var(--space-2);
      }

      .sheet-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-2);
        width: 100%;
      }
    `,
  ],
})
export class ContentFilterSheetComponent {
  readonly channels = inject(ChannelService);

  readonly open = input(false);
  readonly itemNoun = input('Videos');
  readonly watchStatus = input<ContentFilterWatchStatus>('all');
  readonly selectedChannelIds = input<readonly string[]>([]);
  readonly selectedGroupIds = input<readonly string[]>([]);
  readonly groups = input<readonly ContentFilterGroupOption[]>([]);
  readonly channelOptions = input<readonly Channel[] | null>(null);

  readonly applied = output<ContentFilterSelection>();
  readonly closed = output<void>();

  readonly watchStatusOptions = WATCH_STATUS_OPTIONS;
  readonly draftWatchStatus = signal<ContentFilterWatchStatus>('all');
  readonly draftChannelIds = signal<string[]>([]);
  readonly draftGroupIds = signal<string[]>([]);
  readonly channelQuery = signal('');

  readonly availableGroups = computed(() =>
    this.groups().filter((g) => g.videoCount === undefined || g.videoCount > 0),
  );

  readonly sourceChannels = computed<readonly Channel[]>(() => {
    const override = this.channelOptions();
    return override !== null ? override : this.channels.subscribedChannels();
  });

  readonly filteredChannels = computed(() => {
    const query = this.channelQuery().trim().toLowerCase();
    const list = this.sourceChannels();
    if (!query) return list;
    return list.filter((ch) => ch.title.toLowerCase().includes(query));
  });

  readonly draftActiveCount = computed(
    () =>
      (this.draftWatchStatus() !== 'all' ? 1 : 0) +
      this.draftChannelIds().length +
      this.draftGroupIds().length,
  );

  readonly applyLabel = computed(() =>
    this.draftActiveCount() === 0 ? `Show all ${this.itemNoun()}` : 'Apply',
  );

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => {
          this.draftWatchStatus.set(this.watchStatus());
          this.draftChannelIds.set([...this.selectedChannelIds()]);
          this.draftGroupIds.set([...this.selectedGroupIds()]);
          this.channelQuery.set('');
        });
      }
    });
  }

  isGroupSelected(groupId: string): boolean {
    return this.draftGroupIds().includes(groupId);
  }

  isChannelSelected(channelId: string): boolean {
    return this.draftChannelIds().includes(channelId);
  }

  toggleGroup(groupId: string): void {
    this.draftGroupIds.update((ids) =>
      ids.includes(groupId)
        ? ids.filter((id) => id !== groupId)
        : [...ids, groupId],
    );
  }

  toggleChannel(channelId: string): void {
    this.draftChannelIds.update((ids) =>
      ids.includes(channelId)
        ? ids.filter((id) => id !== channelId)
        : [...ids, channelId],
    );
  }

  onChannelQueryInput(event: Event): void {
    this.channelQuery.set((event.target as HTMLInputElement).value);
  }

  resetDraft(): void {
    this.draftWatchStatus.set('all');
    this.draftChannelIds.set([]);
    this.draftGroupIds.set([]);
    this.channelQuery.set('');
  }

  apply(): void {
    this.applied.emit({
      watchStatus: this.draftWatchStatus(),
      channelIds: [...this.draftChannelIds()],
      groupIds: [...this.draftGroupIds()],
    });
    this.closed.emit();
  }
}
