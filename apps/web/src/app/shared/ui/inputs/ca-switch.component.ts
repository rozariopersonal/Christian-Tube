import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ca-switch',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="ca-switch-row" [class.is-disabled]="disabled()">
      <button
        type="button"
        role="switch"
        class="switch-track"
        [class.is-checked]="checked()"
        [disabled]="disabled()"
        [attr.aria-checked]="checked()"
        [attr.aria-label]="label() || 'Toggle'"
        (click)="toggle()"
      >
        <span class="switch-thumb"></span>
      </button>
      @if (label() || description()) {
        <span class="switch-copy">
          @if (label()) {
            <span class="switch-label">{{ label() }}</span>
          }
          @if (description()) {
            <span class="switch-desc">{{ description() }}</span>
          }
        </span>
      }
    </label>
  `,
  styles: [
    `
      :host {
        display: inline-block;
        max-width: 100%;
      }

      .ca-switch-row {
        display: inline-flex;
        align-items: center;
        gap: var(--space-3);
        max-width: 100%;
        cursor: pointer;
        user-select: none;
      }

      @media (pointer: coarse) {
        .ca-switch-row {
          min-height: var(--touch-min);
        }
      }

      .is-disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }

      .switch-track {
        position: relative;
        width: 52px;
        height: 32px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 2px solid var(--surface-border-strong);
        flex-shrink: 0;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ca-switch-row:hover:not(.is-disabled) .switch-track:not(.is-checked) {
          border-color: var(--accent-text);
        }
      }

      .switch-track:focus-visible {
        outline: var(--border-focus) solid var(--accent-text);
        outline-offset: 2px;
      }

      .switch-track.is-checked {
        background-color: var(--accent-text);
        border-color: transparent;
      }

      .switch-thumb {
        position: absolute;
        inset-block-start: 50%;
        inset-inline-start: 6px;
        width: 16px;
        height: 16px;
        transform: translateY(-50%);
        border-radius: 50%;
        background-color: var(--on-surface-muted);
        transition:
          inset-inline-start var(--dur-fast) var(--ease-standard),
          width var(--dur-fast) var(--ease-standard),
          height var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      .switch-track.is-checked .switch-thumb {
        inset-inline-start: 22px;
        width: 24px;
        height: 24px;
        background-color: var(--on-accent);
      }

      .switch-copy {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .switch-label {
        font-size: var(--text-body-md);
        font-weight: 500;
        color: var(--on-surface);
      }

      .switch-desc {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }
    `,
  ],
})
export class CaSwitchComponent {
  readonly label = input<string | undefined>(undefined);
  readonly description = input<string | undefined>(undefined);
  readonly checked = input(false);
  readonly disabled = input(false);

  readonly changed = output<boolean>();

  protected toggle(): void {
    if (this.disabled()) return;
    this.changed.emit(!this.checked());
  }
}
