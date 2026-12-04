import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type CaGridPreset = 'feed' | 'shorts' | 'books' | 'audio' | 'channels' | 'bibleManager';

const PRESET_EXTENTS: Record<CaGridPreset, number> = {
  feed: 320,
  shorts: 150,
  books: 150,
  audio: 170,
  channels: 300,
  bibleManager: 340,
};

@Component({
  selector: 'ca-responsive-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-grid"
      [class.compact-single]="compactSingleColumn()"
      [class.gap-sm]="gap() === 'sm'"
      [style.--min-tile.px]="minTilePx()"
    >
      <ng-content />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .ca-grid {
        display: grid;
        gap: var(--space-4);
        grid-template-columns: repeat(auto-fill, minmax(min(var(--min-tile, 320px), 100%), 1fr));
      }

      .gap-sm {
        gap: var(--space-3);
      }

      @media (max-width: 599px) {
        .compact-single {
          grid-template-columns: 1fr;
        }
      }
    `,
  ],
})
export class CaResponsiveGridComponent {
  readonly preset = input<CaGridPreset>('feed');
  readonly gap = input<'sm' | 'md'>('md');
  readonly compactSingleColumn = input(true);

  protected readonly minTilePx = computed(() => PRESET_EXTENTS[this.preset()]);
}
