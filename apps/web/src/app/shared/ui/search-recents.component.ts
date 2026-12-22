import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-search-recents',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (terms().length) {
      <section aria-label="Recent searches">
        <div class="recents-head">
          <h2>Recent searches</h2>
          @if (showClearAll() && !typing()) {
            <button class="recent-clear-all" type="button" (click)="clearedAll.emit()">
              Clear all
            </button>
          }
        </div>
        <ul>
          @for (term of terms(); track term) {
            <li>
              <span class="material-symbols-rounded recent-ico" aria-hidden="true">history</span>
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
              @if (!typing()) {
                <button class="recent-remove" type="button" [attr.aria-label]="'Remove search: ' + term"
                  (click)="removed.emit(term)">
                  <span class="material-symbols-rounded" aria-hidden="true">close</span>
                </button>
              }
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
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      margin: 0 0 var(--space-2);
    }
    h2 {
      margin: 0;
      font-size: var(--text-title-sm);
      font-weight: 600;
      color: var(--on-surface-muted);
    }
    .recent-clear-all {
      min-block-size: var(--control-sm);
      padding-inline: var(--space-3);
      border: none;
      border-radius: var(--radius-pill);
      background: transparent;
      font-size: var(--text-label-md);
      font-weight: 600;
      color: var(--accent-text);
      cursor: pointer;
      transition: background-color var(--dur-fast) var(--ease-standard);
    }
    .recent-clear-all:active {
      background: var(--accent-soft);
    }
    .recent-clear-all:focus-visible {
      outline: var(--border-focus) solid var(--accent);
      outline-offset: 2px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      align-items: center;
      min-inline-size: 0;
    }
    li button {
      min-block-size: var(--touch-desktop);
      padding-inline: var(--space-2);
      border: none;
      background: transparent;
      color: var(--on-surface);
      font: inherit;
      cursor: pointer;
      transition:
        background-color var(--dur-fast) var(--ease-standard),
        color var(--dur-fast) var(--ease-standard);
    }
    li button:focus-visible {
      outline: var(--border-focus) solid var(--accent);
      outline-offset: -2px;
    }
    .recent-pick {
      flex: 1;
      min-inline-size: 0;
      text-align: start;
      overflow-wrap: anywhere;
    }
    .recent-ico {
      flex: none;
      margin-inline-start: var(--space-1);
      font-size: var(--icon-md);
      color: var(--on-surface-muted);
    }
    .recent-pick:active,
    .recent-fill:active,
    .recent-remove:active {
      background: var(--surface-variant);
    }
    .recent-fill,
    .recent-remove {
      flex: none;
      display: grid;
      place-items: center;
      min-inline-size: var(--touch-desktop);
      color: var(--on-surface-muted);
    }
    @media (hover: hover) {
      .recent-clear-all:hover {
        background: var(--surface-hover);
      }
      .recent-pick:hover,
      .recent-fill:hover,
      .recent-remove:hover {
        background: var(--surface-hover);
      }
      .recent-fill:hover,
      .recent-remove:hover {
        color: var(--on-surface);
      }
    }
    .recents-empty {
      margin: 0;
      padding: var(--space-6) 0;
      text-align: center;
      font-size: var(--text-body-sm);
      color: var(--on-surface-muted);
    }
    @media (pointer: coarse) {
      .recent-clear-all {
        min-block-size: var(--touch-min);
      }
      li button {
        min-block-size: var(--touch-min);
      }
      .recent-fill,
      .recent-remove {
        min-inline-size: var(--touch-min);
      }
    }
  `,
})
export class SearchRecentsComponent {
  readonly terms = input.required<readonly string[]>();
  readonly highlight = input<string>('');
  readonly showClearAll = input<boolean>(false);
  readonly showFill = input<boolean>(false);
  readonly typing = input<boolean>(false);
  readonly emptyHint = input<string>('');
  readonly picked = output<string>();
  readonly filled = output<string>();
  readonly removed = output<string>();
  readonly clearedAll = output<void>();

  splitTerm(term: string): { prefix: string; rest: string } {
    if (!this.typing()) return { prefix: '', rest: term };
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
