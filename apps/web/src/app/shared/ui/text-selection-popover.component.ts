import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HighlightUsageService } from '../services/highlight-usage.service';
import {
  ACCENT_COUNT,
  HIGHLIGHT_PALETTE,
  HighlightSwatch,
  SHADES_PER_ACCENT,
  contrastColorFor,
  migrateLegacyWebHex,
} from './highlight-palette';
import { InlineToolbarAnchor } from './text-highlight.util';

export const READER_HIGHLIGHT_SWATCHES = HIGHLIGHT_PALETTE.map((s) => s.hex);

@Component({
  selector: 'app-text-selection-popover',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="sel-popover"
      role="toolbar"
      aria-label="Reader actions"
      [class.stacked]="stacked()"
      [class.docked]="docked()"
      [class.floating-sheet]="floatingSheet() && !docked()"
      [class.below]="anchor().placement === 'below'"
      [class.expanded]="paletteExpanded()"
      [style.top.px]="docked() ? null : anchor().top"
      [style.left.px]="docked() ? null : anchor().left"
      (mousedown)="!stacked() && !floatingSheet() && $event.preventDefault()"
      (click)="$event.stopPropagation()"
    >
      @if (docked() || floatingSheet()) {
        @if (docked()) {
          <div class="dock-handle" aria-hidden="true"><span></span></div>
        }
        <div class="dock-heading">
          <span class="dock-heading-icon material-symbols-rounded" aria-hidden="true">auto_awesome</span>
          <span class="dock-heading-copy">
            <strong>{{ headingLabel() }}</strong>
            <small>{{ referenceLabel() }}</small>
          </span>
          @if (floatingSheet() && !docked() && showClose()) {
            <button
              type="button"
              class="dock-close"
              title="Close"
              aria-label="Close"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
        <div class="dock-palette" role="group" aria-label="Highlight colours">
          <span class="dock-palette-icon material-symbols-rounded" aria-hidden="true">palette</span>
          @if (showClear() || activeColor()) {
            <button type="button" class="dock-clear" aria-label="Clear highlight" title="Clear highlight" (click)="onClear()">
              <span class="material-symbols-rounded" aria-hidden="true">format_color_reset</span>
            </button>
          }
          <div #swatchStrip class="dock-swatches">
            @for (s of orderedSwatches(); track s.index) {
              <button type="button" class="dock-swatch" [class.active]="isColorActive(s.hex)"
                [attr.data-swatch-active]="isColorActive(s.hex) ? 'true' : null"
                [attr.aria-pressed]="isColorActive(s.hex)" [attr.aria-label]="'Highlight ' + s.name"
                [title]="s.name" (click)="pickSwatch(s)">
                <span [style.background-color]="s.hex"></span>
              </button>
            }
          </div>
        </div>
        <div class="dock-actions" role="group" aria-label="Selected verse actions">
          @if (showAskAi()) { <button type="button" class="dock-action active" aria-label="Ask AI" title="Ask AI" (click)="askAi.emit()"><span class="material-symbols-rounded">auto_awesome</span><small>Ask AI</small></button> }
          @if (showBookmark()) { <button type="button" class="dock-action" [class.active]="isBookmarked()" [attr.aria-pressed]="isBookmarked()" aria-label="Save" title="Save" (click)="toggleBookmark.emit()"><span class="material-symbols-rounded">{{ isBookmarked() ? 'bookmark' : 'bookmark_add' }}</span><small>{{ isBookmarked() ? 'Saved' : 'Save' }}</small></button> }
          @if (showNote()) { <button type="button" class="dock-action" [class.active]="hasNote()" aria-label="Note" title="Note" (click)="openNote.emit()"><span class="material-symbols-rounded">edit_note</span><small>Note</small></button> }
          @if (showCopy()) { <button type="button" class="dock-action" aria-label="Copy" title="Copy" (click)="copy.emit()"><span class="material-symbols-rounded">content_copy</span><small>Copy</small></button> }
          @if (showShare()) { <button type="button" class="dock-action" aria-label="Share" title="Share" (click)="share.emit()"><span class="material-symbols-rounded">share</span><small>Share</small></button> }
          @if (showStudy()) { <button type="button" class="dock-action" aria-label="Study" title="Study" (click)="openStudy.emit()"><span class="material-symbols-rounded">auto_stories</span><small>Study</small></button> }
        </div>
      }

      @if (!docked() && !floatingSheet()) {
      @if (!stacked() && paletteExpanded() && anchor().placement !== 'below') {
        <div class="palette-panel top" role="group" aria-label="All highlight colours">
          @for (row of paletteRows; track $index) {
            <div class="palette-row">
              @for (s of row; track s.index) {
                <button
                  type="button"
                  class="swatch-btn"
                  [class.active]="isColorActive(s.hex)"
                  [attr.aria-pressed]="isColorActive(s.hex)"
                  [style.background-color]="s.hex"
                  [style.color]="contrastFor(s.hex)"
                  [attr.aria-label]="'Highlight ' + s.name"
                  [title]="s.name"
                  (click)="pickSwatch(s)"
                >
                  @if (isColorActive(s.hex)) {
                    <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                      >check</span
                    >
                  }
                </button>
              }
            </div>
          }
        </div>
      }

      @if (stacked()) {
        <div #swatchStrip class="swatch-strip" role="group" aria-label="Highlight colours">
          <span class="swatch-edge" aria-hidden="true"></span>
          <button
            type="button"
            class="pop-btn"
            title="Clear highlight"
            aria-label="Clear highlight"
            (click)="onClear()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">format_color_reset</span>
          </button>
          @for (s of orderedSwatches(); track s.index) {
            <button
              type="button"
              class="strip-swatch"
              [attr.data-swatch-active]="isColorActive(s.hex) ? 'true' : null"
              [attr.aria-pressed]="isColorActive(s.hex)"
              [attr.aria-label]="'Highlight ' + s.name"
              [title]="s.name"
              (click)="pickSwatch(s)"
            >
              <span
                class="swatch-btn"
                [class.active]="isColorActive(s.hex)"
                [style.background-color]="s.hex"
                [style.color]="contrastFor(s.hex)"
              >
                @if (isColorActive(s.hex)) {
                  <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                    >check</span
                  >
                }
              </span>
            </button>
          }
          <span class="swatch-edge" aria-hidden="true"></span>
        </div>
      }
      <div class="action-row">
        @if (!stacked()) {
          <div class="pop-group">
            @for (s of topSwatches(); track s.index) {
              <button
                type="button"
                class="swatch-btn"
                [class.active]="isColorActive(s.hex)"
                [attr.aria-pressed]="isColorActive(s.hex)"
                [style.background-color]="s.hex"
                [style.color]="contrastFor(s.hex)"
                [attr.aria-label]="'Highlight ' + s.name"
                [title]="s.name"
                (click)="pickSwatch(s)"
              >
                @if (isColorActive(s.hex)) {
                  <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                    >check</span
                  >
                }
              </button>
            }
            <button
              type="button"
              class="pop-btn expand-btn"
              [class.active]="paletteExpanded()"
              [attr.aria-expanded]="paletteExpanded()"
              [title]="paletteExpanded() ? 'Fewer colours' : 'More colours'"
              [attr.aria-label]="paletteExpanded() ? 'Fewer colours' : 'More colours'"
              (click)="paletteExpanded.set(!paletteExpanded())"
            >
              <span class="material-symbols-rounded" aria-hidden="true">
                {{ paletteExpanded() ? 'expand_less' : 'expand_more' }}
              </span>
            </button>
            <button
              type="button"
              class="pop-btn"
              title="Clear highlight"
              aria-label="Clear highlight"
              (click)="onClear()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">format_color_reset</span>
            </button>
          </div>

          <span class="pop-sep" aria-hidden="true"></span>
        }

        <div class="pop-group">
          @if (showAskAi()) {
            <button
              type="button"
              class="pop-btn active"
              title="Ask AI"
              aria-label="Ask AI"
              (click)="askAi.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
            </button>
          }
          @if (showBookmark()) {
            <button
              type="button"
              class="pop-btn"
              [class.active]="isBookmarked()"
              [attr.aria-pressed]="isBookmarked()"
              title="Bookmark"
              aria-label="Bookmark"
              (click)="toggleBookmark.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">bookmark</span>
            </button>
          }
          @if (showNote()) {
            <button
              type="button"
              class="pop-btn"
              [class.active]="hasNote()"
              [attr.aria-pressed]="hasNote()"
              title="Note"
              aria-label="Note"
              (click)="openNote.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">edit_note</span>
            </button>
          }
          @if (showCompare()) {
            <button
              type="button"
              class="pop-btn"
              title="Compare"
              aria-label="Compare"
              (click)="compare.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">compare_arrows</span>
            </button>
          }
          @if (showCopy()) {
            <button
              type="button"
              class="pop-btn"
              title="Copy"
              aria-label="Copy"
              (click)="copy.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">content_copy</span>
            </button>
          }
          @if (showShare()) {
            <button
              type="button"
              class="pop-btn"
              title="Share"
              aria-label="Share"
              (click)="share.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">share</span>
            </button>
          }
          @if (showCrossRefs()) {
            <button
              type="button"
              class="pop-btn"
              title="Cross-References"
              aria-label="Cross-References"
              (click)="openCrossRefs.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">alt_route</span>
            </button>
          }
          @if (crossRefCount() > 0) {
            <button
              type="button"
              class="pop-chip"
              title="Cross-References"
              aria-label="Cross-Refs"
              (click)="openCrossRefs.emit()"
            >
              ↗ {{ crossRefCount() }}
            </button>
          }
          @if (studyTermCount() > 0) {
            <button
              type="button"
              class="pop-chip"
              title="Study & Lexicon"
              aria-label="Study"
              (click)="openStudy.emit()"
            >
              <span class="material-symbols-rounded chip-ic" aria-hidden="true">school</span>
              {{ studyTermCount() }}
            </button>
          }
          @if (showClose()) {
            <button
              type="button"
              class="pop-btn close-btn"
              title="Close"
              aria-label="Close"
              (click)="closed.emit()"
            >
              <span class="material-symbols-rounded" aria-hidden="true">close</span>
            </button>
          }
        </div>
      </div>

      @if (!stacked() && paletteExpanded() && anchor().placement === 'below') {
        <div class="palette-panel bottom" role="group" aria-label="All highlight colours">
          @for (row of paletteRows; track $index) {
            <div class="palette-row">
              @for (s of row; track s.index) {
                <button
                  type="button"
                  class="swatch-btn"
                  [class.active]="isColorActive(s.hex)"
                  [attr.aria-pressed]="isColorActive(s.hex)"
                  [style.background-color]="s.hex"
                  [style.color]="contrastFor(s.hex)"
                  [attr.aria-label]="'Highlight ' + s.name"
                  [title]="s.name"
                  (click)="pickSwatch(s)"
                >
                  @if (isColorActive(s.hex)) {
                    <span class="material-symbols-rounded swatch-check" aria-hidden="true"
                      >check</span
                    >
                  }
                </button>
              }
            </div>
          }
        </div>
      }
      }
    </div>
  `,
  styles: [
    `
      .sel-popover {
        position: fixed;
        transform: translate(-50%, -100%);
        z-index: var(--z-popover);
        display: flex;
        flex-direction: column;
        align-items: center;
        max-width: min(560px, calc(100vw - 16px));
        width: max-content;
        border-radius: var(--radius-xl);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        box-shadow: var(--shadow-3);
        overflow: hidden;
      }

      button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .sel-popover.below {
        transform: translate(-50%, 0);
      }

      .docked {
        position: fixed;
        inset-inline-start: 50%;
        inset-block-start: auto;
        inset-block-end: calc(var(--shell-bottom-offset, 0px) + env(safe-area-inset-bottom, 0px) + 8px);
        transform: translateX(-50%);
        align-items: stretch;
        box-sizing: border-box;
        width: min(640px, calc(100vw - 32px));
        max-width: 640px;
        padding: 0 12px 10px;
        border-radius: 24px;
        box-shadow: var(--shadow-3);
      }

      .dock-handle { display: grid; place-items: center; height: 23px; flex: 0 0 23px; }
      .dock-handle span { width: 36px; height: 4px; border-radius: var(--radius-pill); background: var(--surface-border); }
      .dock-heading { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 0 6px 12px; }
      .dock-heading-icon { display: grid; place-items: center; width: 48px; height: 48px; flex: 0 0 48px; border-radius: 14px; color: var(--accent-text); background: var(--accent-soft); font-size: 23px; }
      .dock-heading-copy { display: grid; min-width: 0; gap: 2px; }
      .dock-heading-copy strong { color: var(--on-surface); font-size: var(--text-label-lg); font-weight: 700; }
      .dock-heading-copy small { overflow: hidden; color: var(--on-surface-muted); font-size: var(--text-label-sm); text-overflow: ellipsis; white-space: nowrap; }

      .dock-palette { display: flex; align-items: center; min-width: 0; height: 56px; border: var(--border-hairline) solid var(--surface-border); border-radius: 18px; background: color-mix(in srgb, var(--surface-variant) 58%, transparent); }
      .dock-palette-icon { display: grid; place-items: center; width: 48px; height: 32px; flex: 0 0 48px; color: var(--on-surface-muted); border-right: var(--border-hairline) solid var(--surface-border); font-size: 19px; }
      .dock-clear { display: grid; place-items: center; width: 44px; height: 44px; flex: 0 0 44px; color: var(--on-surface-muted); }
      .dock-swatches { display: flex; align-items: center; gap: 2px; min-width: 0; padding: 0 6px; overflow-x: auto; scrollbar-width: thin; }
      .dock-swatch { display: grid; place-items: center; width: 48px; height: 48px; flex: 0 0 48px; }
      .dock-swatch span { width: 34px; height: 34px; border: 1.5px solid var(--surface-border-strong); border-radius: 50%; }
      .dock-swatch.active span { box-shadow: 0 0 0 2px var(--on-surface); }
      .dock-actions { display: flex; align-items: center; justify-content: space-around; gap: 4px; min-width: 0; padding-top: 12px; overflow-x: auto; }
      .dock-action { display: flex; flex: 1 0 58px; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-width: 58px; height: 76px; border-radius: 18px; color: var(--on-surface); }
      .dock-action > .material-symbols-rounded { font-size: 24px; }
      .dock-action small { color: var(--on-surface); font-size: var(--text-label-sm); line-height: 1.15; }
      .dock-action.active { color: var(--accent-text); background: var(--accent-soft); }
      .dock-action.active small { color: var(--accent-text); }

      .dock-close {
        margin-inline-start: auto;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        flex: 0 0 28px;
        border-radius: var(--radius-pill);
        color: var(--on-surface-muted);
      }
      @media (hover: hover) {
        .dock-close:hover {
          background: var(--surface-hover);
          color: var(--on-surface);
        }
      }
      .dock-close .material-symbols-rounded { font-size: 16px; }

      .sel-popover.floating-sheet {
        align-items: stretch;
        box-sizing: border-box;
        width: min(400px, calc(100vw - 24px));
        max-width: min(400px, calc(100vw - 24px));
        padding: 10px;
        border-radius: 18px;
        box-shadow: var(--shadow-3);
      }
      .floating-sheet .dock-heading { gap: 8px; padding: 0 2px 8px; }
      .floating-sheet .dock-heading-icon { width: 32px; height: 32px; flex-basis: 32px; border-radius: 10px; font-size: 17px; }
      .floating-sheet .dock-heading-copy { flex: 1; }
      .floating-sheet .dock-heading-copy strong { font-size: var(--text-label-md, 13px); line-height: 1.2; }
      .floating-sheet .dock-heading-copy small { font-size: 11px; line-height: 1.2; }
      .floating-sheet .dock-palette { height: 36px; border: none; border-radius: 0; background: transparent; }
      .floating-sheet .dock-palette-icon { width: 28px; height: 20px; flex-basis: 28px; font-size: 16px; border-right: none; }
      .floating-sheet .dock-clear { width: 34px; height: 34px; flex-basis: 34px; }
      .floating-sheet .dock-swatches { gap: 2px; padding: 0 4px; }
      .floating-sheet .dock-swatch { width: 34px; height: 34px; flex-basis: 34px; }
      .floating-sheet .dock-swatch span { width: 22px; height: 22px; }
      .floating-sheet .dock-actions { gap: 4px; padding-top: 8px; }
      .floating-sheet .dock-action { min-width: 48px; height: 50px; border-radius: 12px; gap: 3px; }
      .floating-sheet .dock-action > .material-symbols-rounded { font-size: 19px; }
      .floating-sheet .dock-action small { font-size: 11px; }

      .action-row {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: 6px;
        min-height: var(--control-md);
        max-width: 100%;
        overflow-x: auto;
        scrollbar-width: none;
        padding: 6px 10px;
      }

      .stacked {
        max-width: min(400px, calc(100vw - 16px));
      }

      .stacked .action-row,
      .swatch-strip {
        box-sizing: border-box;
        min-width: 0;
        justify-content: start;
        padding: var(--space-1);
        scrollbar-width: thin;
      }

      .stacked .action-row::-webkit-scrollbar {
        display: initial;
      }

      .swatch-strip {
        display: flex;
        width: 0;
        min-width: 100%;
        padding-inline: 0;
        overflow-x: auto;
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      /* Keep space after the last swatch inside the scrollable strip too. */
      .swatch-edge {
        flex: 0 0 12px;
      }

      .stacked .pop-btn,
      .stacked .pop-chip,
      .strip-swatch {
        min-width: 44px;
        min-height: 44px;
        flex: 0 0 auto;
        display: grid;
        place-items: center;
        padding: 0;
      }

      .stacked .pop-chip {
        grid-auto-flow: column;
      }
      .stacked .pop-btn .material-symbols-rounded {
        font-size: 23px;
      }
      .stacked button:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: -2px;
      }

      .action-row::-webkit-scrollbar {
        display: none;
      }

      .palette-panel {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 10px var(--space-3);
        width: 100%;
        background-color: var(--surface);
      }

      .palette-panel.top {
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .palette-panel.bottom {
        border-top: var(--border-hairline) solid var(--surface-border);
      }

      .palette-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
      }

      .pop-group {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        gap: var(--space-1);
        flex-shrink: 0;
      }

      .swatch-btn {
        width: 22px;
        height: 22px;
        border-radius: var(--radius-pill);
        border: 1.5px solid var(--surface-border-strong);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        transition:
          transform var(--dur-instant) var(--ease-standard),
          border-color var(--dur-instant) var(--ease-standard);
      }

      .swatch-btn:active {
        transform: scale(0.94);
      }

      @media (hover: hover) {
        .swatch-btn:hover {
          transform: scale(1.12);
        }
      }

      .swatch-btn.active {
        border-color: var(--on-surface);
        box-shadow: 0 0 0 1.5px var(--on-surface);
      }

      .swatch-check {
        font-size: 13px;
        font-weight: 700;
        line-height: 1;
      }

      .pop-sep {
        width: 1px;
        height: 20px;
        background-color: var(--surface-border);
        flex-shrink: 0;
      }

      .pop-btn {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-pill);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        color: var(--on-surface);
        transition:
          background-color var(--dur-instant) var(--ease-standard),
          color var(--dur-instant) var(--ease-standard);
      }

      .pop-btn:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .pop-btn:hover {
          background-color: var(--surface-hover);
        }
      }

      .pop-btn.active {
        color: var(--accent-text);
        background-color: var(--accent-soft);
      }

      .pop-btn .material-symbols-rounded {
        font-size: 17px;
      }

      .pop-chip {
        height: 26px;
        padding: 0 var(--space-2);
        border-radius: var(--radius-pill);
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        font-size: var(--text-label-md);
        font-weight: 700;
        color: var(--accent-text);
        background-color: var(--accent-soft);
        border: var(--border-hairline) solid var(--surface-border);
        transition:
          background-color var(--dur-instant) var(--ease-standard),
          border-color var(--dur-instant) var(--ease-standard);
      }

      .pop-chip:active {
        border-color: var(--accent);
        background-color: var(--surface-hover);
      }

      @media (hover: hover) {
        .pop-chip:hover {
          border-color: var(--accent);
        }
      }

      .pop-chip .chip-ic {
        font-size: 14px;
      }

      @media (pointer: coarse) {
        .pop-btn,
        .pop-chip,
        .strip-swatch {
          min-width: 44px;
          min-height: 44px;
        }
      }
    `,
  ],
})
export class TextSelectionPopoverComponent {
  private readonly usage = inject(HighlightUsageService);

  readonly anchor = input.required<InlineToolbarAnchor>();
  readonly stacked = input(false);
  readonly docked = input(false);
  readonly floatingSheet = input(false);
  readonly selectedCount = input(1);
  readonly selectionUnitLabel = input('verse');
  readonly selectionUnitPluralLabel = input<string | null>(null);
  readonly selectionTitle = input<string | null>(null);
  readonly referenceLabel = input('');
  readonly showCrossRefs = input(false);
  readonly allSwatches = HIGHLIGHT_PALETTE;
  readonly activeColor = input<string | null>(null);
  readonly showClear = input(false);
  readonly showAskAi = input<boolean>(false);
  readonly showBookmark = input<boolean>(false);
  readonly isBookmarked = input<boolean>(false);
  readonly showNote = input<boolean>(false);
  readonly hasNote = input<boolean>(false);
  readonly showCompare = input<boolean>(false);
  readonly showCopy = input<boolean>(true);
  readonly showShare = input<boolean>(true);
  readonly showStudy = input<boolean>(false);
  readonly showClose = input<boolean>(true);
  readonly crossRefCount = input<number>(0);
  readonly studyTermCount = input<number>(0);

  readonly highlight = output<string>();
  readonly clear = output<void>();
  readonly askAi = output<void>();
  readonly toggleBookmark = output<void>();
  readonly openNote = output<void>();
  readonly compare = output<void>();
  readonly copy = output<void>();
  readonly share = output<void>();
  readonly openCrossRefs = output<void>();
  readonly openStudy = output<void>();
  readonly closed = output<void>();

  private readonly swatchStrip = viewChild<ElementRef<HTMLElement>>('swatchStrip');

  readonly paletteExpanded = signal(false);
  readonly topSwatches = signal<HighlightSwatch[]>(this.usage.topSwatches(3));
  readonly orderedSwatches = signal<HighlightSwatch[]>(
    this.usage.topSwatches(HIGHLIGHT_PALETTE.length),
  );

  constructor() {
    effect(() => {
      if (!this.stacked() && !this.floatingSheet() && !this.docked()) return;
      const strip = this.swatchStrip()?.nativeElement;
      const active = this.activeColor();
      if (!strip || !active) return;
      queueMicrotask(() => {
        const activeBtn = strip.querySelector<HTMLElement>('[data-swatch-active="true"]');
        activeBtn?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
      });
    });
  }

  readonly paletteRows: readonly (readonly HighlightSwatch[])[] = Array.from(
    { length: SHADES_PER_ACCENT },
    (_, shade) => HIGHLIGHT_PALETTE.slice(shade * ACCENT_COUNT, (shade + 1) * ACCENT_COUNT),
  );

  contrastFor(hex: string): string {
    return contrastColorFor(hex);
  }

  headingLabel(): string {
    const explicit = this.selectionTitle();
    if (explicit) return explicit;
    const unit = this.selectionUnitLabel();
    const plural = this.selectionUnitPluralLabel() ?? `${unit}s`;
    return `Selected ${this.selectedCount() === 1 ? unit : plural}`;
  }

  isColorActive(swatchHex: string): boolean {
    const active = this.activeColor();
    if (!active) return false;
    const normalizedActive = migrateLegacyWebHex(active).slice(0, 7).toUpperCase();
    return normalizedActive === swatchHex.toUpperCase();
  }

  pickSwatch(swatch: HighlightSwatch): void {
    if (this.isColorActive(swatch.hex)) {
      this.paletteExpanded.set(false);
      this.clear.emit();
      return;
    }
    this.usage.record(swatch.index);
    this.paletteExpanded.set(false);
    this.highlight.emit(swatch.hex);
  }

  onClear(): void {
    this.paletteExpanded.set(false);
    this.clear.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.paletteExpanded()) {
      this.paletteExpanded.set(false);
    }
  }
}
