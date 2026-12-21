import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

let nextAccordionId = 0;

@Component({
  selector: 'ca-accordion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-accordion" [class]="'ca-accordion variant-' + variant()">
      <button
        type="button"
        class="acc-trigger"
        [id]="triggerId"
        [attr.aria-expanded]="expanded()"
        [attr.aria-controls]="expanded() ? panelId : null"
        [disabled]="disabled()"
        (click)="toggle()"
      >
        <span class="acc-copy">
          <span class="acc-title">{{ title() }}</span>
          @if (subtitle()) {
            <span class="acc-sub">{{ subtitle() }}</span>
          }
        </span>
        <span
          class="material-symbols-rounded acc-chevron"
          [class.is-open]="expanded()"
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      @if (expanded()) {
        <div class="acc-body" role="region" [id]="panelId" [attr.aria-labelledby]="triggerId">
          <ng-content />
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .variant-card {
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        overflow: hidden;
      }

      .variant-flush {
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .acc-trigger {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        min-height: 48px;
        padding: var(--space-3) var(--space-4);
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .acc-trigger:hover:not(:disabled) {
          background-color: var(--surface-hover);
        }
      }

      .acc-trigger:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .acc-trigger:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .acc-copy {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
      }

      .acc-title {
        font-size: var(--text-title-sm);
        font-weight: 600;
        color: var(--on-surface);
      }

      .acc-sub {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .acc-chevron {
        font-size: 20px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
        transition: transform var(--dur-fast) var(--ease-standard);
      }

      .acc-chevron.is-open {
        transform: rotate(180deg);
      }

      .acc-body {
        padding: 0 var(--space-4) var(--space-4);
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
    `,
  ],
})
export class CaAccordionComponent {
  private readonly uid = ++nextAccordionId;
  protected readonly triggerId = `ca-acc-trigger-${this.uid}`;
  protected readonly panelId = `ca-acc-panel-${this.uid}`;

  readonly title = input.required<string>();
  readonly subtitle = input<string | undefined>(undefined);
  readonly expanded = input(false);
  readonly variant = input<'card' | 'flush'>('card');
  readonly disabled = input(false);

  readonly expandedChange = output<boolean>();

  protected toggle(): void {
    if (this.disabled()) return;
    this.expandedChange.emit(!this.expanded());
  }
}
