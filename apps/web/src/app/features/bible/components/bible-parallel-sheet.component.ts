import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { BIBLE_VERSIONS } from '../models/bible.model';
import { OnlineBibleService } from '../services/online-bible.service';

@Component({
  selector: 'app-bible-parallel-sheet',
  standalone: true,
  imports: [ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Parallel Translations (Up to 3)" (closed)="closed.emit()">
      <div class="parallel-head">
        <span class="muted" role="status" aria-live="polite">
          Primary: <strong>{{ primaryLabel() }}</strong> ·
          {{ totalSelected() }} / 3 active
        </span>
        @if (compareIds().length > 0) {
          <button
            type="button"
            class="pill-chip"
            aria-label="Switch back to single translation view"
            (click)="cleared.emit()"
          >
            Single View
          </button>
        }
      </div>

      <div class="version-list" role="listbox" aria-label="Parallel Bible translations" aria-multiselectable="true">
        @for (v of versions; track v.id) {
          @let isPrimary = v.id === primaryId();
          @let isCompare = compareIds().includes(v.id);
          @let reason = unavailableLabel(v.id);
          @let isBlocked = reason !== null && !isCompare;
          <button
            type="button"
            class="version-row"
            role="option"
            [class.active]="isPrimary || isCompare"
            [class.unavailable]="reason !== null"
            [disabled]="isPrimary || isBlocked"
            [attr.aria-selected]="isPrimary || isCompare"
            [attr.aria-disabled]="isPrimary || isBlocked"
            [attr.title]="reason"
            (click)="onToggle(v.id, isPrimary, isBlocked)"
          >
            <span class="ver-badge">{{ v.label }}</span>
            <div class="ver-meta">
              <strong>{{ v.fullName }}</strong>
              <span class="muted">
                {{ v.language }}{{ isPrimary ? ' · Primary' : '' }}
              </span>
              @if (reason) {
                <span class="availability-status">{{ reason }}</span>
              }
            </div>
            @if (isPrimary || isCompare) {
              <span class="material-symbols-rounded ver-check" aria-hidden="true">check_circle</span>
            }
          </button>
        }
      </div>
    </app-modal-sheet>
  `,
  styles: [
    `
      .parallel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }

      .parallel-head .pill-chip {
        min-height: 40px;
      }

      .muted {
        color: var(--on-surface-muted);
        font-size: 12px;
      }

      .version-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 55dvh;
        overflow-y: auto;
      }

      .version-row {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 48px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        text-align: left;
        cursor: pointer;
      }

      @media (hover: hover) {
        .version-row:not(:disabled):hover {
          border-color: color-mix(in srgb, var(--accent) 55%, var(--surface-border));
        }

        .pill-chip:hover {
          border-color: var(--accent);
        }
      }

      .version-row:not(:disabled):active,
      .pill-chip:active {
        background-color: var(--accent-soft);
      }

      .version-row:focus-visible,
      .pill-chip:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .version-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .version-row[disabled] {
        opacity: 0.85;
        cursor: default;
      }

      .version-row.unavailable {
        opacity: 0.55;
      }

      .availability-status {
        font-size: 11px;
        font-weight: 600;
        color: var(--on-surface-disabled);
      }

      .ver-badge {
        min-width: 68px;
        text-align: center;
        padding: 5px 8px;
        border-radius: var(--radius-sm);
        background-color: var(--surface);
        border: 1px solid var(--surface-border);
        font-size: 12px;
        font-weight: 700;
        flex-shrink: 0;
      }

      .ver-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ver-meta strong {
        font-size: 14px;
        line-height: 1.3;
      }

      .ver-check {
        color: var(--accent-text);
        flex-shrink: 0;
      }

      @media (pointer: coarse) {
        .parallel-head .pill-chip {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleParallelSheetComponent implements OnInit {
  private readonly onlineBible = inject(OnlineBibleService);

  ngOnInit(): void {
    void this.onlineBible.ensureAvailabilityChecked?.();
  }

  readonly primaryId = input.required<string>();
  readonly compareIds = input.required<string[]>();

  readonly toggled = output<string>();
  readonly cleared = output<void>();
  readonly closed = output<void>();

  readonly versions = BIBLE_VERSIONS;

  readonly primaryLabel = computed(
    () =>
      this.versions.find((v) => v.id === this.primaryId())?.label ??
      this.primaryId().toUpperCase(),
  );

  readonly totalSelected = computed(() => 1 + this.compareIds().length);

  unavailableLabel(versionId: string): string | null {
    return this.onlineBible.unavailableLabel(versionId);
  }

  onToggle(versionId: string, isPrimary: boolean, isBlocked: boolean): void {
    if (isPrimary || isBlocked) return;
    this.toggled.emit(versionId);
  }
}
