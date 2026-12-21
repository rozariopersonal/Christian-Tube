import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-search-recents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (terms().length) {
      <section aria-label="Recent searches">
        <div class="recents-head">
          <h2>Recent searches</h2>
          @if (showClearAll()) {
            <button class="recent-clear-all" type="button" (click)="clearedAll.emit()">
              Clear all
            </button>
          }
        </div>
        <ul>
          @for (term of terms(); track term) {
            <li>
              <button class="recent-pick" type="button" (click)="picked.emit(term)">
                @let parts = splitTerm(term);
                @if (parts.prefix) {
                  <strong>{{ parts.prefix }}</strong>{{ parts.rest }}
                } @else {
                  {{ term }}
                }
              </button>
              @if (showFill()) {
                <button class="recent-fill" type="button" [attr.aria-label]="'Fill search: ' + term"
                  (click)="filled.emit(term)">
                  <span class="material-symbols-rounded" aria-hidden="true">north_west</span>
                </button>
              }
              <button class="recent-remove" type="button" [attr.aria-label]="'Remove search: ' + term"
                (click)="removed.emit(term)">
                <span class="material-symbols-rounded" aria-hidden="true">close</span>
              </button>
            </li>
          }
        </ul>
      </section>
    } @else if (emptyHint()) {
      <p class="recents-empty" role="status">{{ emptyHint() }}</p>
    }
  `,
  styles: `
    .recents-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin: 0 0 8px;
    }
    h2 { margin: 0; font-size: 14px; }
    .recent-clear-all {
      min-block-size: 36px;
      padding-inline: 10px;
      border-radius: var(--radius-pill);
      font-size: 13px;
      font-weight: 600;
      color: var(--accent);
    }
    .recent-clear-all:hover { background: var(--surface-variant); }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; min-inline-size: 0; border-bottom: 1px solid var(--surface-border); }
    li button { min-block-size: 44px; padding-inline: 8px; }
    .recent-pick { flex: 1; min-inline-size: 0; text-align: start; overflow-wrap: anywhere; }
    .recent-pick:hover, .recent-fill:hover, .recent-remove:hover { background: var(--surface-variant); }
    .recent-fill, .recent-remove { flex: none; min-inline-size: 44px; color: var(--on-surface-muted); }
    .recents-empty {
      margin: 0;
      padding: 24px 0;
      text-align: center;
      font-size: 13px;
      color: var(--on-surface-muted);
    }
  `,
})
export class SearchRecentsComponent {
  readonly terms = input.required<readonly string[]>();
  readonly highlight = input<string>('');
  readonly showClearAll = input<boolean>(false);
  readonly showFill = input<boolean>(false);
  readonly emptyHint = input<string>('');
  readonly picked = output<string>();
  readonly filled = output<string>();
  readonly removed = output<string>();
  readonly clearedAll = output<void>();

  splitTerm(term: string): { prefix: string; rest: string } {
    const q = this.highlight().trim();
    if (!q) return { prefix: '', rest: term };
    if (term.toLowerCase().startsWith(q.toLowerCase())) {
      return {
        prefix: term.slice(0, q.length),
        rest: term.slice(q.length),
      };
    }
    return { prefix: '', rest: term };
  }
}
