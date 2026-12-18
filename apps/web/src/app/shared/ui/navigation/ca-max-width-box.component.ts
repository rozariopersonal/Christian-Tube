import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type CaWidthVariant = 'reading' | 'standard' | 'player' | 'ultra';

@Component({
  selector: 'ca-max-width-box',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-max-box" [class]="'ca-max-box width-' + variant()" [class.is-padded]="padded()">
      <ng-content />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .ca-max-box {
        box-sizing: border-box;
        width: 100%;
        margin-inline: auto;
      }

      .width-reading { max-inline-size: var(--layout-width-reading); }
      .width-standard { max-inline-size: var(--layout-width-standard); }
      .width-player { max-inline-size: var(--layout-width-player); }
      .width-ultra { max-inline-size: var(--layout-width-ultra); }

      .is-padded {
        padding-inline: var(--space-4);
      }

      @media (min-width: 600px) {
        .is-padded {
          padding-inline: var(--space-6);
        }
      }
    `,
  ],
})
export class CaMaxWidthBoxComponent {
  readonly variant = input<CaWidthVariant>('standard');
  readonly padded = input(true);
}
