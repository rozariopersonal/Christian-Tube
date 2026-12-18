import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SearchInputComponent } from './search-input.component';

@Component({
  selector: 'app-search-layout',
  imports: [FormsModule, SearchInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-docked]': 'docked()',
    '[class.keyboard-open]': 'keyboardOpen()',
  },
  template: `
    <div class="search-spacing" aria-hidden="true"></div>
    <div class="search-controls">
      <form role="search" [attr.aria-label]="label()" (ngSubmit)="submitted.emit()">
        <app-search-input
          [label]="label()"
          [placeholder]="placeholder()"
          [value]="value()"
          (valueChange)="valueChange.emit($event)"
          (cleared)="cleared.emit()"
        />
        <button type="submit" class="pill-chip active">Search</button>
      </form>
      <ng-content select="[search-controls]" />
    </div>
    <div class="search-body"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      --search-control-height: 48px;
      --search-input-clear-target: 44px;
      --search-content-width: 48rem;
    }

    .search-spacing {
      block-size: clamp(0px, calc(44dvh - var(--topbar-height, 64px) - 68px), 280px);
      transition: block-size 220ms ease-out;
    }

    :host(.is-docked) .search-spacing,
    :host(.keyboard-open) .search-spacing { block-size: 0; }
    :host(.keyboard-open) .search-spacing { transition: none; }

    .search-controls {
      display: grid;
      gap: 12px;
      max-inline-size: var(--search-content-width);
      margin-inline: auto;
      min-inline-size: 0;
    }

    .search-body {
      max-inline-size: var(--search-content-width);
      margin: 16px auto 0;
      min-inline-size: 0;
    }
    form { display: flex; align-items: center; gap: 8px; min-inline-size: 0; }
    app-search-input { flex: 1; }
    form button { min-block-size: var(--search-control-height); flex: none; }

    @media (max-height: 560px), (prefers-reduced-motion: reduce) {
      .search-spacing { transition: none; }
    }

    @media (max-height: 560px) {
      .search-spacing { block-size: 0; }
    }

    @media (max-width: 760px) {
      :host { --search-input-font-size: 16px; }
    }
  `,
})
export class SearchLayoutComponent {
  readonly value = input('');
  readonly label = input.required<string>();
  readonly placeholder = input('Search...');
  readonly docked = input(false);
  readonly valueChange = output<string>();
  readonly submitted = output<void>();
  readonly cleared = output<void>();
  protected readonly keyboardOpen = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      const onResize = () => this.keyboardOpen.set(
        viewport.scale === 1 && window.innerHeight - viewport.height > 120,
      );
      viewport.addEventListener('resize', onResize);
      destroyRef.onDestroy(() => viewport.removeEventListener('resize', onResize));
      onResize();
    });
  }
}
