import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
} from '@angular/core';
import { DiscoverySurface } from '../models/feature-recommendation.model';
import { FeatureDiscoveryService } from '../services/feature-discovery.service';

const TRIGGER_LABELS: Record<string, string> = {
  contextual_search: 'Based on your searches',
  contextual_video: 'Recommended for you',
  contextual_bible: 'For your Bible reading',
  contextual_setting: 'Smart Setting Tip',
  hidden_gem: 'Hidden Gem',
  curated_starter: 'Discover feature',
};

@Component({
  selector: 'ca-discover-feature-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (discovery.recommendation(); as rec) {
      <aside class="discover-card" aria-label="Feature discovery recommendation">
        <div class="card-main">
          <div class="icon-wrap" aria-hidden="true">
            <span class="material-symbols-rounded">{{ rec.iconName || 'auto_awesome' }}</span>
          </div>

          <div class="card-copy">
            <div class="card-meta">
              <span class="trigger-badge">
                <span class="material-symbols-rounded badge-icon" aria-hidden="true">auto_awesome</span>
                {{ triggerLabel(rec.triggerReason) }}
              </span>
            </div>
            <h2 class="card-title font-display">{{ rec.title }}</h2>
            <p class="card-subtitle">{{ rec.subtitle }}</p>
          </div>
        </div>

        <div class="card-actions">
          <button
            type="button"
            class="cta-btn"
            (click)="discovery.acceptRecommendation()"
          >
            <span>{{ rec.ctaLabel }}</span>
            <span class="material-symbols-rounded cta-icon" aria-hidden="true">arrow_forward</span>
          </button>

          <button
            type="button"
            class="dismiss-btn"
            aria-label="Dismiss recommendation"
            title="Dismiss"
            (click)="discovery.dismissRecommendation()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      </aside>
    }
  `,
  styles: [
    `
      .discover-card {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        padding: var(--space-4);
        margin-bottom: var(--space-5);
        border-radius: var(--radius-lg);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        box-shadow: var(--shadow-1);
        position: relative;
      }

      .card-main {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding-right: var(--space-8);
      }

      .icon-wrap {
        flex-shrink: 0;
        width: var(--control-lg);
        height: var(--control-lg);
        border-radius: var(--radius-md);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        display: grid;
        place-items: center;
      }

      .icon-wrap .material-symbols-rounded {
        font-size: var(--icon-lg);
      }

      .card-copy {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }

      .card-meta {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .trigger-badge {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-0-5) var(--space-2);
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: var(--text-label-sm);
        font-weight: 600;
        line-height: 1.4;
      }

      .badge-icon {
        font-size: var(--icon-xs);
      }

      .card-title {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 700;
        color: var(--on-surface);
        line-height: 1.3;
      }

      .card-subtitle {
        margin: 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        line-height: 1.45;
      }

      .card-actions {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: var(--space-2);
      }

      .cta-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        min-height: var(--control-md);
        padding: 0 var(--space-4);
        border: none;
        border-radius: var(--radius-pill);
        background-color: var(--accent-text);
        color: var(--on-accent);
        font-size: var(--text-label-lg);
        font-weight: 600;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .cta-btn:active:not(:disabled) {
        background-color: var(--accent-pressed);
      }

      .cta-btn:focus-visible,
      .dismiss-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .cta-btn:disabled,
      .dismiss-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .cta-icon {
        font-size: var(--icon-sm);
      }

      .dismiss-btn {
        position: absolute;
        top: var(--space-3);
        right: var(--space-3);
        width: var(--control-sm);
        height: var(--control-sm);
        border: none;
        border-radius: var(--radius-pill);
        background: transparent;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--on-surface-muted);
        cursor: pointer;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .dismiss-btn:active:not(:disabled) {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }

      @media (hover: hover) {
        .cta-btn:hover:not(:disabled) {
          background-color: var(--accent-hover);
        }

        .dismiss-btn:hover:not(:disabled) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }
      }

      .dismiss-btn .material-symbols-rounded {
        font-size: var(--icon-md);
      }

      @media (min-width: 600px) {
        .discover-card {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-4);
          padding: var(--space-4) var(--space-5);
        }

        .card-main {
          flex: 1;
          min-width: 0;
          padding-right: 0;
          align-items: center;
        }

        .card-actions {
          flex-shrink: 0;
        }

        .dismiss-btn {
          position: static;
        }
      }
    `,
  ],
})
export class DiscoverFeatureCardComponent implements OnInit {
  readonly discovery = inject(FeatureDiscoveryService);
  readonly surface = input<DiscoverySurface>('feed');

  ngOnInit(): void {
    void this.discovery.loadRecommendation(this.surface());
  }

  triggerLabel(triggerReason: string): string {
    return TRIGGER_LABELS[triggerReason] ?? 'Discover';
  }
}
