import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface CaTableColumn {
  key: string;
  label: string;
  align?: 'start' | 'center' | 'end';
}

@Component({
  selector: 'ca-data-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="table-desktop">
      <div class="table-scroll">
        <table class="ca-table" [attr.aria-label]="ariaLabel() || null">
          <thead>
            <tr>
              @for (col of columns(); track col.key) {
                <th scope="col" [style.text-align]="col.align ?? 'start'">{{ col.label }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track $index) {
              <tr
                tabindex="0"
                (click)="rowClick.emit(row)"
                (keydown.enter)="rowClick.emit(row)"
                (keydown.space)="$event.preventDefault(); rowClick.emit(row)"
              >
                @for (col of columns(); track col.key) {
                  <td [style.text-align]="col.align ?? 'start'">{{ row[col.key] }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="table-mobile">
      @for (row of rows(); track $index) {
        <div
          class="mobile-card"
          tabindex="0"
          role="button"
          (click)="rowClick.emit(row)"
          (keydown.enter)="rowClick.emit(row)"
          (keydown.space)="$event.preventDefault(); rowClick.emit(row)"
        >
          @for (col of columns(); track col.key) {
            <div class="mobile-row">
              <span class="mobile-label">{{ col.label }}</span>
              <span class="mobile-val">{{ row[col.key] }}</span>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .table-desktop {
        display: none;
      }

      .table-mobile {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      @media (min-width: 600px) {
        .table-desktop {
          display: block;
        }
        .table-mobile {
          display: none;
        }
      }

      .table-scroll {
        overflow-x: auto;
        overscroll-behavior: contain;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
      }

      .ca-table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--text-body-md);
      }

      .ca-table th {
        position: sticky;
        top: 0;
        background-color: var(--surface-variant);
        color: var(--on-surface-muted);
        font-size: var(--text-label-md);
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: var(--space-3) var(--space-4);
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .ca-table td {
        padding: var(--space-3) var(--space-4);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        color: var(--on-surface);
      }

      .ca-table tbody tr:last-child td {
        border-bottom: none;
      }

      .ca-table tbody tr {
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .ca-table tbody tr:hover {
          background-color: var(--surface-hover);
        }
      }

      .ca-table tbody tr:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .mobile-card {
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .mobile-card:hover {
          background-color: var(--surface-hover);
        }
      }

      .mobile-card:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .mobile-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: var(--space-3);
        min-width: 0;
      }

      .mobile-label {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .mobile-val {
        font-size: var(--text-body-sm);
        color: var(--on-surface);
        font-weight: 500;
        text-align: end;
        min-width: 0;
        overflow-wrap: anywhere;
      }
    `,
  ],
})
export class CaDataTableComponent {
  readonly columns = input.required<readonly CaTableColumn[]>();
  readonly rows = input.required<readonly Record<string, unknown>[]>();
  readonly ariaLabel = input<string | undefined>(undefined);

  readonly rowClick = output<Record<string, unknown>>();
}
