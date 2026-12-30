import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CaSearchBarComponent } from './inputs/ca-search-bar.component';

@Component({
  selector: 'app-search-layout',
  imports: [FormsModule, CaSearchBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-docked]': 'docked()',
    '[class.keyboard-open]': 'keyboardOpen()',
  },
  template: `
    <div class="search-spacing" aria-hidden="true"></div>
    <div class="search-controls">
      <form role="search" [attr.aria-label]="label()" (ngSubmit)="submitted.emit()">
        <ca-search-bar
          [label]="label()"
          [placeholder]="placeholder()"
          [submitButton]="true"
          [inlineSubmitIcon]="inlineSubmitIcon()"
          [value]="value()"
          (valueChange)="valueChange.emit($event)"
          (cleared)="cleared.emit()"
        />
      </form>
      <ng-content select="[search-controls]" />
    </div>
    <div class="search-body"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      --search-control-height: var(--control-lg);
      --search-input-clear-target: var(--touch-desktop);
      --search-content-width: 1080px;
    }

    @media (pointer: coarse) {
      :host {
        --search-input-clear-target: var(--touch-min);
      }
    }

    .search-spacing {
      block-size: clamp(0px, calc(44dvh - var(--topbar-height, 56px) - 68px), 280px);
      transition: block-size var(--dur-normal) var(--ease-standard);
    }

    :host(.is-docked) .search-spacing,
    :host(.keyboard-open) .search-spacing { block-size: 0; }
    :host(.keyboard-open) .search-spacing { transition: none; }

    .search-controls {
      display: grid;
      gap: var(--space-3);
      max-inline-size: var(--search-content-width);
      margin-inline: auto;
      min-inline-size: 0;
    }

    .search-body {
      max-inline-size: var(--search-content-width);
      margin: var(--space-4) auto 0;
      min-inline-size: 0;
    }
    form { display: flex; align-items: center; gap: var(--space-2); min-inline-size: 0; }
    ca-search-bar { flex: 1; min-inline-size: 0; }

    @media (max-width: 599px), (max-height: 560px), (prefers-reduced-motion: reduce) {
      .search-spacing { transition: none; }
    }

    @media (max-width: 599px), (max-height: 560px) {
      .search-spacing { block-size: 0; }
    }

    @media (max-width: 760px) {
      :host { --search-input-font-size: var(--text-body-lg); }
    }
  `,
})
export class SearchLayoutComponent {
  readonly value = input('');
  readonly label = input.required<string>();
  readonly placeholder = input('Search...');
  readonly docked = input(false);
  readonly inlineSubmitIcon = input(false);
  readonly autofocus = input<boolean | undefined>(undefined);
  readonly valueChange = output<string>();
  readonly submitted = output<void>();
  readonly cleared = output<void>();
  protected readonly keyboardOpen = signal(false);
  private readonly searchInput = viewChild(CaSearchBarComponent);

  focus(): void {
    this.searchInput()?.focus();
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      const explicitAutofocus = this.autofocus();
      const shouldAutofocus = explicitAutofocus === true
        ? true
        : explicitAutofocus === undefined && !this.docked() && !this.value().trim();
      if (shouldAutofocus && !host.nativeElement.contains(document.activeElement)) {
        this.focus();
      }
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
