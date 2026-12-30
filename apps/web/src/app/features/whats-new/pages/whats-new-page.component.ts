import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  MarkdownBlock,
  WhatsNewAction,
  WhatsNewBadge,
  formatWhatsNewVersion,
  isInternalRoute,
  parseSimpleMarkdown,
  whatsNewBadgeLabel,
} from '../models/whats-new.models';
import { WhatsNewService } from '../services/whats-new.service';

@Component({
  selector: 'app-whats-new-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="whats-new-page">
      <header class="page-head">
        <div class="head-copy">
          <h1 class="font-display">What&rsquo;s New</h1>
          <p class="subtitle">Highlights from your ChristianApp updates.</p>
        </div>

        @if (service.latestRelease(); as latest) {
          @if (!service.isVersionSeen(latest.version)) {
            <button
              type="button"
              class="mark-seen-btn"
              (click)="markLatestSeen(latest.version)"
            >
              Mark as seen
            </button>
          } @else {
            <span class="seen-pill" aria-label="Latest version marked as seen">
              <span class="material-symbols-rounded" aria-hidden="true">check_circle</span>
              Up to date
            </span>
          }
        }
      </header>

      @if (service.usedCache()) {
        <div class="status-banner" role="status">
          Showing saved release notes while offline.
        </div>
      }

      @if (service.loading() && service.releases().length === 0) {
        <div class="state-card" role="status" aria-live="polite" aria-busy="true">
          Loading release notes&hellip;
        </div>
      } @else if (service.error() && service.releases().length === 0) {
        <div class="state-card" role="alert">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">
            error_outline
          </span>
          <p>{{ service.error() }}</p>
          <button type="button" class="retry-btn" (click)="reload()">Retry</button>
        </div>
      } @else if (service.releases().length === 0) {
        <div class="state-card">
          <span class="material-symbols-rounded state-icon" aria-hidden="true">
            new_releases
          </span>
          <h2>No release notes yet</h2>
          <p>Check back soon for highlights from the latest updates.</p>
        </div>
      } @else {
        <div class="releases-stack">
          @for (release of (showHistory() ? service.releases() : service.recentReleases()); track release.version) {
            <section class="release-group" [attr.aria-label]="'Version ' + formatVersion(release.version)">
              <div class="release-head">
                <span class="version-pill">{{ formatVersion(release.version) }}</span>
                @if (service.isUnseenVersion(release.version)) {
                  <span class="unseen-dot" aria-label="Unseen update">New</span>
                }
              </div>

              @if (release.items.length === 0) {
                <p class="empty-release">Minor improvements and maintenance.</p>
              } @else {
                <div class="items-list">
                  @for (item of release.items; track item.id) {
                    <article
                      class="feature-card"
                      [class.expanded]="expandedKey() === itemKey(release.version, item.id)"
                    >
                      <button
                        type="button"
                        class="feature-trigger"
                        [disabled]="!hasDetails(item)"
                        [attr.aria-expanded]="hasDetails(item) ? expandedKey() === itemKey(release.version, item.id) : null"
                        [attr.aria-controls]="hasDetails(item) ? 'page-item-detail-' + itemKey(release.version, item.id) : null"
                        (click)="toggle(release.version, item.id)"
                      >
                        <div class="feature-head">
                          <span class="feature-title">{{ item.title }}</span>
                          <span class="badge-pill" [attr.data-badge]="item.badge">
                            {{ badgeLabel(item.badge) }}
                          </span>
                          @if (hasDetails(item)) {
                            <span class="material-symbols-rounded chevron" aria-hidden="true">
                              {{
                                expandedKey() === itemKey(release.version, item.id)
                                  ? 'keyboard_arrow_up'
                                  : 'keyboard_arrow_down'
                              }}
                            </span>
                          }
                        </div>
                        @if (item.summary) {
                          <p class="feature-summary">{{ item.summary }}</p>
                        }
                      </button>

                      @if (expandedKey() === itemKey(release.version, item.id)) {
                        <div class="feature-detail" [id]="'page-item-detail-' + itemKey(release.version, item.id)">
                          @if (item.detail) {
                            <div class="detail-body">
                              @for (block of markdownBlocks(item.detail); track $index) {
                                @if (block.type === 'list') {
                                  <ul class="detail-list">
                                    @for (li of block.items; track $index) {
                                      <li>
                                        @for (span of li; track $index) {
                                          @if (span.bold) {
                                            <strong>{{ span.text }}</strong>
                                          } @else {
                                            {{ span.text }}
                                          }
                                        }
                                      </li>
                                    }
                                  </ul>
                                } @else {
                                  <p>
                                    @for (span of block.spans; track $index) {
                                      @if (span.bold) {
                                        <strong>{{ span.text }}</strong>
                                      } @else {
                                        {{ span.text }}
                                      }
                                    }
                                  </p>
                                }
                              }
                            </div>
                          }
                          @if (item.action && isInternal(item.action.route)) {
                            <button
                              type="button"
                              class="action-btn"
                              (click)="openAction(release.version, item.action)"
                            >
                              {{ item.action.label }} &rarr;
                            </button>
                          }
                        </div>
                      }
                    </article>
                  }
                </div>
              }
            </section>
          }
          @if (service.releases().length > 1) {
            <button type="button" class="mark-seen-btn" (click)="showHistory.set(!showHistory())">
              {{ showHistory() ? 'Show recent updates' : 'Show release history' }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .whats-new-page {
        width: 100%;
        min-width: 0;
        max-width: 680px;
        margin: 0 auto;
        padding: var(--space-6) var(--space-4) var(--space-10);
        display: grid;
        gap: var(--space-5);
      }

      .page-head {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .head-copy {
        min-width: 0;
      }

      .head-copy h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        line-height: 1.2;
        color: var(--on-surface);
      }

      .subtitle {
        margin: 6px 0 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
      }

      .mark-seen-btn,
      .retry-btn {
        min-height: 36px;
        padding: 0 14px;
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--accent-text);
        color: var(--on-accent);
        font-size: var(--text-label-lg);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .mark-seen-btn:active,
      .retry-btn:active {
        background: var(--accent-pressed);
      }

      @media (hover: hover) {
        .mark-seen-btn:hover,
        .retry-btn:hover {
          background: var(--accent-hover);
        }
      }

      .seen-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--success-soft);
        color: var(--success);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .seen-pill .material-symbols-rounded {
        font-size: 16px;
      }

      .status-banner {
        padding: 10px 14px;
        border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent);
        border-radius: var(--radius-md);
        background: var(--warning-soft);
        color: var(--warning);
        font-size: var(--text-body-sm);
        font-weight: 500;
      }

      .state-card {
        display: grid;
        justify-items: center;
        gap: 10px;
        padding: var(--space-8) var(--space-4);
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--on-surface-muted);
        text-align: center;
      }

      .state-card h2 {
        margin: 0;
        font-size: var(--text-title-md);
        color: var(--on-surface);
      }

      .state-card p {
        margin: 0;
        font-size: var(--text-body-md);
      }

      .state-icon {
        font-size: 40px;
        color: var(--on-surface-muted);
      }

      .releases-stack {
        display: grid;
        gap: var(--space-6);
      }

      .release-group {
        display: grid;
        gap: var(--space-3);
        min-width: 0;
      }

      .release-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }

      .version-pill {
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .unseen-dot {
        padding: 2px var(--space-2);
        border-radius: var(--radius-pill);
        background: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        font-size: var(--text-label-sm);
        font-weight: 600;
      }

      .empty-release {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
      }

      .items-list {
        display: grid;
        gap: 10px;
      }

      .feature-card {
        min-width: 0;
        border: 1px solid var(--surface-border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .feature-card:hover {
          border-color: color-mix(in srgb, var(--accent) 40%, var(--surface-border));
        }
      }

      .feature-card.expanded {
        border-color: var(--accent);
        box-shadow: var(--shadow-1);
      }

      .feature-trigger {
        display: grid;
        gap: 6px;
        width: 100%;
        padding: var(--space-4);
        border: 0;
        border-radius: var(--radius-lg);
        background: transparent;
        color: inherit;
        text-align: start;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .feature-trigger:active {
        background: var(--surface-hover);
      }

        .feature-trigger:disabled {
          cursor: default;
          opacity: 1;
        }

      .feature-trigger:focus-visible,
      .action-btn:focus-visible,
      .mark-seen-btn:focus-visible,
      .retry-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .feature-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }

      .feature-title {
        flex: 1 1 160px;
        min-width: 0;
        color: var(--on-surface);
        font-size: var(--text-title-md);
        font-weight: 600;
        overflow-wrap: anywhere;
      }

      .badge-pill {
        flex-shrink: 0;
        padding: 2px var(--space-2);
        border-radius: var(--radius-pill);
        font-size: var(--text-label-sm);
        font-weight: 600;
        background: var(--info-soft);
        color: var(--info);
      }

      .badge-pill[data-badge='new'] {
        background: var(--accent-soft);
        color: var(--accent-text);
      }

      .badge-pill[data-badge='critical_fix'] {
        background: var(--error-soft);
        color: var(--error);
      }

      .badge-pill[data-badge='fix'] {
        background: var(--success-soft);
        color: var(--success);
      }

      .chevron {
        flex-shrink: 0;
        font-size: 20px;
        color: var(--on-surface-muted);
      }

      .feature-summary {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.45;
        overflow-wrap: anywhere;
      }

      .feature-detail {
        display: grid;
        gap: 10px;
        padding: var(--space-3) var(--space-4) var(--space-4);
        border-top: 1px solid var(--surface-border);
      }

      .detail-body {
        display: grid;
        gap: var(--space-2);
      }

      .feature-detail p {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.55;
        overflow-wrap: anywhere;
      }

      .detail-list {
        margin: 0;
        padding-inline-start: 20px;
        display: grid;
        gap: var(--space-1);
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.5;
        overflow-wrap: anywhere;
      }

      .detail-body strong {
        color: var(--on-surface);
        font-weight: 600;
      }

      .action-btn {
        justify-self: start;
        padding: var(--space-2) 14px;
        border: 0;
        border-radius: var(--radius-sm);
        background: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-body-sm);
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .action-btn:active {
        background: color-mix(in srgb, var(--accent) 28%, transparent);
      }

      @media (hover: hover) {
        .action-btn:hover {
          background: color-mix(in srgb, var(--accent) 22%, transparent);
        }
      }

      @media (pointer: coarse) {
        .mark-seen-btn,
        .retry-btn,
        .feature-trigger,
        .action-btn {
          min-height: 44px;
        }
      }
    `,
  ],
})
export class WhatsNewPageComponent implements OnInit {
  private readonly router = inject(Router);
  readonly service = inject(WhatsNewService);
  readonly expandedKey = signal<string | null>(null);
  readonly showHistory = signal(false);

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    const latest = await this.service.load();
    const first = latest?.items.find((item) => this.hasDetails(item));
    if (latest && first && !this.expandedKey()) {
      this.expandedKey.set(this.itemKey(latest.version, first.id));
    }
  }

  itemKey(version: string, id: string): string {
    return `${version}::${id}`;
  }

  hasDetails(item: { detail: string; action?: WhatsNewAction | null }): boolean {
    return Boolean(item.detail || item.action);
  }

  toggle(version: string, id: string): void {
    const key = this.itemKey(version, id);
    this.expandedKey.update((current) => (current === key ? null : key));
  }

  markLatestSeen(version: string): void {
    this.service.markSeen(version);
  }

  openAction(version: string, action: WhatsNewAction): void {
    if (!isInternalRoute(action.route)) return;
    this.service.markSeen(version);
    void this.router.navigateByUrl(action.route);
  }

  formatVersion(version: string): string {
    return formatWhatsNewVersion(version);
  }

  badgeLabel(badge: WhatsNewBadge): string {
    return whatsNewBadgeLabel(badge);
  }

  isInternal(route: string): boolean {
    return isInternalRoute(route);
  }

  markdownBlocks(detail: string): MarkdownBlock[] {
    return parseSimpleMarkdown(detail);
  }
}
