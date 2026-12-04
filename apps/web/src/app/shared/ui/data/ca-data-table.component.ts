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
        <table class="ca-table">
          <thead>
            <tr>
              @for (col of columns(); track col.key) {
                <th [style.text-align]="col.align ?? 'start'">{{ col.label }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track $index) {
              <tr (click)="rowClick.emit(row)">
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
        <div class="mobile-card" (click)="rowClick.emit(row)">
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
      }

      .ca-table tbody tr:last-child td {
        border-bottom: none;
      }

      .ca-table tbody tr {
        cursor: pointer;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .ca-table tbody tr:hover {
        background-color: var(--surface-hover);
      }

      .mobile-card {
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }

      .mobile-row {
        display: flex;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .mobile-label {
        font-size: var(--text-label-md);
        color: var(--on-surface-muted);
      }

      .mobile-val {
        font-size: var(--text-body-sm);
        font-weight: 500;
        text-align: end;
      }
    `,
  ],
})
export class CaDataTableComponent {
  readonly columns = input.required<readonly CaTableColumn[]>();
  readonly rows = input.required<readonly Record<string, unknown>[]>();

  readonly rowClick = output<Record<string, unknown>>();
}
