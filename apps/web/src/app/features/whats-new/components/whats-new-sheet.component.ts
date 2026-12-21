import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import {
  WhatsNewAction,
  WhatsNewBadge,
  WhatsNewRelease,
  formatWhatsNewVersion,
  isInternalRoute,
  whatsNewBadgeLabel,
} from '../models/whats-new.models';
import { WhatsNewService } from '../services/whats-new.service';

@Component({
  selector: 'app-whats-new-sheet',
  standalone: true,
  imports: [ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet
      [title]="'What\u2019s New'"
      accessibleLabel="What's New"
      (closed)="dismiss()"
    >
      <div class="sheet-body">
        <div class="version-pill">{{ formatVersion(release().version) }}</div>
        <p class="sheet-subtitle">
          Tap any highlight below to read more or jump straight to it.
        </p>

        @if (release().items.length === 0) {
          <p class="empty-copy">No highlights are listed for this release yet.</p>
        } @else {
          <div class="items-list">
            @for (item of release().items; track item.id) {
              <article class="feature-card" [class.expanded]="expandedId() === item.id">
                <button
                  type="button"
                  class="feature-trigger"
                  [attr.aria-expanded]="expandedId() === item.id"
                  (click)="toggle(item.id)"
                >
                  <div class="feature-head">
                    <span class="feature-title">{{ item.title }}</span>
                    <span class="badge-pill" [attr.data-badge]="item.badge">
                      {{ badgeLabel(item.badge) }}
                    </span>
                    <span class="material-symbols-rounded chevron" aria-hidden="true">
                      {{ expandedId() === item.id ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}
                    </span>
                  </div>
                  @if (item.summary) {
                    <p class="feature-summary">{{ item.summary }}</p>
                  }
                </button>

                @if (expandedId() === item.id) {
                  <div class="feature-detail">
                    @if (item.detail) {
                      <p>{{ item.detail }}</p>
                    }
                    @if (item.action && isInternal(item.action.route)) {
                      <button
                        type="button"
                        class="action-btn"
                        (click)="onAction(item.action)"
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

        <div class="sheet-footer">
          <button type="button" class="continue-btn" (click)="dismiss()">
            Continue
          </button>
        </div>
      </div>
    </app-modal-sheet>
  `,
  styles: [
    `
      .sheet-body {
        display: grid;
        gap: var(--space-3);
        max-height: min(72dvh, 620px);
        overflow-y: auto;
      }

      .version-pill {
        justify-self: start;
        padding: 4px 12px;
        border-radius: 999px;
        background: var(--accent-soft);
        color: var(--accent);
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .sheet-subtitle {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
        line-height: 1.45;
      }

      .empty-copy {
        margin: var(--space-4) 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
      }

      .items-list {
        display: grid;
        gap: 10px;
      }

      .feature-card {
        border: 1px solid var(--surface-border);
        border-radius: 14px;
        background: var(--surface);
        transition: border-color 150ms ease;
      }

      .feature-card.expanded {
        border-color: var(--accent);
      }

      .feature-trigger {
        display: grid;
        gap: 6px;
        width: 100%;
        padding: 14px;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: start;
        cursor: pointer;
        border-radius: 14px;
      }

      .feature-trigger:focus-visible,
      .action-btn:focus-visible,
      .continue-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .feature-head {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .feature-title {
        flex: 1 1 auto;
        min-width: 0;
        color: var(--on-surface);
        font-size: var(--text-title-sm);
        font-weight: 600;
      }

      .badge-pill {
        flex-shrink: 0;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: var(--text-label-sm);
        font-weight: 600;
        background: var(--info-soft);
        color: var(--info);
      }

      .badge-pill[data-badge='new'] {
        background: var(--accent-soft);
        color: var(--accent);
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
      }

      .feature-detail {
        display: grid;
        gap: 10px;
        padding: 12px 14px 14px;
        border-top: 1px solid var(--surface-border);
      }

      .feature-detail p {
        margin: 0;
        color: var(--on-surface-muted);
        font-size: var(--text-body-sm);
        line-height: 1.55;
        white-space: pre-line;
      }

      .action-btn {
        justify-self: start;
        padding: 8px 14px;
        border: 0;
        border-radius: 10px;
        background: var(--accent-soft);
        color: var(--accent);
        font-size: var(--text-body-sm);
        font-weight: 600;
        cursor: pointer;
      }

      .sheet-footer {
        padding-top: var(--space-2);
      }

      .continue-btn {
        width: 100%;
        min-height: 44px;
        border: 0;
        border-radius: 12px;
        background: var(--accent);
        color: var(--on-accent);
        font-size: var(--text-title-sm);
        font-weight: 600;
        cursor: pointer;
      }
    `,
  ],
})
export class WhatsNewSheetComponent {
  private readonly router = inject(Router);
  private readonly whatsNew = inject(WhatsNewService);

  readonly release = input.required<WhatsNewRelease>();
  readonly closed = output<void>();
  readonly expandedId = signal<string | null>(null);

  constructor() {
    effect(() => {
      const first = this.release().items[0];
      this.expandedId.set(first?.id ?? null);
    });
  }

  toggle(id: string): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }

  onAction(action: WhatsNewAction): void {
    if (!isInternalRoute(action.route)) return;
    this.whatsNew.markSeen(this.release().version);
    void this.router.navigateByUrl(action.route);
    this.closed.emit();
  }

  dismiss(): void {
    this.whatsNew.markSeen(this.release().version);
    this.closed.emit();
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
}
