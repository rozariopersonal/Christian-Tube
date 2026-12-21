import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LETTER_SPACING_PRESETS,
  LINE_HEIGHT_PRESETS,
  ReaderAppearanceService,
} from '../../core/services/reader-appearance.service';
import { ReaderFullscreenService } from '../../core/services/reader-fullscreen.service';
import { ReaderColumnsToggleComponent } from './reader-columns-toggle.component';
import { ReaderFontPickerComponent } from './reader-font-picker.component';

@Component({
  selector: 'app-reader-appearance-controls',
  standalone: true,
  imports: [FormsModule, ReaderColumnsToggleComponent, ReaderFontPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (browsingFonts()) {
      <app-reader-font-picker [browsing]="true" (browsingChange)="browsingFonts.set($event)" />
    } @else {
      <div class="appearance-section">
        <span class="label">Paper Theme</span>
        <div class="paper-grid" role="group" aria-label="Paper theme">
          @for (p of appearance.paperThemes(); track p.id) {
            <button
              type="button"
              class="paper-swatch"
              [attr.aria-label]="p.label"
              [class.active]="appearance.paperTheme() === p.id"
              [attr.aria-pressed]="appearance.paperTheme() === p.id"
              [style.background]="p.swatchBg"
              [style.color]="p.swatchFg"
              (click)="appearance.setPaperTheme(p.id)"
            >
              <span class="swatch-aa" aria-hidden="true">Aa</span>
              <span class="swatch-label">{{ p.label }}</span>
            </button>
          }
        </div>
      </div>

      @if (reader() === 'bible') {
        <div class="appearance-section">
          <span class="label">Reading Layout</span>
          <div class="chip-wrap" role="group" aria-label="Reading layout">
            <button
              type="button"
              class="pill-chip"
              [class.active]="appearance.bibleLayout() === 'verses'"
              [attr.aria-pressed]="appearance.bibleLayout() === 'verses'"
              (click)="appearance.setBibleLayout('verses')"
            >
              Verse by Verse
            </button>
            <button
              type="button"
              class="pill-chip"
              [class.active]="appearance.bibleLayout() === 'paragraph'"
              [attr.aria-pressed]="appearance.bibleLayout() === 'paragraph'"
              (click)="appearance.setBibleLayout('paragraph')"
            >
              Paragraph Flow
            </button>
          </div>
        </div>
      }

      <div class="appearance-section">
        <span class="label">Text Formatting</span>
        <div class="format-bar" role="group" aria-label="Text formatting">
          <button
            type="button"
            class="format-btn format-bold"
            aria-label="Bold"
            title="Bold"
            [class.active]="appearance.isBold()"
            [attr.aria-pressed]="appearance.isBold()"
            (click)="appearance.toggleBold()"
          >
            B
          </button>
          <button
            type="button"
            class="format-btn format-italic"
            aria-label="Italic"
            title="Italic"
            [class.active]="appearance.isItalic()"
            [attr.aria-pressed]="appearance.isItalic()"
            (click)="appearance.toggleItalic()"
          >
            I
          </button>
          <button
            type="button"
            class="format-btn format-underline"
            aria-label="Underline"
            title="Underline"
            [class.active]="appearance.isUnderline()"
            [attr.aria-pressed]="appearance.isUnderline()"
            (click)="appearance.toggleUnderline()"
          >
            U
          </button>
        </div>
      </div>

      <div class="appearance-section">
        <app-reader-font-picker [browsing]="false" (browsingChange)="browsingFonts.set($event)" />
      </div>

      <div class="appearance-section">
        <span class="label">Font Size: {{ appearance.fontSize() }}px</span>
        <input
          type="range"
          aria-label="Font size"
          min="13"
          max="28"
          [ngModel]="appearance.fontSize()"
          (ngModelChange)="appearance.setFontSize($event)"
        />
      </div>

      <div class="appearance-section">
        <div class="section-head">
          <span class="label">Line Spacing: {{ appearance.lineHeight() }}</span>
          <div class="step-group">
            <button
              type="button"
              class="step-btn"
              aria-label="Decrease line spacing"
              [disabled]="appearance.lineHeight() <= 1.3"
              (click)="appearance.stepLineHeight(-0.05)"
            >
              −
            </button>
            <button
              type="button"
              class="step-btn"
              aria-label="Increase line spacing"
              [disabled]="appearance.lineHeight() >= 2.2"
              (click)="appearance.stepLineHeight(0.05)"
            >
              +
            </button>
          </div>
        </div>
        <div class="chip-wrap" role="group" aria-label="Line spacing presets">
          @for (p of linePresets; track p.id) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="Math.abs(appearance.lineHeight() - p.value) < 0.03"
              [attr.aria-pressed]="Math.abs(appearance.lineHeight() - p.value) < 0.03"
              (click)="appearance.setLineHeight(p.value)"
            >
              {{ p.label }}
            </button>
          }
        </div>
        <input
          type="range"
          aria-label="Line spacing"
          min="1.3"
          max="2.2"
          step="0.05"
          [ngModel]="appearance.lineHeight()"
          (ngModelChange)="appearance.setLineHeight($event)"
        />
      </div>

      <div class="appearance-section">
        <div class="section-head">
          <span class="label"> Letter Spacing: {{ appearance.formatLetterSpacing() }} </span>
          <div class="step-group">
            <button
              type="button"
              class="step-btn"
              aria-label="Decrease letter spacing"
              [disabled]="appearance.letterSpacing() <= -0.04"
              (click)="appearance.stepLetterSpacing(-0.01)"
            >
              −
            </button>
            <button
              type="button"
              class="step-btn"
              aria-label="Increase letter spacing"
              [disabled]="appearance.letterSpacing() >= 0.12"
              (click)="appearance.stepLetterSpacing(0.01)"
            >
              +
            </button>
          </div>
        </div>
        <div class="chip-wrap" role="group" aria-label="Letter spacing presets">
          @for (p of letterPresets; track p.id) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="Math.abs(appearance.letterSpacing() - p.value) < 0.005"
              [attr.aria-pressed]="Math.abs(appearance.letterSpacing() - p.value) < 0.005"
              (click)="appearance.setLetterSpacing(p.value)"
            >
              {{ p.label }}
            </button>
          }
        </div>
        <input
          type="range"
          aria-label="Letter spacing"
          min="-0.04"
          max="0.12"
          step="0.01"
          [ngModel]="appearance.letterSpacing()"
          (ngModelChange)="appearance.setLetterSpacing($event)"
        />
      </div>

      @if (reader() === 'book') {
        <div class="appearance-section">
          <span class="label">Alignment</span>
          <div class="chip-wrap" role="group" aria-label="Text alignment">
            <button
              type="button"
              class="pill-chip"
              [class.active]="appearance.bookAlign() === 'left'"
              [attr.aria-pressed]="appearance.bookAlign() === 'left'"
              (click)="appearance.setBookAlign('left')"
            >
              Left
            </button>
            <button
              type="button"
              class="pill-chip"
              [class.active]="appearance.bookAlign() === 'justify'"
              [attr.aria-pressed]="appearance.bookAlign() === 'justify'"
              (click)="appearance.setBookAlign('justify')"
            >
              Justify
            </button>
          </div>
        </div>

        <div class="appearance-section">
          <span class="label">Margins</span>
          <div class="chip-wrap" role="group" aria-label="Page margins">
            @for (m of margins; track m) {
              <button
                type="button"
                class="pill-chip"
                [class.active]="appearance.bookMargin() === m"
                [attr.aria-pressed]="appearance.bookMargin() === m"
                (click)="appearance.setBookMargin(m)"
              >
                {{ m[0].toUpperCase() + m.slice(1) }}
              </button>
            }
          </div>
        </div>
      }

      <div class="appearance-section">
        <span class="label">Columns &amp; Page Layout</span>
        <div class="chip-wrap">
          <app-reader-columns-toggle [showLayoutToggle]="reader() === 'bible'" />
        </div>
      </div>

      <div class="appearance-section">
        <span class="label">Auto-Fullscreen (Idle)</span>
        <div class="chip-wrap" role="group" aria-label="Auto-fullscreen delay">
          @for (opt of autoFullscreenOptions; track opt.value) {
            <button
              type="button"
              class="pill-chip"
              [class.active]="fullscreen.autoFullscreenSeconds() === opt.value"
              [attr.aria-pressed]="fullscreen.autoFullscreenSeconds() === opt.value"
              (click)="fullscreen.setAutoFullscreenSeconds(opt.value)"
            >
              {{ opt.label }}
            </button>
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        min-inline-size: 0;
      }

      input[type='range'] {
        min-inline-size: 0;
        width: 100%;
        max-inline-size: 100%;
        accent-color: var(--accent);
      }

      button:focus-visible,
      input:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: var(--space-0-5);
      }

      .pill-chip {
        min-block-size: var(--control-sm);
        block-size: auto;
        max-inline-size: 100%;
        white-space: normal;
        cursor: pointer;
      }

      .pill-chip.active,
      .pill-chip[aria-pressed='true'] {
        color: var(--accent-text);
      }

      .appearance-section {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        min-inline-size: 0;
      }

      .label {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--on-surface-muted);
      }

      .paper-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 4.5em), 1fr));
        gap: var(--space-2);
      }

      .paper-swatch {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        padding: var(--space-2) var(--space-1);
        min-inline-size: 0;
        overflow-wrap: anywhere;
        border-radius: var(--radius-md);
        border: var(--border-focus) solid var(--surface-border);
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          box-shadow var(--dur-fast) var(--ease-standard);
      }

      .paper-swatch:active {
        transform: scale(0.98);
      }

      @media (hover: hover) {
        .paper-swatch:hover {
          border-color: var(--accent);
        }
      }

      .paper-swatch.active {
        border-color: var(--accent);
        box-shadow: 0 0 0 1px var(--accent);
      }

      .swatch-aa {
        font-family: Georgia, serif;
        font-size: var(--text-title-md);
        font-weight: 700;
      }

      .swatch-label {
        font-size: var(--text-label-sm);
        font-weight: 600;
      }

      .section-head {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: var(--space-2);
      }

      .step-group {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
      }

      .step-btn {
        min-inline-size: var(--control-sm);
        min-block-size: var(--control-sm);
        border-radius: var(--radius-pill);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
        color: var(--on-surface);
        font-weight: 700;
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .step-btn:active:not(:disabled) {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      @media (hover: hover) {
        .step-btn:hover:not(:disabled) {
          border-color: var(--accent);
          background-color: var(--surface-hover);
          color: var(--accent-text);
        }
      }

      .step-btn:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }

      .format-bar {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--space-2);
        padding: var(--space-1);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid var(--surface-border);
        background-color: var(--surface-variant);
      }

      .format-btn {
        min-block-size: var(--control-sm);
        border-radius: var(--radius-sm);
        border: var(--border-hairline) solid transparent;
        background-color: transparent;
        color: var(--on-surface);
        font-size: var(--text-body-md);
        cursor: pointer;
        transition:
          border-color var(--dur-fast) var(--ease-standard),
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .format-btn:active {
        background-color: var(--accent-soft);
      }

      @media (hover: hover) {
        .format-btn:hover {
          background-color: var(--surface-hover);
          border-color: var(--surface-border);
        }
      }

      .format-btn.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .format-bold {
        font-weight: 700;
      }

      .format-italic {
        font-style: italic;
        font-family: Georgia, serif;
      }

      .format-underline {
        text-decoration: underline;
      }

      @media (pointer: coarse) {
        .step-btn {
          min-inline-size: var(--touch-min);
          min-block-size: var(--touch-min);
        }

        .format-btn,
        .pill-chip,
        .paper-swatch {
          min-block-size: var(--touch-min);
        }
      }
    `,
  ],
})
export class ReaderAppearanceControlsComponent {
  readonly reader = input.required<'book' | 'bible'>();
  readonly margins = ['narrow', 'medium', 'wide'] as const;
  readonly appearance = inject(ReaderAppearanceService);
  readonly fullscreen = inject(ReaderFullscreenService);
  readonly autoFullscreenOptions = [
    { value: 0, label: 'Off' },
    { value: 30, label: '30s' },
    { value: 60, label: '1m' },
    { value: 120, label: '2m' },
  ] as const;
  readonly browsingFonts = signal(false);
  readonly linePresets = LINE_HEIGHT_PRESETS;
  readonly letterPresets = LETTER_SPACING_PRESETS;
  readonly Math = Math;
}
