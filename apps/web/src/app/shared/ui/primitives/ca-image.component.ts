import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

export type CaImageRadius = 'none' | 'xs' | 'sm' | 'md' | 'lg';

const BOOK_FALLBACK_BG = [
  'color-mix(in srgb, var(--info) 38%, var(--scrim))',
  'color-mix(in srgb, var(--favourite) 32%, var(--scrim))',
  'color-mix(in srgb, var(--success) 34%, var(--scrim))',
  'color-mix(in srgb, var(--warning) 34%, var(--scrim))',
  'color-mix(in srgb, var(--accent) 30%, var(--scrim))',
  'color-mix(in srgb, var(--error) 32%, var(--scrim))',
];

@Component({
  selector: 'ca-image',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ca-image-frame"
      [class]="'ca-image-frame radius-' + radius()"
      [class.zoom-on-hover]="zoomOnHover()"
      [style.aspect-ratio]="aspectRatio() ?? null"
      [style.background-color]="fallbackBg()"
    >
      @if (src() && !errored()) {
        @if (!loaded()) {
          <div class="ca-image-shimmer" aria-hidden="true"></div>
        }
        <img
          [src]="src()"
          [alt]="alt()"
          [attr.loading]="lazy() ? 'lazy' : 'eager'"
          class="ca-image-el"
          [class.is-loaded]="loaded()"
          [style.object-fit]="fit()"
          (load)="loaded.set(true)"
          (error)="errored.set(true)"
        />
      } @else {
        <div
          class="ca-image-fallback"
          [class.has-seed-bg]="!!fallbackBg()"
          [attr.role]="alt() ? 'img' : null"
          [attr.aria-label]="alt() || null"
          [attr.aria-hidden]="alt() ? null : 'true'"
        >
          <span class="material-symbols-rounded" aria-hidden="true">{{ fallbackIcon() }}</span>
        </div>
      }
      <ng-content />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .ca-image-frame {
        position: relative;
        width: 100%;
        overflow: hidden;
        background-color: var(--surface-variant);
      }

      .radius-none {
        border-radius: var(--radius-none);
      }
      .radius-xs {
        border-radius: var(--radius-xs);
      }
      .radius-sm {
        border-radius: var(--radius-sm);
      }
      .radius-md {
        border-radius: var(--radius-md);
      }
      .radius-lg {
        border-radius: var(--radius-lg);
      }

      .ca-image-shimmer {
        position: absolute;
        inset: 0;
        background: linear-gradient(
          90deg,
          var(--surface-variant) 25%,
          var(--skeleton-highlight) 50%,
          var(--surface-variant) 75%
        );
        background-size: 200% 100%;
        animation: caShimmer var(--dur-shimmer) linear infinite;
      }

      .ca-image-el {
        width: 100%;
        height: 100%;
        display: block;
        opacity: 0;
        transition:
          opacity var(--dur-fast) var(--ease-standard),
          transform var(--dur-normal) var(--ease-standard);
      }

      .ca-image-el.is-loaded {
        opacity: 1;
      }

      @media (hover: hover) {
        .zoom-on-hover:hover .ca-image-el.is-loaded {
          transform: scale(1.03);
        }
      }

      .ca-image-fallback {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--on-surface-muted);
      }

      .ca-image-fallback.has-seed-bg {
        color: var(--on-scrim-muted);
      }

      .ca-image-fallback .material-symbols-rounded {
        font-size: 30px;
      }
    `,
  ],
})
export class CaImageComponent {
  readonly src = input<string | undefined>(undefined);
  readonly alt = input('');
  readonly aspectRatio = input<string | undefined>(undefined);
  readonly fit = input<'cover' | 'contain'>('cover');
  readonly radius = input<CaImageRadius>('md');
  readonly fallbackIcon = input('image');
  readonly fallbackSeed = input<string | undefined>(undefined);
  readonly lazy = input(true);
  readonly zoomOnHover = input(false);

  protected readonly loaded = linkedSignal<boolean>(() => {
    this.src();
    return false;
  });
  protected readonly errored = linkedSignal<boolean>(() => {
    this.src();
    return false;
  });

  protected readonly fallbackBg = computed(() => {
    const seed = this.fallbackSeed();
    if (!seed || (this.src() && !this.errored())) return null;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    }
    return BOOK_FALLBACK_BG[Math.abs(hash) % BOOK_FALLBACK_BG.length];
  });
}
