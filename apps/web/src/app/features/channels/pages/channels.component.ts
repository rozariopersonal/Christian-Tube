import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { CaEmptyStateComponent } from '../../../shared/ui/feedback/ca-empty-state.component';
import { CaSkeletonComponent } from '../../../shared/ui/feedback/ca-skeleton.component';
import { LanguageDropdownComponent } from '../../../shared/ui/language-dropdown.component';
import {
  canonicalLanguageCode,
  languageMetaFromCode,
} from '../../../shared/ui/language-meta';
import { ChannelCardComponent } from '../components/channel-card.component';
import {
  ChannelModalCompletedEvent,
  ChannelRequestModalComponent,
} from '../components/channel-request-modal.component';
import {
  Channel,
  ChannelRequest,
  channelLanguageCodes,
} from '../models/channel.model';
import { ChannelService } from '../services/channel.service';

export type ChannelStatusFilter =
  | 'all'
  | 'favourites'
  | 'following'
  | 'active'
  | 'suspended';

export interface ChannelLanguageSection {
  key: string;
  label: string;
  isOther: boolean;
  channels: Channel[];
}

@Component({
  selector: 'app-channels-page',
  standalone: true,
  imports: [
    FormsModule,
    LanguageDropdownComponent,
    ChannelCardComponent,
    ChannelRequestModalComponent,
    CaEmptyStateComponent,
    CaSkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscapeKey()',
  },
  template: `
    <div class="channels-page max-width-box max-width-box--standard">
      <header class="header-row">
        <h1 class="font-display">
          {{ auth.isAdmin() ? 'Channel Administration' : 'Channels' }}
        </h1>
        <div class="header-actions">
          @if (auth.isAdmin()) {
            <button
              type="button"
              class="pill-chip active"
              (click)="openModal('add')"
            >
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">add_circle</span>
              Add Channel
            </button>
          } @else {
            <button
              type="button"
              class="pill-chip active"
              (click)="openModal('request')"
            >
              <span class="material-symbols-rounded btn-icon" aria-hidden="true">playlist_add</span>
              Request Channel
            </button>
          }
        </div>
      </header>

      @if (feedbackBanner(); as banner) {
        <div
          class="feedback-banner"
          [class.error]="banner.isError"
          [attr.role]="banner.isError ? 'alert' : 'status'"
        >
          <span>{{ banner.message }}</span>
          <button
            type="button"
            class="banner-close"
            aria-label="Dismiss"
            (click)="feedbackBanner.set(null)"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      }

      @if (auth.isAdmin()) {
        <div class="tab-bar" role="tablist" aria-label="Channel management sections">
          <button
            type="button"
            class="tab-btn"
            role="tab"
            [attr.aria-selected]="activeTab() === 'browse'"
            [class.active]="activeTab() === 'browse'"
            (click)="activeTab.set('browse')"
          >
            Channels
            <span class="tab-badge">{{ channelService.channels().length }}</span>
          </button>
          <button
            type="button"
            class="tab-btn"
            role="tab"
            [attr.aria-selected]="activeTab() === 'requests'"
            [class.active]="activeTab() === 'requests'"
            (click)="activeTab.set('requests')"
          >
            Requests
            @if (pendingCount() > 0) {
              <span class="tab-badge accent">{{ pendingCount() }}</span>
            }
          </button>
        </div>
      }

      @if (!auth.isAdmin() || activeTab() === 'browse') {
        <div class="controls">
          <div class="search-box">
            <span class="material-symbols-rounded" aria-hidden="true">search</span>
            <input
              type="search"
              placeholder="Search channels..."
              aria-label="Search channels"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
            />
            @if (search()) {
              <button
                type="button"
                class="clear-search-btn"
                aria-label="Clear channel search"
                (click)="search.set('')"
              >
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            }
          </div>

          <app-language-dropdown
            [selectedLanguages]="selectedLanguages()"
            [availableLanguages]="languages()"
            [itemCounts]="languageCounts()"
            itemNoun="channels"
            headerTitle="Channel Languages"
            (languagesChange)="selectedLanguages.set($event)"
          />
        </div>

        <div class="status-filter-row" role="group" aria-label="Channel status filter">
          @for (chip of statusFilterChips(); track chip.id) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="statusFilter() === chip.id"
              [attr.aria-pressed]="statusFilter() === chip.id"
              (click)="statusFilter.set(chip.id)"
            >
              {{ chip.label }}
            </button>
          }
        </div>

        @if (channelService.isLoading() && channelService.channels().length === 0) {
          <div class="channels-skeleton-grid" aria-busy="true">
            <span class="sr-only" role="status" aria-live="polite">Loading channels...</span>
            @for (n of [1, 2, 3, 4, 5, 6]; track n) {
              <ca-skeleton preset="videoCard" />
            }
          </div>
        } @else if (filteredChannels().length === 0) {
          <div class="empty-wrap">
            <ca-empty-state
              icon="tv_off"
              title="No channels found"
              description="Try adjusting your search or language filter."
            />
            @if (search().trim().length >= 2) {
              <button
                type="button"
                class="pill-chip active empty-cta"
                (click)="openModal(auth.isAdmin() ? 'add' : 'request', search().trim())"
              >
                <span class="material-symbols-rounded btn-icon" aria-hidden="true">
                  {{ auth.isAdmin() ? 'add_circle' : 'playlist_add' }}
                </span>
                {{
                  auth.isAdmin()
                    ? 'Search "' + search().trim() + '" on YouTube to Add'
                    : 'Request "' + search().trim() + '" on YouTube'
                }}
              </button>
            }
          </div>
        } @else {
          @for (section of groupedChannels(); track section.key) {
            <section class="language-section">
              <h2 class="section-heading">
                <span>{{ section.label }}</span>
                <span class="section-count">{{ section.channels.length }}</span>
              </h2>
              <div class="channels-grid">
                @for (ch of section.channels; track ch.id) {
                  <app-channel-card
                    [channel]="ch"
                    [isAdmin]="auth.isAdmin()"
                    [isFavourite]="channelService.isFavourite(ch.id)"
                    (subscribeToggled)="channelService.toggleSubscribe($event)"
                    (favouriteToggled)="channelService.toggleFavourite($event)"
                    (suspendToggled)="channelService.toggleChannelActive($event)"
                    (deleteRequested)="channelToDelete.set($event)"
                  />
                }
              </div>
            </section>
          }
        }
      } @else {
        <div class="requests-list">
          @if (
            channelService.isLoadingRequests() &&
            channelService.channelRequests().length === 0
          ) {
            <div class="requests-skeleton" aria-busy="true">
              <span class="sr-only" role="status" aria-live="polite">Loading channel requests...</span>
              @for (n of [1, 2, 3]; track n) {
                <ca-skeleton preset="listTile" />
              }
            </div>
          } @else if (channelService.channelRequests().length === 0) {
            <ca-empty-state icon="inbox" title="No channel requests yet." />
          } @else {
            @for (req of channelService.channelRequests(); track req.id) {
              <div class="request-row">
                <div class="req-details">
                  <strong>{{ req.channelName }}</strong>
                  <p class="req-url">{{ req.channelUrl }}</p>
                  @if (req.notes && req.notes !== req.channelName) {
                    <p class="req-notes">{{ req.notes }}</p>
                  }
                  <p class="req-meta">Requested by: {{ req.submittedBy }}</p>
                </div>
                <div class="req-actions">
                  <span
                    class="status-badge"
                    [class.approved]="req.status === 'APPROVED'"
                    [class.rejected]="req.status === 'REJECTED'"
                  >
                    {{ req.status }}
                  </span>
                  @if (req.status === 'PENDING') {
                    <button
                      type="button"
                      class="pill-chip active"
                      [attr.aria-busy]="isRequestBusy(req.id)"
                      [disabled]="isRequestBusy(req.id)"
                      (click)="approveRequest(req)"
                    >
                      {{ isRequestBusy(req.id) ? 'Working...' : 'Approve' }}
                    </button>
                    <button
                      type="button"
                      class="pill-chip"
                      [attr.aria-busy]="isRequestBusy(req.id)"
                      [disabled]="isRequestBusy(req.id)"
                      (click)="openRejectModal(req)"
                    >
                      Reject
                    </button>
                  }
                </div>
              </div>
            }
          }
        </div>
      }

      @if (channelToDelete(); as target) {
        <div class="confirm-backdrop" (click)="channelToDelete.set(null)">
          <div class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-channel-title" (click)="$event.stopPropagation()">
            <h3 id="delete-channel-title">Delete Channel?</h3>
            <p>
              Are you sure you want to permanently delete
              <strong>{{ target.title }}</strong> and all of its videos?
            </p>
            <div class="confirm-actions">
              <button type="button" class="pill-chip" (click)="channelToDelete.set(null)">
                Cancel
              </button>
              <button type="button" class="pill-chip danger-btn" (click)="confirmDelete()">
                Delete
              </button>
            </div>
          </div>
        </div>
      }

      @if (requestToReject(); as req) {
        <div
          class="confirm-backdrop"
          (click)="!isRequestBusy(req.id) && requestToReject.set(null)"
        >
          <form
            class="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-request-title"
            (click)="$event.stopPropagation()"
            (ngSubmit)="confirmReject()"
          >
            <h3 id="reject-request-title">Reject Channel Request</h3>
            <p>
              Reject <strong>{{ req.channelName }}</strong>?
            </p>
            <input
              type="text"
              name="rejectReason"
              class="reject-input"
              aria-label="Reason for rejection"
              placeholder="Reason for rejection (optional)"
              [ngModel]="rejectReason()"
              (ngModelChange)="rejectReason.set($event)"
              [disabled]="isRequestBusy(req.id)"
            />
            <div class="confirm-actions">
              <button
                type="button"
                class="pill-chip"
                [disabled]="isRequestBusy(req.id)"
                (click)="requestToReject.set(null)"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="pill-chip danger-btn"
                [disabled]="isRequestBusy(req.id)"
              >
                {{ isRequestBusy(req.id) ? 'Rejecting...' : 'Reject' }}
              </button>
            </div>
          </form>
        </div>
      }

      @if (modalMode(); as mode) {
        <app-channel-request-modal
          [mode]="mode"
          [initialQuery]="modalInitialQuery()"
          (completed)="onModalCompleted($event)"
          (closed)="modalMode.set(null)"
        />
      }
    </div>
  `,
  styles: [
    `
      .channels-page {
        padding-top: 16px;
        padding-bottom: 32px;
      }

      .header-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }

      .header-row h1 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }

      .header-actions {
        display: flex;
        gap: 8px;
        align-items: center;
      }

      .btn-icon {
        font-size: 18px;
      }

      .feedback-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px;
        margin-bottom: 14px;
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
        font-size: 13px;
        font-weight: 500;
      }

      .feedback-banner.error {
        background-color: var(--error-soft);
        border-color: color-mix(in srgb, var(--error) 35%, transparent);
        color: var(--error);
      }

      .banner-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: var(--radius-pill);
        background: transparent;
        color: inherit;
        cursor: pointer;
        padding: 2px;
      }

      .banner-close:focus-visible,
      .tab-btn:focus-visible,
      .clear-search-btn:focus-visible,
      .reject-input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .tab-bar {
        display: flex;
        gap: 8px;
        border-bottom: 1px solid var(--surface-border);
        margin-bottom: 16px;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .tab-bar::-webkit-scrollbar {
        display: none;
      }

      .tab-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 10px 14px;
        font-size: 14px;
        font-weight: 600;
        color: var(--on-surface-muted);
        border-bottom: 2px solid transparent;
      }

      .tab-btn.active {
        color: var(--accent-text);
        border-bottom-color: var(--accent);
      }

      @media (hover: hover) {
        .tab-btn:hover:not(.active) {
          color: var(--on-surface);
          background-color: var(--surface-hover);
        }

        .banner-close:hover,
        .clear-search-btn:hover {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .tab-btn:active,
      .banner-close:active,
      .clear-search-btn:active {
        opacity: 0.78;
      }

      .tab-badge {
        padding: 1px 7px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        font-size: 11px;
        font-weight: 700;
      }

      .tab-badge.accent {
        background-color: var(--accent);
        color: var(--on-accent);
      }

      .controls {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 16px;
      }

      .search-box {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 12px;
        height: 42px;
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        transition: border-color var(--dur-fast) var(--ease-standard);
      }

      .search-box:focus-within {
        border-color: var(--accent);
      }

      .search-box input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
      }

      .clear-search-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: var(--radius-pill);
        background: transparent;
        color: var(--on-surface-muted);
        cursor: pointer;
        padding: 2px;
      }

      .channels-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 16px;
      }

      @media (max-width: 599px) {
        .channels-grid {
          grid-template-columns: 1fr;
          gap: 10px;
        }
      }

      .language-section + .language-section {
        margin-top: 24px;
      }

      .section-heading {
        margin: 0 0 12px;
        font-size: 16px;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .section-count {
        padding: 1px 8px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: 12px;
        font-weight: 600;
      }

      .empty-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
      }

      .empty-cta {
        margin-top: -4px;
        margin-bottom: 16px;
      }

      .channels-skeleton-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 16px;
      }

      @media (max-width: 599px) {
        .channels-skeleton-grid {
          grid-template-columns: 1fr;
          gap: 10px;
        }
      }

      .requests-skeleton {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }

      .requests-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .request-row {
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: 12px 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .req-details {
        flex: 1;
        min-width: 200px;
      }

      .req-url,
      .req-notes,
      .req-meta {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--on-surface-muted);
        overflow-wrap: anywhere;
      }

      .status-badge {
        padding: 4px 10px;
        border-radius: var(--radius-pill);
        font-size: 12px;
        font-weight: 600;
        background-color: var(--surface-variant);
      }

      .status-badge.approved {
        color: var(--accent-text);
      }

      .status-badge.rejected {
        color: var(--error);
      }

      .empty-msg {
        text-align: center;
        color: var(--on-surface-muted);
        padding: 32px 0;
      }

      .status-filter-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 14px;
      }

      .req-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .confirm-backdrop {
        position: fixed;
        inset: 0;
        background: var(--barrier);
        display: grid;
        place-items: center;
        padding: 16px;
        z-index: var(--z-modal-backdrop);
      }

      .confirm-modal {
        width: 100%;
        max-width: 400px;
        background: var(--surface-elevated);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .confirm-modal h3 {
        margin: 0;
        font-size: 17px;
      }

      .confirm-modal p {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .reject-input {
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .reject-input:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .confirm-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }

      .danger-btn {
        background-color: var(--error);
        border-color: var(--error);
        color: var(--on-error);
      }
    `,
  ],
})
export class ChannelsComponent implements OnInit {
  readonly channelService = inject(ChannelService);
  readonly auth = inject(AuthService);
  private readonly prefs = inject(ContentPreferencesService);
  private readonly route = inject(ActivatedRoute);

  readonly activeTab = signal<'browse' | 'requests'>('browse');
  readonly requestedTab = signal<string | null>(null);
  readonly requestedKind = signal<string | null>(null);
  readonly search = signal<string>('');
  readonly selectedLanguages = signal<string[]>(this.auth.isAdmin() ? this.prefs.preferredLanguages() : []);
  readonly statusFilter = signal<ChannelStatusFilter>('all');
  readonly modalMode = signal<'request' | 'add' | null>(null);
  readonly modalInitialQuery = signal<string>('');
  readonly channelToDelete = signal<Channel | null>(null);
  readonly requestToReject = signal<ChannelRequest | null>(null);
  readonly rejectReason = signal<string>('');
  readonly busyRequestIds = signal<ReadonlySet<string>>(new Set());
  readonly feedbackBanner = signal<{ message: string; isError: boolean } | null>(
    null,
  );

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const tab = params.get('tab')?.trim().toLowerCase() ?? null;
      const kind = params.get('kind')?.trim().toLowerCase() ?? null;
      this.requestedTab.set(tab);
      this.requestedKind.set(kind);
      this.applyRouteParams(tab, kind);
    });

    effect(() => {
      const isAdmin = this.auth.isAdmin();
      this.selectedLanguages.set(isAdmin ? this.prefs.preferredLanguages() : []);
      if (!isAdmin) {
        const currentStatus = untracked(() => this.statusFilter());
        if (currentStatus === 'active' || currentStatus === 'suspended') {
          this.statusFilter.set('all');
        }
      }
    });

    effect(() => {
      const isAdmin = this.auth.isAdmin();
      const tab = this.requestedTab();
      const kind = this.requestedKind();
      untracked(() => {
        if (isAdmin) {
          void this.channelService.fetchAdminChannels();
          void this.channelService.fetchRequests();
          if (tab === 'requests') {
            this.activeTab.set('requests');
          } else if (tab === 'browse' || tab === 'channels') {
            this.activeTab.set('browse');
          }
          if (kind === 'active' || kind === 'suspended') {
            this.statusFilter.set(kind);
          }
        } else {
          this.activeTab.set('browse');
          void this.channelService.fetchChannels();
        }
      });
    });
  }

  private applyRouteParams(tab: string | null, kind: string | null): void {
    if (tab === 'requests' && this.auth.isAdmin()) {
      this.activeTab.set('requests');
    } else if (tab === 'browse' || tab === 'channels') {
      this.activeTab.set('browse');
    }

    if (kind === 'all' || kind === 'favourites' || kind === 'following') {
      this.statusFilter.set(kind);
    } else if ((kind === 'active' || kind === 'suspended') && this.auth.isAdmin()) {
      this.statusFilter.set(kind);
    }
  }

  readonly pendingCount = computed(
    () =>
      this.channelService
        .channelRequests()
        .filter((r) => r.status === 'PENDING').length,
  );

  readonly statusFilterChips = computed<
    readonly { id: ChannelStatusFilter; label: string }[]
  >(() => {
    const base: { id: ChannelStatusFilter; label: string }[] = [
      { id: 'all', label: 'All' },
      { id: 'favourites', label: 'Favourites' },
      { id: 'following', label: 'Following' },
    ];
    if (this.auth.isAdmin()) {
      base.push(
        { id: 'active', label: 'Active' },
        { id: 'suspended', label: 'Suspended' },
      );
    }
    return base;
  });

  readonly languageCounts = computed(() => {
    const counts: Record<string, number> = {
      All: this.channelService.channels().length,
    };
    for (const c of this.channelService.channels()) {
      const codes = new Set(
        channelLanguageCodes(c).map((code) => canonicalLanguageCode(code)),
      );
      for (const code of codes) {
        counts[code] = (counts[code] ?? 0) + 1;
      }
    }
    return counts;
  });

  readonly languages = computed(() => {
    const counts = this.languageCounts();
    return Object.keys(counts)
      .filter((k) => k !== 'All')
      .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  });

  readonly filteredChannels = computed(() => {
    const q = this.search().trim().toLowerCase();
    const selLangs = this.selectedLanguages();
    const allLangs = selLangs.length === 0 || selLangs.includes('All');
    const langSet = new Set(
      selLangs.map((l) => canonicalLanguageCode(l).toLowerCase()),
    );
    const st = this.statusFilter();
    const favSet = new Set(this.channelService.favouriteIds());
    const subSet = new Set(this.channelService.subscribedIds());
    const list = this.auth.isAdmin()
      ? this.channelService.channels()
      : this.channelService.rankedChannels();
    return list.filter((c) => {
      if (st === 'favourites' && !favSet.has(c.id)) return false;
      if (st === 'following' && !subSet.has(c.id) && !c.isSubscribed) {
        return false;
      }
      if (this.auth.isAdmin()) {
        if (st === 'active' && !c.isActive) return false;
        if (st === 'suspended' && c.isActive) return false;
      }
      const rawCodes = channelLanguageCodes(c);
      const canonicalCodes = rawCodes.map((code) =>
        canonicalLanguageCode(code).toLowerCase(),
      );
      if (!allLangs && !canonicalCodes.some((code) => langSet.has(code))) {
        return false;
      }
      if (q) {
        const matchesText =
          c.title.toLowerCase().includes(q) ||
          (c.description?.toLowerCase().includes(q) ?? false);
        const matchesLanguage = rawCodes.some((raw) => {
          const canonical = canonicalLanguageCode(raw).toLowerCase();
          const meta = languageMetaFromCode(canonical);
          return (
            raw.toLowerCase().includes(q) ||
            canonical.includes(q) ||
            meta.englishName.toLowerCase().includes(q) ||
            meta.nativeName.toLowerCase().includes(q)
          );
        });
        if (!matchesText && !matchesLanguage) {
          return false;
        }
      }
      return true;
    });
  });

  readonly groupedChannels = computed<ChannelLanguageSection[]>(() => {
    const preferredOrder = this.prefs
      .preferredLanguages()
      .map((l) => canonicalLanguageCode(l).toLowerCase())
      .filter((code) => code && code !== 'all');
    const preferredRank = new Map<string, number>();
    preferredOrder.forEach((code, idx) => {
      if (!preferredRank.has(code)) preferredRank.set(code, idx);
    });

    const buckets = new Map<string, Channel[]>();
    for (const channel of this.filteredChannels()) {
      const codes = channelLanguageCodes(channel);
      let sectionKey = 'other';
      if (codes.length > 0) {
        const canonicals = codes.map((c) => canonicalLanguageCode(c).toLowerCase());
        const preferredMatch = canonicals.find((c) => preferredRank.has(c));
        sectionKey = preferredMatch ?? canonicals[0];
      }
      const existing = buckets.get(sectionKey);
      if (existing) existing.push(channel);
      else buckets.set(sectionKey, [channel]);
    }

    const sections: ChannelLanguageSection[] = [];
    for (const [key, channels] of buckets.entries()) {
      if (key === 'other') {
        sections.push({
          key: 'other',
          label: 'Other languages',
          isOther: true,
          channels,
        });
      } else {
        const meta = languageMetaFromCode(key);
        sections.push({
          key,
          label: meta.englishName,
          isOther: false,
          channels,
        });
      }
    }

    sections.sort((a, b) => {
      if (a.isOther !== b.isOther) return a.isOther ? 1 : -1;
      const rankA = preferredRank.get(a.key);
      const rankB = preferredRank.get(b.key);
      if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
      if (rankA !== undefined) return -1;
      if (rankB !== undefined) return 1;
      return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
    });

    return sections;
  });

  ngOnInit(): void {
    void this.channelService.loadSubscriptions();
  }

  openModal(mode: 'request' | 'add', initialQuery = ''): void {
    this.feedbackBanner.set(null);
    this.modalInitialQuery.set(initialQuery);
    this.modalMode.set(mode);
  }

  onEscapeKey(): void {
    const req = this.requestToReject();
    if (req) {
      if (!this.isRequestBusy(req.id)) {
        this.requestToReject.set(null);
      }
    } else if (this.channelToDelete()) {
      this.channelToDelete.set(null);
    }
  }

  onModalCompleted(ev: ChannelModalCompletedEvent): void {
    this.modalMode.set(null);
    this.feedbackBanner.set({
      message:
        ev.mode === 'add'
          ? `Added "${ev.channelName}" and started video ingestion.`
          : `Request submitted for "${ev.channelName}".`,
      isError: false,
    });
  }

  isRequestBusy(id: string): boolean {
    return this.busyRequestIds().has(id);
  }

  async approveRequest(req: ChannelRequest): Promise<void> {
    if (this.isRequestBusy(req.id)) return;
    this.setRequestBusy(req.id, true);
    try {
      const res = await this.channelService.approveRequest(req.id);
      this.feedbackBanner.set({
        message: res.ok
          ? `Approved "${req.channelName}" and started video ingestion.`
          : res.error || 'Failed to approve request.',
        isError: !res.ok,
      });
    } finally {
      this.setRequestBusy(req.id, false);
    }
  }

  openRejectModal(req: ChannelRequest): void {
    this.rejectReason.set('');
    this.requestToReject.set(req);
  }

  async confirmReject(): Promise<void> {
    const req = this.requestToReject();
    if (!req || this.isRequestBusy(req.id)) return;
    this.setRequestBusy(req.id, true);
    try {
      const res = await this.channelService.rejectRequest(
        req.id,
        this.rejectReason(),
      );
      this.requestToReject.set(null);
      this.feedbackBanner.set({
        message: res.ok
          ? `Rejected request for "${req.channelName}".`
          : res.error || 'Failed to reject request.',
        isError: !res.ok,
      });
    } finally {
      this.setRequestBusy(req.id, false);
    }
  }

  async confirmDelete(): Promise<void> {
    const target = this.channelToDelete();
    if (!target) return;
    await this.channelService.removeChannel(target.id);
    this.channelToDelete.set(null);
  }

  private setRequestBusy(id: string, busy: boolean): void {
    this.busyRequestIds.update((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
