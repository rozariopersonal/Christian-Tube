import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-search-recents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (terms().length) {
      <section aria-label="Recent searches">
        <h2>Recent searches</h2>
        <ul>
          @for (term of terms(); track term) {
            <li>
              <button class="recent-pick" type="button" (click)="picked.emit(term)">{{ term }}</button>
              <button class="recent-remove" type="button" [attr.aria-label]="'Remove search: ' + term"
                (click)="removed.emit(term)">
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    h2 { margin: 0 0 8px; font-size: 14px; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; min-inline-size: 0; border-bottom: 1px solid var(--surface-border); }
    button { min-block-size: 44px; padding-inline: 8px; }
    .recent-pick { flex: 1; min-inline-size: 0; text-align: start; overflow-wrap: anywhere; }
    .recent-pick:hover, .recent-remove:hover { background: var(--surface-variant); }
    .recent-remove { flex: none; min-inline-size: 44px; color: var(--on-surface-muted); }
  `,
})
export class SearchRecentsComponent {
  readonly terms = input.required<readonly string[]>();
  readonly picked = output<string>();
  readonly removed = output<string>();
}
