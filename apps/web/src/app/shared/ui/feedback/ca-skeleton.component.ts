import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type CaSkeletonPreset = 'rect' | 'circle' | 'text' | 'videoCard' | 'listTile';

@Component({
  selector: 'ca-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (preset()) {
      @case ('circle') {
        <div
          class="sk-block sk-circle"
          [style.width]="width() || '40px'"
          [style.height]="height() || width() || '40px'"
          aria-hidden="true"
        ></div>
      }
      @case ('text') {
        <div class="sk-text-stack" aria-hidden="true">
          <div class="sk-block sk-line"></div>
          <div class="sk-block sk-line"></div>
          <div class="sk-block sk-line short"></div>
        </div>
      }
      @case ('videoCard') {
        <div class="sk-video-card" aria-hidden="true">
          <div class="sk-block sk-thumb"></div>
          <div class="sk-meta-row">
            <div class="sk-block sk-circle sk-avatar-sm"></div>
            <div class="sk-text-stack sk-grow">
              <div class="sk-block sk-line"></div>
              <div class="sk-block sk-line short"></div>
              <div class="sk-block sk-line sk-meta-line"></div>
            </div>
          </div>
        </div>
      }
      @case ('listTile') {
        <div class="sk-meta-row sk-list-tile" aria-hidden="true">
          <div class="sk-block sk-circle sk-avatar-md"></div>
          <div class="sk-text-stack sk-grow">
            <div class="sk-block sk-line sk-w-55"></div>
            <div class="sk-block sk-line sk-w-35"></div>
          </div>
        </div>
      }
      @default {
        <div
          class="sk-block"
          [style.width]="width() || '100%'"
          [style.height]="height() || '20px'"
          aria-hidden="true"
        ></div>
      }
    }
  `,
  styles: [
    `
      :host {
        display: block;
        overflow: hidden;
      }

      .sk-block {
        border-radius: var(--radius-sm);
        background: linear-gradient(
          90deg,
          var(--surface-variant) 25%,
          var(--skeleton-highlight) 50%,
          var(--surface-variant) 75%
        );
        background-size: 200% 100%;
        animation: caShimmer var(--dur-shimmer) linear infinite;
      }

      .sk-circle {
        border-radius: var(--radius-pill);
        flex-shrink: 0;
      }

      .sk-avatar-sm {
        width: 36px;
        height: 36px;
      }

      .sk-avatar-md {
        width: 40px;
        height: 40px;
      }

      .sk-grow {
        flex: 1;
        min-width: 0;
      }

      .sk-text-stack {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .sk-line {
        height: 12px;
        width: 100%;
      }

      .sk-line.short {
        width: 65%;
      }

      .sk-meta-line {
        height: 10px;
        width: 40%;
      }

      .sk-w-55 {
        width: 55%;
      }

      .sk-w-35 {
        width: 35%;
      }

      .sk-video-card {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .sk-thumb {
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: var(--radius-md);
      }

      .sk-meta-row {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
      }

      .sk-list-tile {
        align-items: center;
        padding-block: var(--space-2);
      }
    `,
  ],
})
export class CaSkeletonComponent {
  readonly preset = input<CaSkeletonPreset>('rect');
  readonly width = input<string | undefined>(undefined);
  readonly height = input<string | undefined>(undefined);
}
