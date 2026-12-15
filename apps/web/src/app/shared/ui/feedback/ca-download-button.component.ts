import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export type CaDownloadState = 'idle' | 'downloading' | 'downloaded' | 'error';

@Component({
  selector: 'ca-download-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="ca-dl-btn"
      [class]="'ca-dl-btn state-' + state()"
      [attr.aria-label]="ariaLabel()"
      [attr.title]="ariaLabel()"
      (click)="onClick($event)"
    >
      @switch (state()) {
        @case ('downloading') {
          <svg class="dl-ring" viewBox="0 0 36 36" aria-hidden="true">
            <circle class="ring-track" cx="18" cy="18" r="14" />
            <circle
              class="ring-fill"
              cx="18"
              cy="18"
              r="14"
              [style.stroke-dasharray]="circumference"
              [style.stroke-dashoffset]="dashOffset()"
            />
          </svg>
          <span class="material-symbols-rounded dl-stop" aria-hidden="true">close</span>
        }
        @case ('downloaded') {
          <span class="material-symbols-rounded filled" aria-hidden="true">check_circle</span>
        }
        @case ('error') {
          <span class="material-symbols-rounded" aria-hidden="true">error_outline</span>
        }
        @default {
          <span class="material-symbols-rounded" aria-hidden="true">download</span>
        }
      }
      @if (sizeLabel() && state() === 'idle') {
        <span class="size-label tabular-nums">{{ sizeLabel() }}</span>
      }
    </button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      .ca-dl-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-width: 36px;
        height: 36px;
        padding-inline: 6px;
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .ca-dl-btn:hover {
        background-color: var(--surface-hover);
      }

      .state-downloaded {
        color: var(--success);
      }

      .state-error {
        color: var(--error);
      }

      .state-downloading {
        color: var(--accent);
      }

      .dl-ring {
        width: 28px;
        height: 28px;
        transform: rotate(-90deg);
      }

      .ring-track {
        fill: none;
        stroke: var(--surface-border);
        stroke-width: 3;
      }

      .ring-fill {
        fill: none;
        stroke: var(--accent);
        stroke-width: 3;
        stroke-linecap: round;
        transition: stroke-dashoffset var(--dur-fast) linear;
      }

      .dl-stop {
        position: absolute;
        font-size: 14px;
      }

      .size-label {
        font-size: var(--text-label-sm);
        font-weight: 600;
      }
    `,
  ],
})
export class CaDownloadButtonComponent {
  readonly state = input<CaDownloadState>('idle');
  readonly progress = input(0);
  readonly sizeLabel = input<string | undefined>(undefined);
  readonly itemName = input('item');

  readonly download = output<void>();
  readonly cancel = output<void>();
  readonly remove = output<void>();
  readonly retry = output<void>();

  protected readonly circumference = 2 * Math.PI * 14;

  protected readonly dashOffset = computed(() => {
    const pct = Math.max(0, Math.min(1, this.progress()));
    return this.circumference * (1 - pct);
  });

  protected readonly ariaLabel = computed(() => {
    const name = this.itemName();
    switch (this.state()) {
      case 'downloading':
        return `Cancel downloading ${name}`;
      case 'downloaded':
        return `Remove offline download for ${name}`;
      case 'error':
        return `Retry downloading ${name}`;
      default:
        return `Download ${name}`;
    }
  });

  protected onClick(event: MouseEvent): void {
    event.stopPropagation();
    switch (this.state()) {
      case 'idle':
        this.download.emit();
        break;
      case 'downloading':
        this.cancel.emit();
        break;
      case 'downloaded':
        this.remove.emit();
        break;
      case 'error':
        this.retry.emit();
        break;
    }
  }
}
