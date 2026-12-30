import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import { BibleVersionInfo, getVersionAttributionNotice } from '../models/bible.model';

@Component({
  selector: 'app-bible-copyright-footer',
  standalone: true,
  imports: [CaModalSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="copyright-footer" aria-label="Translation copyright and attribution">
      <button
        type="button"
        class="copyright-pill"
        aria-haspopup="dialog"
        [attr.aria-expanded]="sheetOpen()"
        [attr.aria-label]="'View copyright and attribution for ' + version().fullName"
        (click)="sheetOpen.set(true)"
      >
        <span class="copyright-text">{{ notice() }}</span>
        <span class="material-symbols-rounded copyright-chev" aria-hidden="true">
          chevron_right
        </span>
      </button>
    </footer>

    @if (sheetOpen()) {
      <ca-modal-sheet [open]="true" [title]="version().fullName" (closed)="sheetOpen.set(false)">
        <div class="attribution-body">
          <div class="attribution-meta">
            <span class="meta-badge">{{ version().label }}</span>
            @if (version().language) {
              <span class="meta-chip">{{ version().language }}</span>
            }
            @if (version().license) {
              <span class="meta-chip license-chip">{{ version().license }}</span>
            }
          </div>

          @if (version().description) {
            <p class="attribution-desc">{{ version().description }}</p>
          }

          <p class="attribution-notice">{{ notice() }}</p>

          @if (version().copyrightHolder) {
            <p class="attribution-detail">
              <strong>Copyright holder:</strong> {{ version().copyrightHolder }}
            </p>
          }

          @if (version().sourceUrl || version().licenseUrl) {
            <div class="attribution-links">
              @if (version().licenseUrl) {
                <a
                  class="meta-link"
                  [href]="version().licenseUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  License details
                  <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
                </a>
              }
              @if (version().sourceUrl && version().sourceUrl !== version().licenseUrl) {
                <a
                  class="meta-link"
                  [href]="version().sourceUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Source
                  <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
                </a>
              }
            </div>
          }

          <div class="attribution-actions">
            <button type="button" class="close-btn" (click)="sheetOpen.set(false)">Close</button>
          </div>
        </div>
      </ca-modal-sheet>
    }
  `,
  styles: [
    `
      .copyright-footer {
        display: flex;
        justify-content: center;
        padding: 20px 16px 12px;
      }

      .copyright-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 40px;
        max-width: min(100%, 640px);
        padding: 8px 14px;
        border-radius: var(--radius-pill);
        background-color: color-mix(
          in srgb,
          var(--reader-surface, var(--surface-variant)) 65%,
          transparent
        );
        border: 1px solid
          color-mix(in srgb, var(--reader-border, var(--surface-border)) 75%, transparent);
        color: color-mix(in srgb, var(--reader-muted, var(--on-surface-muted)) 86%, transparent);
        font-size: 13px;
        line-height: 1.3;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .copyright-pill:hover {
          border-color: var(--accent);
          color: var(--reader-fg, var(--on-surface));
          background-color: var(--reader-surface, var(--surface-variant));
        }
      }

      .copyright-pill:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .copyright-pill:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .copyright-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
      }

      .copyright-chev {
        font-size: 16px;
        flex-shrink: 0;
        opacity: 0.72;
      }

      .attribution-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .attribution-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .meta-badge,
      .meta-chip {
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: var(--radius-pill);
        font-size: 12px;
        font-weight: 600;
        border: 1px solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
      }

      .license-chip {
        border-color: color-mix(in srgb, var(--accent) 40%, var(--surface-border));
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .attribution-desc {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: var(--on-surface);
      }

      .attribution-notice {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: var(--on-surface-muted);
      }

      .attribution-detail {
        margin: 0;
        font-size: 13px;
        color: var(--on-surface-muted);
      }

      .attribution-links {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }

      .meta-link {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 36px;
        font-size: 13px;
        font-weight: 600;
        color: var(--accent-text);
        text-decoration: none;
      }

      @media (hover: hover) {
        .meta-link:hover {
          text-decoration: underline;
        }
      }

      .meta-link:active {
        opacity: 0.75;
      }

      .meta-link:focus-visible,
      .close-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .meta-link .material-symbols-rounded {
        font-size: 15px;
      }

      .attribution-actions {
        display: flex;
        justify-content: center;
        padding-top: 6px;
      }

      .close-btn {
        min-height: 40px;
        padding: 9px 24px;
        border-radius: var(--radius-pill);
        border: 1px solid var(--surface-border);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      @media (hover: hover) {
        .close-btn:hover {
          border-color: var(--accent);
        }
      }

      .close-btn:active {
        background-color: var(--accent-text);
        color: var(--on-accent);
      }

      @media (pointer: coarse) {
        .copyright-pill,
        .meta-link,
        .close-btn {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class BibleCopyrightFooterComponent {
  readonly version = input.required<BibleVersionInfo>();
  readonly sheetOpen = signal<boolean>(false);

  readonly notice = computed(() => getVersionAttributionNotice(this.version()));
}
