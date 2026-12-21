import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReaderFullscreenService } from '../../core/services/reader-fullscreen.service';

@Component({
  selector: 'app-reader-auto-fullscreen-toggle',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="reader-auto-fullscreen-toggle"
      [class.active]="fullscreen.autoFullscreenSeconds() > 0"
      [title]="autoLabel()"
      [attr.aria-label]="autoLabel()"
      [attr.aria-pressed]="fullscreen.autoFullscreenSeconds() > 0"
      (click)="fullscreen.toggleAutoFullscreen()"
    >
      <span class="material-symbols-rounded" aria-hidden="true">{{ fullscreen.autoFullscreenSeconds() > 0 ? 'timer' : 'timer_off' }}</span>
    </button>
  `,
  styles: [`
    .reader-auto-fullscreen-toggle {
      width: var(--touch-desktop);
      height: var(--touch-desktop);
      border: 0;
      border-radius: var(--radius-pill);
      display: inline-grid;
      place-items: center;
      color: var(--on-surface-muted);
      background: transparent;
      cursor: pointer;
      transition:
        background-color var(--dur-fast) var(--ease-standard),
        color var(--dur-fast) var(--ease-standard);
    }
    .reader-auto-fullscreen-toggle.active {
      color: var(--accent-text);
      background: var(--accent-soft);
    }
    .reader-auto-fullscreen-toggle:active {
      color: var(--accent-text);
      background: var(--accent-soft);
      transform: scale(0.95);
    }
    @media (hover: hover) {
      .reader-auto-fullscreen-toggle:hover {
        color: var(--accent-text);
        background: var(--accent-soft);
      }
    }
    .reader-auto-fullscreen-toggle:focus-visible {
      outline: var(--border-focus) solid var(--accent);
      outline-offset: 2px;
    }
    .reader-auto-fullscreen-toggle .material-symbols-rounded { font-size: 21px; }
    @media (pointer: coarse) {
      .reader-auto-fullscreen-toggle {
        width: var(--touch-min);
        height: var(--touch-min);
      }
    }
  `],
})
export class ReaderAutoFullscreenToggleComponent {
  readonly fullscreen = inject(ReaderFullscreenService);

  autoLabel(): string {
    const delay = this.fullscreen.autoFullscreenSeconds();
    return delay > 0
      ? `Automatic fullscreen: ${delay} seconds. Click to change.`
      : 'Automatic fullscreen: off. Click to change.';
  }
}
