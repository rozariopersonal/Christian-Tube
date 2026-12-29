import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ThemeService } from '../../../core/theme/theme.service';
import { CaModalSheetComponent } from '../../../shared/ui/feedback/ca-modal-sheet.component';
import {
  CaSegment,
  CaSegmentedControlComponent,
} from '../../../shared/ui/inputs/ca-segmented-control.component';
import { CaSliderComponent } from '../../../shared/ui/inputs/ca-slider.component';
import {
  TextAlignOption,
  WordFeedItem,
  WordsCardStyleOverrides,
  computeDynamicQuotePx,
  resolveCardAppearance,
} from '../models/words-feed.model';
import {
  BACKGROUND_PRESETS,
  COLOR_PALETTE,
  findFontOption,
  getFontsForLanguage,
  getLanguageForVersion,
  resolvePresetCssBackground,
  resolvePresetDefaultText,
} from '../models/words-theme.catalog';
import { WordsPreferencesService } from '../services/words-preferences.service';

@Component({
  selector: 'app-words-style-drawer',
  standalone: true,
  imports: [CaModalSheetComponent, CaSegmentedControlComponent, CaSliderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ca-modal-sheet [open]="true" title="Style Studio" (closed)="closed.emit()">
      <div class="style-scroll">
        <div
          class="mini-preview"
          [style.background]="previewBackground()"
          [style.color]="effectiveAppearance().textColorHex"
        >
          <p
            class="mini-quote"
            [style.fontFamily]="previewFontCss()"
            [style.fontSize.px]="previewFontPx()"
            [style.fontWeight]="effectiveAppearance().isBold ? '700' : '400'"
            [style.fontStyle]="effectiveAppearance().isItalic ? 'italic' : 'normal'"
            [style.textAlign]="effectiveAppearance().textAlign"
          >
            “{{ previewText() }}”
          </p>
          <span
            class="mini-ref"
            [style.textAlign]="effectiveAppearance().textAlign"
          >
            {{ card()?.referenceLabel || 'Psalms 23:1' }}
          </span>
        </div>

        <div class="scope-row">
          <span class="scope-label">Apply changes to</span>
          <ca-segmented-control
            class="seg-mini"
            size="sm"
            ariaLabel="Apply style scope"
            [segments]="scopeSegments"
            [value]="applyToAll()"
            (valueChange)="applyToAll.set($event)"
          />
        </div>

        <section class="sec">
          <div class="sec-head">
            <h3 class="sec-title">Typography</h3>
            <span class="scale-val">{{ (effectiveAppearance().fontSizeScale * 100).toFixed(0) }}%</span>
          </div>
          <div class="typo-controls">
            <ca-slider
              class="scale-slider"
              ariaLabel="Quote font size scale"
              [min]="80"
              [max]="150"
              [step]="10"
              unit="%"
              [showValue]="false"
              [value]="scalePercent()"
              (valueChange)="onScalePercent($event)"
            />
            <div class="fmt-btns" role="group" aria-label="Text formatting and alignment">
              <button
                type="button"
                class="fmt-btn"
                [class.active]="effectiveAppearance().isBold"
                [attr.aria-pressed]="effectiveAppearance().isBold"
                aria-label="Bold"
                title="Bold"
                (click)="toggleBold()"
              >
                <strong>B</strong>
              </button>
              <button
                type="button"
                class="fmt-btn"
                [class.active]="effectiveAppearance().isItalic"
                [attr.aria-pressed]="effectiveAppearance().isItalic"
                aria-label="Italic"
                title="Italic"
                (click)="toggleItalic()"
              >
                <em>I</em>
              </button>
              @for (al of alignments; track al.id) {
                <button
                  type="button"
                  class="fmt-btn"
                  [class.active]="effectiveAppearance().textAlign === al.id"
                  [attr.aria-pressed]="effectiveAppearance().textAlign === al.id"
                  [attr.aria-label]="al.label"
                  [title]="al.label"
                  (click)="setAlign(al.id)"
                >
                  <span class="material-symbols-rounded" aria-hidden="true">{{ al.icon }}</span>
                </button>
              }
            </div>
          </div>
        </section>

        <section class="sec">
          <h3 class="sec-title">Font Family</h3>
          <div class="font-grid" role="group" aria-label="Font family">
            @for (f of fonts(); track f.id) {
              <button
                type="button"
                class="font-card"
                [class.active]="activeFontId() === f.id"
                [attr.aria-pressed]="activeFontId() === f.id"
                (click)="selectFont(f.id)"
              >
                <span class="font-glyph" [style.fontFamily]="f.cssFamily" aria-hidden="true">{{ f.sampleGlyph }}</span>
                <span class="font-name">{{ f.name }}</span>
                <span class="font-sub">{{ f.subtitle }}</span>
              </button>
            }
          </div>
        </section>

        <section class="sec">
          <div class="sec-head">
            <h3 class="sec-title">Text Color</h3>
            <button type="button" class="link-btn" (click)="resetTextColor()">
              Auto
            </button>
          </div>
          <div class="color-row" role="group" aria-label="Text color">
            @for (c of colors; track c.hex) {
              <button
                type="button"
                class="color-dot"
                [style.backgroundColor]="c.hex"
                [class.active]="effectiveAppearance().textColorHex.toUpperCase() === c.hex.toUpperCase()"
                [attr.aria-pressed]="effectiveAppearance().textColorHex.toUpperCase() === c.hex.toUpperCase()"
                [attr.aria-label]="c.name"
                [title]="c.name"
                (click)="selectColor(c.hex)"
              ></button>
            }
          </div>
        </section>

        <section class="sec">
          <h3 class="sec-title">Background Theme</h3>
          <div class="preset-grid" role="group" aria-label="Background theme">
            @for (p of presets; track p.id) {
              <button
                type="button"
                class="preset-tile"
                [class.active]="activePresetId() === p.id"
                [attr.aria-pressed]="activePresetId() === p.id"
                (click)="selectPreset(p.id)"
              >
                <span
                  class="preset-swatch"
                  [style.background]="presetBg(p.id)"
                  aria-hidden="true"
                ></span>
                <span class="preset-name">{{ p.name }}</span>
              </button>
            }
          </div>
        </section>
      </div>
    </ca-modal-sheet>
  `,
  styles: [
    `
      .style-scroll {
        display: flex;
        flex-direction: column;
        gap: 18px;
        max-height: 68dvh;
        overflow-y: auto;
        padding: 4px 8px 6px 2px;
        scrollbar-width: thin;
        scrollbar-color: var(--surface-border) transparent;
      }

      .style-scroll::-webkit-scrollbar {
        width: 5px;
      }

      .style-scroll::-webkit-scrollbar-thumb {
        border-radius: var(--radius-pill);
        background-color: var(--surface-border);
      }

      .mini-preview {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 6px;
        min-height: 92px;
        padding: 14px 16px;
        border-radius: var(--radius-md);
        border: 1px solid var(--surface-border);
        transition:
          background var(--dur-normal) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
        overflow: hidden;
      }

      .mini-quote {
        margin: 0;
        line-height: 1.4;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .mini-ref {
        font-size: 11px;
        font-weight: 700;
        opacity: 0.8;
        letter-spacing: 0.02em;
      }

      .scope-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        padding: 8px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
      }

      .scope-label {
        font-size: 13px;
        font-weight: 600;
      }

      .seg-mini {
        display: flex;
        gap: 4px;
      }

      .seg-mini button {
        height: 28px;
        padding: 0 10px;
        border-radius: var(--radius-pill);
        font-size: 12px;
        font-weight: 600;
        color: var(--on-surface-muted);
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .seg-mini button:active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .seg-mini button.active {
        background-color: var(--accent);
        color: var(--on-accent);
      }

      .seg-mini button:focus-visible,
      .link-btn:focus-visible,
      .typo-controls input[type='range']:focus-visible,
      .fmt-btn:focus-visible,
      .font-card:focus-visible,
      .color-dot:focus-visible,
      .preset-tile:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .sec {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .sec-title {
        margin: 0;
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--on-surface-muted);
      }

      .scale-val {
        font-size: 12px;
        font-weight: 700;
        color: var(--accent-text);
      }

      .link-btn {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-text);
        border-radius: var(--radius-xs);
        padding: 2px 6px;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .link-btn:active {
        background-color: var(--accent-soft);
      }

      .typo-controls {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .typo-controls input[type='range'] {
        width: 100%;
        accent-color: var(--accent);
      }

      .fmt-btns {
        display: flex;
        gap: 8px;
      }

      .fmt-btn {
        flex: 1;
        height: 36px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        color: var(--on-surface);
        display: grid;
        place-items: center;
        font-size: 14px;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard),
          color var(--dur-fast) var(--ease-standard);
      }

      .fmt-btn:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .fmt-btn.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
        color: var(--accent-text);
      }

      .fmt-btn .material-symbols-rounded {
        font-size: 18px;
      }

      .font-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .font-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        text-align: left;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .font-card:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .font-card.active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .font-glyph {
        font-size: 18px;
        line-height: 1.25;
      }

      .font-name {
        font-size: 12px;
        font-weight: 600;
      }

      .font-sub {
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .color-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .color-dot {
        width: 30px;
        height: 30px;
        border-radius: var(--radius-pill);
        border: 2px solid var(--surface-border);
        transition: transform var(--dur-fast) var(--ease-standard);
      }

      .color-dot:active {
        transform: scale(0.92);
      }

      .color-dot.active {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }

      .preset-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .preset-tile {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px;
        min-width: 0;
        border-radius: var(--radius-md);
        background-color: var(--surface-variant);
        border: 1px solid var(--surface-border);
        text-align: left;
        transition:
          background-color var(--dur-fast) var(--ease-standard),
          border-color var(--dur-fast) var(--ease-standard);
      }

      .preset-tile:active {
        background-color: var(--accent-soft);
        border-color: var(--accent);
      }

      .preset-tile.active {
        border-color: var(--accent);
        background-color: var(--accent-soft);
      }

      .preset-swatch {
        width: 32px;
        height: 32px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--surface-border);
        flex-shrink: 0;
      }

      .preset-name {
        font-size: 12px;
        font-weight: 600;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (hover: hover) {
        .seg-mini button:hover:not(.active) {
          background-color: var(--surface-hover);
          color: var(--on-surface);
        }

        .link-btn:hover {
          background-color: var(--accent-soft);
        }

        .fmt-btn:hover:not(.active),
        .font-card:hover:not(.active),
        .preset-tile:hover:not(.active) {
          border-color: var(--accent);
        }

        .color-dot:hover {
          transform: scale(1.08);
        }
      }

      @media (pointer: coarse) {
        .seg-mini button,
        .link-btn,
        .fmt-btn {
          min-height: 44px;
        }

        .fmt-btn {
          min-width: 44px;
        }

        .color-dot {
          width: 44px;
          height: 44px;
        }
      }
    `,
  ],
})
export class WordsStyleDrawerComponent {
  private readonly prefs = inject(WordsPreferencesService);
  private readonly theme = inject(ThemeService);

  readonly card = input<WordFeedItem | null>(null);
  readonly cardUpdated = output<{
    customBackgroundPreset?: string;
    customFontFamily?: string;
    appearanceOverrides?: WordsCardStyleOverrides;
  }>();
  readonly closed = output<void>();

  readonly applyToAll = signal<boolean>(true);
  readonly scopeSegments: readonly CaSegment<boolean>[] = [
    { value: true, label: 'All Cards' },
    { value: false, label: 'This Card' },
  ];
  readonly appearance = this.prefs.appearance;
  readonly colors = COLOR_PALETTE;
  readonly presets = BACKGROUND_PRESETS;
  readonly alignments: readonly {
    id: TextAlignOption;
    label: string;
    icon: string;
  }[] = [
    { id: 'left', label: 'Align Left', icon: 'format_align_left' },
    { id: 'center', label: 'Align Center', icon: 'format_align_center' },
    { id: 'right', label: 'Align Right', icon: 'format_align_right' },
  ];

  readonly effectiveAppearance = computed(() =>
    this.applyToAll()
      ? this.appearance()
      : resolveCardAppearance(this.card(), this.appearance()),
  );

  readonly fonts = computed(() =>
    getFontsForLanguage(
      getLanguageForVersion(this.appearance().activeVersionId),
    ),
  );

  readonly activeFontId = computed(
    () => this.effectiveAppearance().activeFontFamily,
  );

  readonly activePresetId = computed(
    () => this.effectiveAppearance().backgroundPreset,
  );

  readonly previewText = computed(() => {
    const c = this.card();
    return c?.verseText || c?.theme || 'The Lord is my shepherd; I shall not want.';
  });

  readonly previewBackground = computed(() =>
    this.presetBg(this.effectiveAppearance().backgroundPreset),
  );

  readonly previewFontCss = computed(() => {
    const lang = getLanguageForVersion(this.appearance().activeVersionId);
    return findFontOption(this.effectiveAppearance().activeFontFamily, lang).cssFamily;
  });

  readonly previewFontPx = computed(() =>
    computeDynamicQuotePx(
      this.previewText(),
      this.effectiveAppearance().fontSizeScale,
      { basePx: 14, minPx: 11 },
    ),
  );

  presetBg(id: string): string {
    const p = BACKGROUND_PRESETS.find((x) => x.id === id) ?? BACKGROUND_PRESETS[0];
    return resolvePresetCssBackground(p, this.theme.isDark());
  }

  readonly scalePercent = computed(() =>
    Math.round(this.effectiveAppearance().fontSizeScale * 100),
  );

  onScalePercent(pct: number): void {
    const val = pct / 100;
    const clamped = Number(Math.min(1.5, Math.max(0.8, val)).toFixed(1));
    if (this.applyToAll()) {
      this.emitOverride({ fontSizeScale: undefined });
      this.prefs.setFontScale(clamped);
    } else {
      this.emitOverride({ fontSizeScale: clamped });
    }
  }

  onScaleInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    const clamped = Number(Math.min(1.5, Math.max(0.8, val)).toFixed(1));
    if (this.applyToAll()) {
      this.emitOverride({ fontSizeScale: undefined });
      this.prefs.setFontScale(clamped);
    } else {
      this.emitOverride({ fontSizeScale: clamped });
    }
  }

  toggleBold(): void {
    const next = !this.effectiveAppearance().isBold;
    if (this.applyToAll()) {
      this.emitOverride({ isBold: undefined });
      this.prefs.updateLangPref({ isBold: next });
    } else {
      this.emitOverride({ isBold: next });
    }
  }

  toggleItalic(): void {
    const next = !this.effectiveAppearance().isItalic;
    if (this.applyToAll()) {
      this.emitOverride({ isItalic: undefined });
      this.prefs.updateLangPref({ isItalic: next });
    } else {
      this.emitOverride({ isItalic: next });
    }
  }

  setAlign(align: TextAlignOption): void {
    if (this.applyToAll()) {
      this.emitOverride({ textAlign: undefined });
      this.prefs.updateLangPref({ textAlign: align });
    } else {
      this.emitOverride({ textAlign: align });
    }
  }

  selectFont(fontId: string): void {
    const lang = getLanguageForVersion(this.appearance().activeVersionId);
    this.prefs.ensureFontLoaded(fontId, lang);
    if (this.applyToAll()) {
      this.cardUpdated.emit({
        customFontFamily: undefined,
        appearanceOverrides: { activeFontFamily: undefined },
      });
      this.prefs.updateLangPref({ activeFontFamily: fontId });
    } else {
      this.cardUpdated.emit({
        customFontFamily: fontId,
        appearanceOverrides: { activeFontFamily: fontId },
      });
    }
  }

  selectColor(hex: string): void {
    if (this.applyToAll()) {
      this.emitOverride({ textColorHex: undefined });
      this.prefs.updateLangPref({ textColorHex: hex });
    } else {
      this.emitOverride({ textColorHex: hex });
    }
  }

  resetTextColor(): void {
    if (this.applyToAll()) {
      this.emitOverride({ textColorHex: undefined });
      this.prefs.updateLangPref({ textColorHex: null });
    } else {
      const preset =
        BACKGROUND_PRESETS.find(
          (x) => x.id === this.effectiveAppearance().backgroundPreset,
        ) ?? BACKGROUND_PRESETS[0];
      const autoColor = resolvePresetDefaultText(preset, this.theme.isDark());
      this.emitOverride({ textColorHex: autoColor });
    }
  }

  selectPreset(presetId: string): void {
    if (this.applyToAll()) {
      this.cardUpdated.emit({
        customBackgroundPreset: undefined,
        appearanceOverrides: { backgroundPreset: undefined },
      });
      this.prefs.updateLangPref({ backgroundPreset: presetId });
    } else {
      this.cardUpdated.emit({
        customBackgroundPreset: presetId,
        appearanceOverrides: { backgroundPreset: presetId },
      });
    }
  }

  private emitOverride(patch: WordsCardStyleOverrides): void {
    this.cardUpdated.emit({ appearanceOverrides: patch });
  }
}
