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
            <div class="sk-block sk-circle" style="width: 36px; height: 36px"></div>
            <div class="sk-text-stack" style="flex: 1">
              <div class="sk-block sk-line"></div>
              <div class="sk-block sk-line short"></div>
            </div>
          </div>
        </div>
      }
      @case ('listTile') {
        <div class="sk-meta-row" style="padding: 8px 0" aria-hidden="true">
          <div class="sk-block sk-circle" style="width: 40px; height: 40px"></div>
          <div class="sk-text-stack" style="flex: 1">
            <div class="sk-block sk-line" style="width: 55%"></div>
            <div class="sk-block sk-line" style="width: 35%"></div>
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
        border-radius: 50%;
        flex-shrink: 0;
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
        align-items: center;
        gap: var(--space-3);
      }
    `,
  ],
})
export class CaSkeletonComponent {
  readonly preset = input<CaSkeletonPreset>('rect');
  readonly width = input<string | undefined>(undefined);
  readonly height = input<string | undefined>(undefined);
}
