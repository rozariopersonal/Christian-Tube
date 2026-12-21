import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { ModalSheetComponent } from '../../../shared/ui/modal-sheet.component';
import { BIBLE_VERSIONS } from '../models/bible.model';

@Component({
  selector: 'app-bible-version-sheet',
  standalone: true,
  imports: [FormsModule, ModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-sheet title="Bible Versions" (closed)="closed.emit()">
      <div class="sheet-search">
        <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
        <input
          type="search"
          aria-label="Search Bible translations"
          placeholder="Search translations..."
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
        />
        @if (search()) {
          <button
            type="button"
            class="clear-search-btn"
            aria-label="Clear search"
            (click)="search.set('')"
          >
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        }
      </div>

      <div class="version-list" role="group" aria-label="Bible versions">
        @if (primaryVersions().length === 0) {
          <p class="empty-msg" role="status" aria-live="polite">
            No translations match "{{ search().trim() }}".
          </p>
        }
        @for (v of primaryVersions(); track v.id) {
          @let active = v.id === activeVersionId();
          <button
            type="button"
            class="version-row"
            [class.active]="active"
            [attr.aria-pressed]="active"
            (click)="versionSelected.emit(v.id)"
          >
            <span class="ver-badge">{{ v.label }}</span>
            <div class="ver-meta">
              <strong>{{ v.fullName }}</strong>
              <span class="muted">
                {{ v.language }}
                @if (v.license) {
                  <span> · {{ v.license }}</span>
                }
              </span>
            </div>
            @if (active) {
              <span class="material-symbols-rounded ver-check" aria-hidden="true">
                check_circle
              </span>
            }
          </button>
        }

        @if (!search().trim() && otherVersions().length > 0) {
          <button
            type="button"
            class="more-toggle-btn"
            [attr.aria-expanded]="showOthers()"
            (click)="showOthers.set(!showOthers())"
          >
            <span>
              {{ showOthers() ? 'Hide other languages' : 'More languages (' + otherVersions().length + ')' }}
            </span>
            <span class="material-symbols-rounded" aria-hidden="true">
              {{ showOthers() ? 'expand_less' : 'expand_more' }}
            </span>
          </button>

          @if (showOthers()) {
            @for (v of otherVersions(); track v.id) {
              @let active = v.id === activeVersionId();
              <button
                type="button"
                class="version-row"
                [class.active]="active"
                [attr.aria-pressed]="active"
                (click)="versionSelected.emit(v.id)"
              >
                <span class="ver-badge">{{ v.label }}</span>
                <div class="ver-meta">
                  <strong>{{ v.fullName }}</strong>
                  <span class="muted">
                    {{ v.language }}
                    @if (v.license) {
                      <span> · {{ v.license }}</span>
                    }
                  </span>
                </div>
                @if (active) {
                  <span class="material-symbols-rounded ver-check" aria-hidden="true">
                    check_circle
                  </span>
                }
              </button>
            }
          }
        }
      </div>
    </app-modal-sheet>
  `,
  styles: [
    `
      .sheet-search {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border-radius: var(--radius-pill);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .sheet-search:focus-within {
        border-color: var(--accent);
      }

      .search-icon {
        font-size: 18px;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .sheet-search input {
        flex: 1;
        border: none;
        outline: none;
        background: transparent;
        color: var(--on-surface);
        min-width: 0;
      }

      .clear-search-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        color: var(--on-surface-muted);
        flex-shrink: 0;
      }

      .clear-search-btn .material-symbols-rounded {
        font-size: 16px;
      }

      .empty-msg {
        margin: 0;
        padding: var(--space-5) var(--space-3);
        text-align: center;
        font-size: 14px;
        color: var(--on-surface-muted);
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
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .version-row:hover {
          border-color: color-mix(in srgb, var(--accent) 55%, var(--surface-border));
        }

        .clear-search-btn:hover {
          background-color: var(--surface);
          color: var(--on-surface);
        }
      }

      .version-row:active,
      .more-toggle-btn:active,
      .clear-search-btn:active {
        background-color: var(--accent-soft);
      }

      .version-row:focus-visible,
      .more-toggle-btn:focus-visible,
      .clear-search-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .version-row.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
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

      .muted {
        color: var(--on-surface-muted);
        font-size: 12px;
      }

      .ver-check {
        color: var(--accent-text);
        flex-shrink: 0;
      }

      .more-toggle-btn {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        min-height: 40px;
        padding: 9px 12px;
        margin: 4px 0;
        border-radius: var(--radius-md);
        border: 1px dashed var(--surface-border);
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .more-toggle-btn:hover {
          background-color: var(--surface-variant);
        }
      }

      @media (pointer: coarse) {
        .more-toggle-btn {
          min-height: var(--touch-min);
        }

        .clear-search-btn {
          width: var(--touch-min);
          height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleVersionSheetComponent {
  private readonly prefs = inject(ContentPreferencesService);
  readonly activeVersionId = input.required<string>();
  readonly versionSelected = output<string>();
  readonly closed = output<void>();

  readonly search = signal<string>('');
  readonly showOthers = signal<boolean>(false);

  readonly filteredVersions = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return BIBLE_VERSIONS;
    return BIBLE_VERSIONS.filter(
      (v) =>
        v.label.toLowerCase().includes(q) ||
        v.fullName.toLowerCase().includes(q) ||
        v.language.toLowerCase().includes(q) ||
        (v.license?.toLowerCase().includes(q) ?? false) ||
        (v.copyrightHolder?.toLowerCase().includes(q) ?? false),
    );
  });

  readonly preferredVersions = computed(() => {
    const matched = BIBLE_VERSIONS.filter((v) =>
      this.prefs.matchesLanguageName(v.language),
    );
    return matched.length > 0 ? matched : BIBLE_VERSIONS;
  });

  readonly otherVersions = computed(() => {
    const prefIds = new Set(this.preferredVersions().map((v) => v.id));
    return BIBLE_VERSIONS.filter((v) => !prefIds.has(v.id));
  });

  readonly primaryVersions = computed(() => {
    if (this.search().trim()) return this.filteredVersions();
    return this.preferredVersions();
  });
}
