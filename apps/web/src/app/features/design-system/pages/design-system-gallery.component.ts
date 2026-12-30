import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  APP_COLOR_THEMES,
  APP_FONT_FAMILIES,
  AppFontFamily,
  ThemeService,
} from '../../../core/theme/theme.service';
import {
  CaAccordionComponent,
  CaAvatarComponent,
  CaBadgeComponent,
  CaBannerComponent,
  CaButtonComponent,
  CaButtonSize,
  CaButtonVariant,
  CaCardComponent,
  CaCheckboxComponent,
  CaChipComponent,
  CaDataTableComponent,
  CaDialogComponent,
  CaDividerComponent,
  CaDownloadButtonComponent,
  CaDownloadState,
  CaEmptyStateComponent,
  CaErrorStateComponent,
  CaFabComponent,
  CaGoogleSignInButtonComponent,
  CaIconButtonComponent,
  CaImageComponent,
  CaInfiniteScrollFooterComponent,
  CaListTileComponent,
  CaMenuItem,
  CaModalSheetComponent,
  CaPopoverComponent,
  CaProgressComponent,
  CaRadioComponent,
  CaResponsiveGridComponent,
  CaSearchBarComponent,
  CaSearchSuggestion,
  CaSectionHeaderComponent,
  CaSegment,
  CaSegmentedControlComponent,
  CaSelectComponent,
  CaSelectOption,
  CaSkeletonComponent,
  CaSliderComponent,
  CaSwitchComponent,
  CaTabItem,
  CaTableColumn,
  CaTabsComponent,
  CaTextFieldComponent,
  CaToastHostComponent,
  CaToastService,
  CaTopBarComponent,
} from '../../../shared/ui';

type GalleryCategory =
  | 'foundations'
  | 'primitives'
  | 'inputs'
  | 'navigation'
  | 'feedback'
  | 'data';

interface NavGroup {
  id: GalleryCategory;
  label: string;
  icon: string;
  count: number;
  items: { id: string; label: string }[];
}

@Component({
  selector: 'app-design-system-gallery',
  standalone: true,
  imports: [
    CaAccordionComponent,
    CaAvatarComponent,
    CaBadgeComponent,
    CaBannerComponent,
    CaButtonComponent,
    CaCardComponent,
    CaCheckboxComponent,
    CaChipComponent,
    CaDataTableComponent,
    CaDialogComponent,
    CaDividerComponent,
    CaDownloadButtonComponent,
    CaEmptyStateComponent,
    CaErrorStateComponent,
    CaFabComponent,
    CaGoogleSignInButtonComponent,
    CaIconButtonComponent,
    CaImageComponent,
    CaInfiniteScrollFooterComponent,
    CaListTileComponent,
    CaModalSheetComponent,
    CaPopoverComponent,
    CaProgressComponent,
    CaRadioComponent,
    CaResponsiveGridComponent,
    CaSearchBarComponent,
    CaSectionHeaderComponent,
    CaSegmentedControlComponent,
    CaSelectComponent,
    CaSkeletonComponent,
    CaSliderComponent,
    CaSwitchComponent,
    CaTabsComponent,
    CaTextFieldComponent,
    CaToastHostComponent,
    CaTopBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="studio-shell">
      <!-- Sticky Left Component Index Sidebar (Desktop >= 840px) -->
      <aside class="studio-nav" aria-label="Design System Navigation">
        <div class="nav-brand">
          <div class="nav-title font-display">Design System</div>
          <div class="nav-sub">
            <ca-badge label="ca-*" variant="accent" size="sm" />
            <ca-badge label="v1.3" variant="neutral" size="sm" />
          </div>
        </div>

        <nav class="nav-groups">
          @for (group of navGroups; track group.id) {
            <div class="nav-group">
              <button
                type="button"
                class="nav-group-btn"
                [class.is-active]="activeCategory() === group.id"
                (click)="selectCategory(group.id)"
              >
                <span class="material-symbols-rounded group-icon" aria-hidden="true">{{ group.icon }}</span>
                <span class="group-label">{{ group.label }}</span>
                <span class="group-count tabular-nums">{{ group.count }}</span>
              </button>

              @if (activeCategory() === group.id) {
                <div class="nav-subitems">
                  @for (item of group.items; track item.id) {
                    <button
                      type="button"
                      class="nav-sub-btn"
                      (click)="scrollToItem(item.id)"
                    >
                      {{ item.label }}
                    </button>
                  }
                </div>
              }
            </div>
          }
        </nav>
      </aside>

      <!-- Main Studio Stage -->
      <main class="studio-main">
        <!-- Compact Header & Aligned Single-Row Theme Toolbar -->
        <header class="studio-header">
          <div class="header-top">
            <div>
              <h1 class="studio-h1 font-display">{{ activeGroup().label }}</h1>
              <p class="studio-lead">{{ categoryDescription() }}</p>
            </div>
            <div class="header-pills">
              <ca-badge label="36 Components" variant="neutral" size="md" />
              <ca-badge [label]="theme.colorTheme().name" variant="accent" size="md" />
            </div>
          </div>

          <div class="theme-toolbar">
            <div class="toolbar-item">
              <ca-segmented-control
                size="sm"
                [segments]="themeSegments"
                [value]="surfacePreset()"
                (valueChange)="setSurfacePreset($event)"
              />
            </div>

            <div class="toolbar-divider" aria-hidden="true"></div>

            <div class="toolbar-item accent-bar" role="group" aria-label="Accent color">
              @for (c of colorThemes; track c.id) {
                <button
                  type="button"
                  class="swatch-dot"
                  [class.is-active]="theme.colorTheme().id === c.id"
                  [style.background-color]="c.color"
                  [attr.aria-label]="c.name"
                  [attr.title]="c.name"
                  (click)="theme.setColorTheme(c.id, false)"
                >
                  @if (theme.colorTheme().id === c.id) {
                    <span class="material-symbols-rounded swatch-check" aria-hidden="true">check</span>
                  }
                </button>
              }
            </div>

            <div class="toolbar-divider" aria-hidden="true"></div>

            <div class="toolbar-item font-select-wrap">
              <ca-select
                [options]="fontOptions"
                [value]="theme.appFont()"
                (valueChange)="onFontChange($event)"
              />
            </div>
          </div>

          <!-- Compact / Tablet Category Switcher (< 840px) -->
          <div class="mobile-cat-tabs">
            <ca-tabs
              variant="pill"
              [tabs]="mobileCategoryTabs"
              [activeId]="activeCategory()"
              (tabChange)="selectCategory($any($event))"
            />
          </div>
        </header>

        <!-- ==================== FOUNDATIONS ==================== -->
        @if (activeCategory() === 'foundations') {
          <div class="specimen-stack">
            <!-- Colors -->
            <article id="spec-colors" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Color Palette & Semantic Tokens</h2>
                    <code class="spec-tag">styles/tokens.css</code>
                  </div>
                  <p class="spec-desc">Surfaces, borders, dynamic accent contrast, and WCAG AA status roles across Light, Dark, and AMOLED.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="token-group-label">Surfaces & Neutral Scale</div>
                <div class="swatch-grid">
                  @for (tok of surfaceTokens; track tok.varName) {
                    <button type="button" class="swatch-tile" (click)="copyCode('var(' + tok.varName + ')')">
                      <span class="swatch-chip" [style.background]="tok.css"></span>
                      <span class="swatch-info">
                        <span class="swatch-name">{{ tok.label }}</span>
                        <code class="swatch-var">{{ tok.varName }}</code>
                      </span>
                    </button>
                  }
                </div>

                <div class="token-group-label" style="margin-top: 20px">Brand Accent & Semantic Status</div>
                <div class="swatch-grid">
                  @for (tok of statusTokens; track tok.varName) {
                    <button type="button" class="swatch-tile" (click)="copyCode('var(' + tok.varName + ')')">
                      <span class="swatch-chip" [style.background]="tok.css"></span>
                      <span class="swatch-info">
                        <span class="swatch-name">{{ tok.label }}</span>
                        <code class="swatch-var">{{ tok.varName }}</code>
                      </span>
                    </button>
                  }
                </div>
              </div>
            </article>

            <!-- Typography -->
            <article id="spec-type" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Typography Scale</h2>
                    <code class="spec-tag">--text-*</code>
                  </div>
                  <p class="spec-desc">12-role Material 3 scale enforcing 13px minimum body text and multiscript line-height safety.</p>
                </div>
              </div>
              <div class="spec-stage stage-surface">
                <div class="type-list">
                  @for (t of typeScale; track t.role) {
                    <div class="type-item">
                      <div class="type-meta">
                        <code class="type-role">{{ t.role }}</code>
                        <span class="type-specs tabular-nums">{{ t.meta }}</span>
                      </div>
                      <div
                        class="type-sample"
                        [class.font-display]="t.display"
                        [style.font-size.px]="t.size"
                        [style.font-weight]="t.weight"
                        [style.color]="t.muted ? 'var(--on-surface-muted)' : null"
                      >
                        {{ t.sample }}
                      </div>
                    </div>
                  }
                </div>
              </div>
            </article>

            <!-- Spacing & Radii -->
            <div class="two-col">
              <article id="spec-spacing" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Spacing Scale</h2>
                      <code class="spec-tag">--space-*</code>
                    </div>
                    <p class="spec-desc">Base-4 spatial rhythm from 4px to 48px.</p>
                  </div>
                </div>
                <div class="spec-stage stage-surface">
                  <div class="space-list">
                    @for (sp of spacingTokens; track sp.token) {
                      <div class="space-row">
                        <code class="space-code">{{ sp.token }}</code>
                        <span class="space-px tabular-nums">{{ sp.px }}px</span>
                        <span class="space-bar" [style.width.px]="sp.px * 3"></span>
                      </div>
                    }
                  </div>
                </div>
              </article>

              <article id="spec-radii" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Border Radii</h2>
                      <code class="spec-tag">--radius-*</code>
                    </div>
                    <p class="spec-desc">Sharp 0px players up to 24px sheets and 9999px capsules.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="radii-grid">
                    @for (r of radiusTokens; track r.token) {
                      <div class="radius-box" [style.border-radius]="r.css">
                        <span class="radius-name">{{ r.label }}</span>
                        <code class="radius-val">{{ r.val }}</code>
                      </div>
                    }
                  </div>
                </div>
              </article>
            </div>

            <!-- Elevation -->
            <article id="spec-elevation" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Elevation & Shadows</h2>
                    <code class="spec-tag">--shadow-0..4</code>
                  </div>
                  <p class="spec-desc">Flat bordered cards by default (Level 0); shadows reserved for floating surfaces.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="elevation-grid">
                  @for (el of elevationTokens; track el.level) {
                    <div class="elev-card" [style.box-shadow]="el.css">
                      <span class="elev-title">{{ el.level }}</span>
                      <span class="elev-use">{{ el.use }}</span>
                    </div>
                  }
                </div>
              </div>
            </article>
          </div>
        }

        <!-- ==================== PRIMITIVES ==================== -->
        @if (activeCategory() === 'primitives') {
          <div class="specimen-stack">
            <!-- Button Interactive Playground -->
            <article id="spec-button" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Button</h2>
                    <code class="spec-tag">&lt;ca-button&gt;</code>
                  </div>
                  <p class="spec-desc">Primary interactive trigger with 5 semantic variants, 3 sizes, loading guard, and WCAG-checked contrast.</p>
                </div>
                <ca-icon-button icon="content_copy" label="Copy button snippet" size="sm" (clicked)="copyCode('<ca-button variant=&quot;filled&quot; label=&quot;Subscribe&quot; />')" />
              </div>

              <div class="spec-stage">
                <div class="stage-stack">
                  <div class="stage-row">
                    <ca-button
                      [variant]="playBtnVariant()"
                      [size]="playBtnSize()"
                      [pill]="playBtnPill()"
                      [loading]="playBtnLoading()"
                      [disabled]="playBtnDisabled()"
                      leadingIcon="play_arrow"
                      label="Interactive Preview"
                      (clicked)="toast.show('Clicked ' + playBtnVariant() + ' button', { variant: 'success' })"
                    />
                  </div>
                  <ca-divider label="All Variants" />
                  <div class="stage-row">
                    <ca-button variant="filled" label="Filled" leadingIcon="play_arrow" />
                    <ca-button variant="tonal" label="Tonal" leadingIcon="bookmark" />
                    <ca-button variant="outlined" label="Outlined" />
                    <ca-button variant="ghost" label="Ghost" trailingIcon="chevron_right" />
                    <ca-button variant="danger" label="Delete" leadingIcon="delete" />
                  </div>
                </div>
              </div>

              <div class="spec-controls">
                <ca-segmented-control
                  size="sm"
                  [segments]="btnVariantSegments"
                  [value]="playBtnVariant()"
                  (valueChange)="playBtnVariant.set($event)"
                />
                <ca-segmented-control
                  size="sm"
                  [segments]="btnSizeSegments"
                  [value]="playBtnSize()"
                  (valueChange)="playBtnSize.set($event)"
                />
                <ca-checkbox label="Pill" [checked]="playBtnPill()" (changed)="playBtnPill.set($event)" />
                <ca-checkbox label="Loading" [checked]="playBtnLoading()" (changed)="playBtnLoading.set($event)" />
                <ca-checkbox label="Disabled" [checked]="playBtnDisabled()" (changed)="playBtnDisabled.set($event)" />
              </div>
            </article>

            <!-- Icon Button & FAB -->
            <div class="two-col">
              <article id="spec-icon-button" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Icon Button</h2>
                      <code class="spec-tag">&lt;ca-icon-button&gt;</code>
                    </div>
                    <p class="spec-desc">4 variants with optional numeric or dot badges.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="stage-row">
                    <ca-icon-button icon="notifications" label="Notifications" [badgeCount]="4" />
                    <ca-icon-button icon="favorite" label="Favourite" [selected]="favourite()" (clicked)="favourite.set(!favourite())" />
                    <ca-icon-button icon="share" label="Share" variant="tonal" />
                    <ca-icon-button icon="add" label="Create" variant="filled" />
                    <ca-icon-button icon="subtitles" label="Captions" variant="immersive" [badgeDot]="true" />
                  </div>
                </div>
              </article>

              <article id="spec-fab" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Floating Action Button</h2>
                      <code class="spec-tag">&lt;ca-fab&gt;</code>
                    </div>
                    <p class="spec-desc">Small, regular, and extended FABs with nav docking.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="stage-row">
                    <ca-fab icon="feedback" tooltip="Send Feedback" variant="small" tone="surface" />
                    <ca-fab icon="add" tooltip="New Note" variant="regular" />
                    <ca-fab icon="edit" label="Write Note" tooltip="Write Note" variant="extended" />
                  </div>
                </div>
              </article>
            </div>

            <!-- Chips & Badges -->
            <div class="two-col">
              <article id="spec-chip" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Chip</h2>
                      <code class="spec-tag">&lt;ca-chip&gt;</code>
                    </div>
                    <p class="spec-desc">Filter, choice, and removable tag pills.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="stage-row">
                    @for (cat of chipCategories; track cat) {
                      <ca-chip
                        [label]="cat"
                        variant="filter"
                        [selected]="selectedChip() === cat"
                        (clicked)="selectedChip.set(cat)"
                      />
                    }
                    <ca-chip label="Tamil" variant="input" [removable]="true" (removed)="toast.show('Removed Tamil filter')" />
                  </div>
                </div>
              </article>

              <article id="spec-badge" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Badge</h2>
                      <code class="spec-tag">&lt;ca-badge&gt;</code>
                    </div>
                    <p class="spec-desc">Status pills, LIVE pulse, and tabular duration tags.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="stage-row">
                    <ca-badge label="Neutral" variant="neutral" size="md" />
                    <ca-badge label="Accent" variant="accent" size="md" />
                    <ca-badge label="Offline Ready" variant="success" size="md" icon="check_circle" />
                    <ca-badge label="Syncing" variant="warning" size="md" [leadingDot]="true" />
                    <ca-badge label="Error" variant="error" size="md" />
                    <ca-badge label="LIVE" variant="live" size="md" />
                    <ca-badge label="42:18" variant="duration" size="md" />
                  </div>
                </div>
              </article>
            </div>

            <!-- Avatars & Images -->
            <article id="spec-avatar" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Avatar & Media Image</h2>
                    <code class="spec-tag">&lt;ca-avatar&gt; &lt;ca-image&gt;</code>
                  </div>
                  <p class="spec-desc">Grapheme-safe initials, live rings, aspect-locked media frames, and deterministic book fallbacks.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="stage-stack">
                  <div class="stage-row">
                    <ca-avatar name="Zac Poonen" size="xs" />
                    <ca-avatar name="John Piper" size="sm" />
                    <ca-avatar name="Bible Project" size="card" ring="accent" />
                    <ca-avatar name="Grace Fellowship" size="md" ring="live" />
                    <ca-avatar name="Tamil Sermons" size="lg" />
                    <ca-avatar name="Christian App" size="xl" />
                  </div>
                  <div class="media-preview-row">
                    <ca-image aspectRatio="16/9" fallbackIcon="smart_display" alt="Video placeholder" />
                    <ca-image aspectRatio="2/3" fallbackSeed="book-grace-1" fallbackIcon="menu_book" alt="Book cover fallback" />
                    <ca-image aspectRatio="1/1" fallbackSeed="audio-series-3" fallbackIcon="headphones" alt="Audio art fallback" />
                  </div>
                </div>
              </div>
            </article>

            <!-- Cards & List Tiles -->
            <div class="two-col">
              <article id="spec-card" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Card Surfaces</h2>
                      <code class="spec-tag">&lt;ca-card&gt;</code>
                    </div>
                    <p class="spec-desc">Outlined, tonal, and selectable elevated cards.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <div class="stage-stack">
                    <ca-card variant="outlined" padding="md">
                      <strong>Outlined Card</strong>
                      <p class="muted-p">Default flat-bordered surface with 1px hairline border.</p>
                    </ca-card>
                    <ca-card variant="tonal" padding="md">
                      <strong>Tonal Card</strong>
                      <p class="muted-p">Recessed surface-variant fill for subtle grouping.</p>
                    </ca-card>
                    <ca-card variant="elevated" padding="md" [interactive]="true" [selected]="selectedCard()" (clicked)="selectedCard.set(!selectedCard())">
                      <strong>Interactive Elevated Card</strong>
                      <p class="muted-p">Click to toggle accent selection ring.</p>
                    </ca-card>
                  </div>
                </div>
              </article>

              <article id="spec-list-tile" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">List Tile</h2>
                      <code class="spec-tag">&lt;ca-list-tile&gt;</code>
                    </div>
                    <p class="spec-desc">Settings, downloads, and menu rows with leading/trailing slots.</p>
                  </div>
                </div>
                <div class="spec-stage">
                  <ca-card variant="outlined" padding="none">
                    <ca-list-tile
                      title="AMOLED True Black"
                      subtitle="Pure #000000 canvas in dark mode"
                      leadingIcon="dark_mode"
                      [interactive]="false"
                      [showDivider]="true"
                    >
                      <ca-switch tileTrailing [checked]="theme.isAmoled()" (changed)="theme.setAmoled($event)" />
                    </ca-list-tile>
                    <ca-list-tile
                      title="Offline Downloads"
                      subtitle="3 books · 12 audio tracks (48 MB)"
                      leadingIcon="download_done"
                      [showChevron]="true"
                      [showDivider]="true"
                      (clicked)="toast.show('Opened Downloads')"
                    />
                    <ca-list-tile
                      title="Sign Out"
                      leadingIcon="logout"
                      [destructive]="true"
                      (clicked)="dangerDialogOpen.set(true)"
                    />
                  </ca-card>
                </div>
              </article>
            </div>
          </div>
        }

        <!-- ==================== INPUTS ==================== -->
        @if (activeCategory() === 'inputs') {
          <div class="specimen-stack">
            <article id="spec-textfield" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Text Field & Textarea</h2>
                    <code class="spec-tag">&lt;ca-text-field&gt;</code>
                  </div>
                  <p class="spec-desc">Required indicators, password reveal, clear button, error icons, and character counter.</p>
                </div>
              </div>
              <div class="spec-stage stage-surface">
                <div class="two-col">
                  <div class="stage-stack">
                    <ca-text-field
                      label="Channel URL"
                      [required]="true"
                      placeholder="https://youtube.com/@channel"
                      leadingIcon="link"
                      [clearable]="true"
                      [value]="sampleInput()"
                      helperText="Paste a YouTube channel handle or URL"
                      (valueChange)="sampleInput.set($event)"
                    />
                    <ca-text-field
                      label="Password"
                      type="password"
                      [value]="passwordVal()"
                      (valueChange)="passwordVal.set($event)"
                    />
                  </div>
                  <div class="stage-stack">
                    <ca-text-field
                      label="Validation Error"
                      [value]="'bad-url'"
                      errorText="Please enter a valid channel URL."
                    />
                    <ca-text-field
                      label="Study Note"
                      [multiline]="true"
                      [maxLength]="200"
                      placeholder="Write your reflection on Romans 8..."
                      [value]="noteVal()"
                      (valueChange)="noteVal.set($event)"
                    />
                  </div>
                </div>
              </div>
            </article>

            <div class="two-col">
              <article id="spec-search" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Search Bar & Select</h2>
                      <code class="spec-tag">&lt;ca-search-bar&gt; &lt;ca-select&gt;</code>
                    </div>
                    <p class="spec-desc">Keyboard-navigable autocomplete and dropdown menus.</p>
                  </div>
                </div>
                <div class="spec-stage stage-surface">
                  <div class="stage-stack">
                    <ca-search-bar
                      placeholder="Search sermons, books, or verses..."
                      [value]="searchVal()"
                      [suggestions]="filteredSuggestions()"
                      (valueChange)="searchVal.set($event)"
                      (suggestionSelected)="onSuggestion($event)"
                    />
                    <ca-select
                      label="Default Bible Version"
                      [options]="bibleOptions"
                      [value]="bibleVersion()"
                      (valueChange)="bibleVersion.set($event)"
                    />
                  </div>
                </div>
              </article>

              <article id="spec-toggles" class="specimen-card">
                <div class="spec-head">
                  <div>
                    <div class="spec-title-row">
                      <h2 class="spec-title">Selection Controls & Sliders</h2>
                      <code class="spec-tag">switch · checkbox · radio · slider</code>
                    </div>
                    <p class="spec-desc">Accessible toggles, segmented controls, and reader font stepper.</p>
                  </div>
                </div>
                <div class="spec-stage stage-surface">
                  <div class="stage-stack">
                    <ca-slider
                      label="Reader Font Size"
                      [min]="14"
                      [max]="28"
                      [step]="1"
                      unit="px"
                      [showStepper]="true"
                      [value]="readerFontSize()"
                      (valueChange)="readerFontSize.set($event)"
                    />
                    <div class="stage-row">
                      <ca-switch label="Autoplay" [checked]="autoplay()" (changed)="autoplay.set($event)" />
                      <ca-checkbox label="Wi-Fi only" [checked]="wifiOnly()" (changed)="wifiOnly.set($event)" />
                      <ca-checkbox label="Indeterminate" [indeterminate]="true" />
                    </div>
                    <div class="stage-row">
                      <ca-radio name="quality" label="Auto" [checked]="quality() === 'auto'" (selected)="quality.set('auto')" />
                      <ca-radio name="quality" label="1080p" [checked]="quality() === '1080p'" (selected)="quality.set('1080p')" />
                      <ca-radio name="quality" label="Audio" [checked]="quality() === 'audio'" (selected)="quality.set('audio')" />
                    </div>
                    <div class="stage-row">
                      <ca-segmented-control [segments]="columnSegments" [value]="readerCols()" (valueChange)="readerCols.set($event)" />
                      <ca-google-sign-in-button (clicked)="toast.show('Google Sign-In triggered')" />
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        }

        <!-- ==================== NAVIGATION ==================== -->
        @if (activeCategory() === 'navigation') {
          <div class="specimen-stack">
            <article id="spec-topbar" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Top Bar & Section Header</h2>
                    <code class="spec-tag">&lt;ca-top-bar&gt; &lt;ca-section-header&gt;</code>
                  </div>
                  <p class="spec-desc">Flush-left headers with automatic 320px overflow safety.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="stage-stack">
                  <ca-card variant="outlined" padding="none" style="overflow: hidden">
                    <ca-top-bar title="Library" subtitle="Books, Articles & Songs">
                      <div barActions style="display:flex;gap:4px">
                        <ca-icon-button icon="search" label="Search Library" size="sm" />
                        <ca-icon-button icon="more_vert" label="More options" size="sm" />
                      </div>
                    </ca-top-bar>
                  </ca-card>
                  <ca-section-header
                    title="Continue Watching"
                    subtitle="Pick up right where you left off"
                    actionLabel="See all"
                    (actionClick)="toast.show('See all clicked')"
                  />
                </div>
              </div>
            </article>

            <article id="spec-tabs" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Tabs & Accordion</h2>
                    <code class="spec-tag">&lt;ca-tabs&gt; &lt;ca-accordion&gt;</code>
                  </div>
                  <p class="spec-desc">Underline/pill tab bars with badge counts and smooth disclosure panels.</p>
                </div>
              </div>
              <div class="spec-stage stage-surface">
                <div class="stage-stack">
                  <ca-tabs
                    variant="underline"
                    [tabs]="demoTabs"
                    [activeId]="activeDemoTab()"
                    (tabChange)="activeDemoTab.set($event)"
                  />
                  <ca-accordion
                    title="Video Description & Scripture References"
                    subtitle="Romans 8:1–17 · Recorded May 2026"
                    [expanded]="accOpen()"
                    (expandedChange)="accOpen.set($event)"
                  >
                    There is therefore now no condemnation for those who are in Christ Jesus.
                    Use this disclosure for descriptions, book chapters, and study concepts.
                  </ca-accordion>
                </div>
              </div>
            </article>
          </div>
        }

        <!-- ==================== OVERLAYS & FEEDBACK ==================== -->
        @if (activeCategory() === 'feedback') {
          <div class="specimen-stack">
            <article id="spec-overlays" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Modal Sheet, Dialog, Popover & Toast</h2>
                    <code class="spec-tag">overlay · feedback</code>
                  </div>
                  <p class="spec-desc">Interactive triggers demonstrating adaptive sheets, focus-trapped dialogs, anchored menus, and live toasts.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="stage-stack">
                  <div class="stage-row">
                    <ca-button label="Open Adaptive Sheet" leadingIcon="bottom_sheets" (clicked)="sheetOpen.set(true)" />
                    <ca-button variant="outlined" label="Confirm Dialog" (clicked)="dialogOpen.set(true)" />
                    <ca-button variant="danger" label="Danger Dialog" (clicked)="dangerDialogOpen.set(true)" />
                    <ca-popover [items]="menuItems" (itemSelected)="toast.show('Selected: ' + $event.label)">
                      <ca-button popoverTrigger variant="tonal" label="Action Menu" trailingIcon="expand_more" />
                    </ca-popover>
                  </div>
                  <ca-divider label="Live Toasts & 4-State Download Ring" />
                  <div class="stage-row">
                    <ca-button size="sm" variant="tonal" label="Toast: Success" (clicked)="toast.show('Saved to Watch Later', { variant: 'success', actionLabel: 'Undo' })" />
                    <ca-button size="sm" variant="tonal" label="Toast: Warning" (clicked)="toast.show('Offline mode — showing cached chapters', { variant: 'warning' })" />
                    <ca-button size="sm" variant="tonal" label="Toast: Error" (clicked)="toast.show('Could not save highlight', { variant: 'error', actionLabel: 'Retry' })" />
                    <ca-download-button
                      [state]="dlState()"
                      [progress]="dlProgress()"
                      sizeLabel="4.2 MB"
                      itemName="Romans Study Pack"
                      (download)="startDownload()"
                      (cancel)="cancelDownload()"
                      (remove)="dlState.set('idle')"
                      (retry)="startDownload()"
                    />
                  </div>
                </div>
              </div>
            </article>

            <article id="spec-banners" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Banners & Progress Indicators</h2>
                    <code class="spec-tag">&lt;ca-banner&gt; &lt;ca-progress&gt;</code>
                  </div>
                  <p class="spec-desc">Persistent semantic notices and linear/circular progress feedback.</p>
                </div>
              </div>
              <div class="spec-stage stage-surface">
                <div class="stage-stack">
                  <ca-banner variant="info" title="Offline Bible Available" message="Download ESV or Tamil OV for airplane-mode reading." actionLabel="Download" />
                  <ca-banner variant="success" message="All preferences synced with your account." [dismissible]="true" />
                  <ca-banner variant="warning" message="Low storage space — 120 MB remaining." />
                  <ca-banner variant="error" message="Stream interrupted. Check your network connection." actionLabel="Retry" />
                  <ca-progress [value]="0.68" />
                  <ca-progress />
                  <div class="stage-row">
                    <ca-progress variant="circular" size="sm" />
                    <ca-progress variant="circular" size="md" />
                    <ca-progress variant="circular" size="lg" />
                  </div>
                </div>
              </div>
            </article>

            <article id="spec-states" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Skeletons, Empty & Error States</h2>
                    <code class="spec-tag">&lt;ca-skeleton&gt; &lt;ca-empty-state&gt;</code>
                  </div>
                  <p class="spec-desc">Content-shaped shimmers and zero-data / retry states.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="stage-stack">
                  <ca-responsive-grid preset="feed">
                    <ca-skeleton preset="videoCard" />
                    <ca-skeleton preset="videoCard" />
                  </ca-responsive-grid>
                  <div class="two-col">
                    <ca-card variant="outlined" padding="none">
                      <ca-empty-state
                        icon="bookmark_border"
                        title="No bookmarks yet"
                        description="Tap bookmark on any sermon or Bible verse to save it here."
                        actionLabel="Browse Videos"
                      />
                    </ca-card>
                    <ca-card variant="outlined" padding="none">
                      <ca-error-state
                        title="Couldn't load feed"
                        message="We couldn't reach the server. Please try again."
                        (retry)="toast.show('Retrying...')"
                      />
                    </ca-card>
                  </div>
                </div>
              </div>
            </article>
          </div>
        }

        <!-- ==================== DATA & READER ==================== -->
        @if (activeCategory() === 'data') {
          <div class="specimen-stack">
            <article id="spec-table" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Responsive Data Table</h2>
                    <code class="spec-tag">&lt;ca-data-table&gt;</code>
                  </div>
                  <p class="spec-desc">Sticky-header table on medium/expanded viewports; automatically converts to stacked cards on compact (&lt;600px).</p>
                </div>
              </div>
              <div class="spec-stage">
                <ca-data-table
                  [columns]="tableColumns"
                  [rows]="tableRows"
                  (rowClick)="toast.show('Clicked ' + $event['name'])"
                />
                <ca-infinite-scroll-footer state="end" />
              </div>
            </article>

            <article id="spec-reader" class="specimen-card">
              <div class="spec-head">
                <div>
                  <div class="spec-title-row">
                    <h2 class="spec-title">Unified Reader Paper Surface</h2>
                    <code class="spec-tag">data-reader-theme</code>
                  </div>
                  <p class="spec-desc">Shared across Bible, Book, and Article readers with smooth 180ms paper theme transitions.</p>
                </div>
              </div>
              <div class="spec-stage">
                <div class="reader-preview" [attr.data-reader-theme]="readerTheme()" [style.font-size.px]="readerFontSize()">
                  <div class="reader-ref">Psalm 23:1–3</div>
                  <p>
                    The Lord is my shepherd; I shall not want. He makes me lie down in green pastures.
                    He leads me beside still waters. He restores my soul.
                  </p>
                </div>
              </div>
              <div class="spec-controls">
                <ca-segmented-control
                  size="sm"
                  [segments]="readerThemeSegments"
                  [value]="readerTheme()"
                  (valueChange)="readerTheme.set($event)"
                />
                <div style="min-width: 200px; flex: 1; max-width: 280px">
                  <ca-slider
                    [min]="14"
                    [max]="26"
                    [step]="1"
                    unit="px"
                    [showStepper]="true"
                    [showValue]="false"
                    [value]="readerFontSize()"
                    (valueChange)="readerFontSize.set($event)"
                  />
                </div>
              </div>
            </article>
          </div>
        }
      </main>

      <!-- Modals & Toast Host -->
      <ca-modal-sheet
        [open]="sheetOpen()"
        title="Adaptive Modal Sheet"
        subtitle="Frosted bottom sheet on compact (<600px), centered 640px modal on medium+"
        (closed)="sheetOpen.set(false)"
      >
        <p class="muted-p" style="margin-bottom: 14px">
          Resizes cleanly across breakpoints with internal scroll and keyboard-safe sticky footer.
        </p>
        <ca-text-field label="Quick Note" placeholder="Type something..." [value]="noteVal()" (valueChange)="noteVal.set($event)" />
        <div sheetFooter>
          <ca-button variant="ghost" label="Cancel" (clicked)="sheetOpen.set(false)" />
          <ca-button label="Save" (clicked)="sheetOpen.set(false); toast.show('Saved!', { variant: 'success' })" />
        </div>
      </ca-modal-sheet>

      <ca-dialog
        [open]="dialogOpen()"
        title="Sync Preferences?"
        message="Your theme mode, accent color, and bookmarks will be synced across devices."
        confirmLabel="Sync Now"
        (cancelled)="dialogOpen.set(false)"
        (confirmed)="dialogOpen.set(false); toast.show('Preferences synced', { variant: 'success' })"
      />

      <ca-dialog
        [open]="dangerDialogOpen()"
        tone="danger"
        title="Remove Offline Downloads?"
        message="This will delete 48 MB of cached books and audio tracks from this device."
        confirmLabel="Delete"
        (cancelled)="dangerDialogOpen.set(false)"
        (confirmed)="dangerDialogOpen.set(false); toast.show('Downloads removed', { variant: 'error' })"
      />

      <ca-toast-host />
    </div>
  `,
  styles: [
    `
      .studio-shell {
        display: flex;
        min-height: calc(100dvh - var(--shell-top-offset));
        max-width: 1380px;
        margin-inline: auto;
        padding-bottom: calc(var(--bottom-clearance) + var(--space-12));
      }

      /* Left Index Sidebar */
      .studio-nav {
        display: none;
      }

      @media (min-width: 840px) {
        .studio-nav {
          display: flex;
          flex-direction: column;
          width: 236px;
          flex-shrink: 0;
          position: sticky;
          top: var(--shell-top-offset);
          height: calc(100dvh - var(--shell-top-offset));
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: var(--space-5) var(--space-3);
          border-inline-end: var(--border-hairline) solid var(--surface-border);
        }
      }

      .nav-brand {
        padding: 0 var(--space-3) var(--space-4);
        border-bottom: var(--border-hairline) solid var(--surface-border);
        margin-bottom: var(--space-3);
      }

      .nav-title {
        font-size: var(--text-title-md);
        font-weight: 700;
      }

      .nav-sub {
        display: flex;
        gap: 6px;
        margin-top: 6px;
      }

      .nav-groups {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .nav-group-btn {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px var(--space-3);
        border-radius: var(--radius-md);
        color: var(--on-surface-muted);
        font-size: var(--text-body-md);
        font-weight: 600;
        text-align: start;
        transition: background-color var(--dur-fast) var(--ease-standard), color var(--dur-fast) var(--ease-standard);
      }

      .nav-group-btn:hover {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }

      .nav-group-btn.is-active {
        background-color: var(--accent-soft);
        color: var(--accent-text);
      }

      .group-icon {
        font-size: 19px;
      }

      .group-label {
        flex: 1;
      }

      .group-count {
        font-size: var(--text-label-sm);
        opacity: 0.75;
      }

      .nav-subitems {
        display: flex;
        flex-direction: column;
        padding: 4px 0 6px 34px;
        gap: 2px;
      }

      .nav-sub-btn {
        padding: 5px 8px;
        border-radius: var(--radius-sm);
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
        text-align: start;
      }
      .nav-sub-btn:hover {
        background-color: var(--surface-hover);
        color: var(--on-surface);
      }

      /* Main Stage */
      .studio-main {
        flex: 1;
        min-width: 0;
        padding: var(--space-5) var(--space-4);
      }

      @media (min-width: 600px) {
        .studio-main {
          padding: var(--space-6) var(--space-8);
        }
      }

      .studio-header {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
        margin-bottom: var(--space-6);
      }

      .header-top {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
      }

      .studio-h1 {
        margin: 0;
        font-size: var(--text-headline-lg);
        font-weight: 700;
        line-height: 1.25;
      }

      .studio-lead {
        margin: 4px 0 0;
        font-size: var(--text-body-md);
        color: var(--on-surface-muted);
      }

      .header-pills {
        display: inline-flex;
        gap: var(--space-2);
      }

      /* Single-Row Perfectly Aligned Theme Toolbar */
      .theme-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        padding: 10px var(--space-4);
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
      }

      .toolbar-item {
        display: inline-flex;
        align-items: center;
      }

      .toolbar-divider {
        width: 1px;
        height: 24px;
        background-color: var(--surface-border);
      }

      .accent-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        max-width: 100%;
      }

      .swatch-dot {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        box-shadow: inset 0 0 0 1px var(--surface-border);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--on-scrim);
        transition: transform var(--dur-fast) var(--ease-standard);
      }
      .swatch-dot:hover {
        transform: scale(1.12);
      }
      .swatch-dot.is-active {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--on-surface);
      }
      .swatch-check {
        font-size: 14px;
      }

      .font-select-wrap {
        min-width: 170px;
      }

      .mobile-cat-tabs {
        display: block;
      }
      @media (min-width: 840px) {
        .mobile-cat-tabs {
          display: none;
        }
      }

      /* Specimen Cards */
      .specimen-stack {
        display: flex;
        flex-direction: column;
        gap: var(--space-6);
      }

      .specimen-card {
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-lg);
        overflow: hidden;
      }

      .spec-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-4) var(--space-5);
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .spec-title-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }

      .spec-title {
        margin: 0;
        font-size: var(--text-title-md);
        font-weight: 600;
      }

      .spec-tag {
        font-family: var(--font-mono);
        font-size: 11px;
        padding: 2px 8px;
        border-radius: var(--radius-xs);
        background-color: var(--surface-variant);
        color: var(--accent-text);
      }

      .spec-desc {
        margin: 4px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .spec-stage {
        padding: var(--space-6) var(--space-5);
        background-color: var(--bg);
        background-image: radial-gradient(var(--surface-border) 1px, transparent 1px);
        background-size: 18px 18px;
      }

      .stage-surface {
        background-color: var(--surface);
        background-image: none;
      }

      .spec-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-5);
        background-color: var(--surface);
        border-top: var(--border-hairline) solid var(--surface-border);
      }

      .spec-controls > * {
        min-width: 0;
        max-width: 100%;
      }

      .stage-stack {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
      }

      .stage-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
      }

      .two-col {
        display: grid;
        grid-template-columns: 1fr;
        gap: var(--space-5);
      }
      @media (min-width: 600px) {
        .two-col {
          grid-template-columns: 1fr 1fr;
        }
      }

      /* Foundations Visualizations */
      .token-group-label {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--on-surface-muted);
        text-transform: uppercase;
        letter-spacing: 0.05em;
        margin-bottom: var(--space-3);
      }

      .swatch-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
        gap: var(--space-3);
      }

      .swatch-tile {
        display: flex;
        flex-direction: column;
        background-color: var(--surface);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        overflow: hidden;
        text-align: start;
        transition: border-color var(--dur-fast) var(--ease-standard), transform var(--dur-fast) var(--ease-standard);
      }
      .swatch-tile:hover {
        border-color: var(--accent);
        transform: translateY(-1px);
      }

      .swatch-chip {
        height: 48px;
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }

      .swatch-info {
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .swatch-name {
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .swatch-var {
        font-family: var(--font-mono);
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .type-list {
        display: flex;
        flex-direction: column;
      }

      .type-item {
        display: grid;
        grid-template-columns: 150px 1fr;
        align-items: baseline;
        gap: var(--space-4);
        padding-block: var(--space-3);
        border-bottom: var(--border-hairline) solid var(--surface-border);
      }
      .type-item:last-child {
        border-bottom: none;
      }

      @media (max-width: 599px) {
        .type-item {
          grid-template-columns: 1fr;
          gap: 4px;
        }
      }

      .type-meta {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .type-role {
        font-family: var(--font-mono);
        font-size: 12px;
        color: var(--accent-text);
      }

      .type-specs {
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .space-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .space-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
      }

      .space-code {
        width: 82px;
        font-family: var(--font-mono);
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .space-px {
        width: 36px;
        font-size: 12px;
        font-weight: 600;
      }

      .space-bar {
        height: 12px;
        border-radius: var(--radius-xs);
        background-color: var(--accent);
        opacity: 0.85;
      }

      .radii-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
        gap: var(--space-3);
      }

      .radius-box {
        height: 72px;
        background-color: var(--surface);
        border: 1.5px solid var(--accent);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
      }

      .radius-name {
        font-size: var(--text-label-md);
        font-weight: 600;
      }

      .radius-val {
        font-family: var(--font-mono);
        font-size: 11px;
        color: var(--on-surface-muted);
      }

      .elevation-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: var(--space-4);
      }

      .elev-card {
        background-color: var(--surface-elevated);
        border: var(--border-hairline) solid var(--surface-border);
        border-radius: var(--radius-md);
        padding: var(--space-4);
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .elev-title {
        font-family: var(--font-mono);
        font-size: 12px;
        font-weight: 600;
      }

      .elev-use {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .media-preview-row {
        display: grid;
        grid-template-columns: 2fr 1fr 1.2fr;
        gap: var(--space-3);
        max-width: 560px;
      }

      .muted-p {
        margin: 4px 0 0;
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .reader-preview {
        background-color: var(--reader-bg);
        color: var(--reader-fg);
        border: var(--border-hairline) solid var(--reader-border);
        border-radius: var(--radius-md);
        padding: var(--space-6);
        line-height: 1.7;
        max-width: 680px;
        transition: background-color 180ms ease, color 180ms ease;
      }

      .reader-ref {
        font-size: var(--text-label-md);
        font-weight: 600;
        color: var(--reader-muted);
        margin-bottom: var(--space-2);
      }

      .reader-preview p {
        margin: 0;
      }
    `,
  ],
})
export class DesignSystemGalleryComponent {
  protected readonly theme = inject(ThemeService);
  protected readonly toast = inject(CaToastService);

  protected readonly colorThemes = APP_COLOR_THEMES;
  protected readonly fontOptions: readonly CaSelectOption<AppFontFamily>[] = APP_FONT_FAMILIES.map(
    (f) => ({ value: f, label: f }),
  );

  protected readonly themeSegments: readonly CaSegment<'light' | 'dark' | 'amoled'>[] = [
    { value: 'light', label: 'Light', icon: 'light_mode' },
    { value: 'dark', label: 'Dark', icon: 'dark_mode' },
    { value: 'amoled', label: 'AMOLED', icon: 'contrast' },
  ];

  protected readonly navGroups: readonly NavGroup[] = [
    {
      id: 'foundations',
      label: 'Foundations',
      icon: 'palette',
      count: 4,
      items: [
        { id: 'spec-colors', label: 'Colors & Status' },
        { id: 'spec-type', label: 'Typography Scale' },
        { id: 'spec-spacing', label: 'Spacing & Radii' },
        { id: 'spec-elevation', label: 'Elevation' },
      ],
    },
    {
      id: 'primitives',
      label: 'Primitives',
      icon: 'widgets',
      count: 10,
      items: [
        { id: 'spec-button', label: 'Button' },
        { id: 'spec-icon-button', label: 'Icon Button & FAB' },
        { id: 'spec-chip', label: 'Chip & Badge' },
        { id: 'spec-avatar', label: 'Avatar & Image' },
        { id: 'spec-card', label: 'Card & List Tile' },
      ],
    },
    {
      id: 'inputs',
      label: 'Forms & Inputs',
      icon: 'tune',
      count: 9,
      items: [
        { id: 'spec-textfield', label: 'Text Field' },
        { id: 'spec-search', label: 'Search & Select' },
        { id: 'spec-toggles', label: 'Toggles & Sliders' },
      ],
    },
    {
      id: 'navigation',
      label: 'Navigation',
      icon: 'view_quilt',
      count: 6,
      items: [
        { id: 'spec-topbar', label: 'Top Bar & Header' },
        { id: 'spec-tabs', label: 'Tabs & Accordion' },
      ],
    },
    {
      id: 'feedback',
      label: 'Overlays & Feedback',
      icon: 'layers',
      count: 10,
      items: [
        { id: 'spec-overlays', label: 'Sheet, Dialog & Toast' },
        { id: 'spec-banners', label: 'Banners & Progress' },
        { id: 'spec-states', label: 'Skeletons & States' },
      ],
    },
    {
      id: 'data',
      label: 'Data & Reader',
      icon: 'auto_stories',
      count: 3,
      items: [
        { id: 'spec-table', label: 'Data Table' },
        { id: 'spec-reader', label: 'Reader Paper Surface' },
      ],
    },
  ];

  protected readonly mobileCategoryTabs: readonly CaTabItem[] = this.navGroups.map((g) => ({
    id: g.id,
    label: g.label,
  }));

  protected readonly activeCategory = signal<GalleryCategory>('primitives');

  protected readonly activeGroup = computed(
    () => this.navGroups.find((g) => g.id === this.activeCategory()) ?? this.navGroups[0],
  );

  protected readonly categoryDescription = computed(() => {
    switch (this.activeCategory()) {
      case 'foundations':
        return 'Canonical color tokens, 12-role type scale, spacing grid, radii, and elevation shadows.';
      case 'primitives':
        return 'Foundational ca-* interactive triggers, chips, badges, avatars, images, cards, and list tiles.';
      case 'inputs':
        return 'Accessible form fields, autocomplete search, dropdowns, toggles, sliders, and Google Sign-In.';
      case 'navigation':
        return 'Flush-left top bars, section headers, tabs, accordions, and responsive containers.';
      case 'feedback':
        return 'Adaptive modal sheets, dialogs, popovers, toasts, banners, skeletons, and 4-state download rings.';
      case 'data':
        return 'Responsive data tables, infinite scroll footers, and unified reader paper themes.';
    }
  });

  protected readonly surfacePreset = computed<'light' | 'dark' | 'amoled'>(() => {
    if (!this.theme.isDark()) return 'light';
    return this.theme.isAmoled() ? 'amoled' : 'dark';
  });

  // Foundations data
  protected readonly surfaceTokens = [
    { label: 'Background', varName: '--bg', css: 'var(--bg)' },
    { label: 'Surface', varName: '--surface', css: 'var(--surface)' },
    { label: 'Surface Variant', varName: '--surface-variant', css: 'var(--surface-variant)' },
    { label: 'Surface Elevated', varName: '--surface-elevated', css: 'var(--surface-elevated)' },
    { label: 'Surface Border', varName: '--surface-border', css: 'var(--surface-border)' },
    { label: 'On Surface', varName: '--on-surface', css: 'var(--on-surface)' },
  ];

  protected readonly statusTokens = [
    { label: 'Accent', varName: '--accent', css: 'var(--accent)' },
    { label: 'Accent Soft', varName: '--accent-soft', css: 'var(--accent-soft)' },
    { label: 'Success', varName: '--success', css: 'var(--success)' },
    { label: 'Warning', varName: '--warning', css: 'var(--warning)' },
    { label: 'Error', varName: '--error', css: 'var(--error)' },
    { label: 'Info', varName: '--info', css: 'var(--info)' },
  ];

  protected readonly typeScale = [
    { role: 'displayMd', meta: '28px / 700', size: 28, weight: 700, display: true, muted: false, sample: 'Grace & Truth' },
    { role: 'headlineLg', meta: '24px / 700', size: 24, weight: 700, display: true, muted: false, sample: 'Sermons & Teachings' },
    { role: 'headlineMd', meta: '20px / 600', size: 20, weight: 600, display: false, muted: false, sample: 'Featured Study Series' },
    { role: 'titleLg', meta: '18px / 600', size: 18, weight: 600, display: false, muted: false, sample: 'Top Bar & Modal Header' },
    { role: 'bodyMd', meta: '14px / 400', size: 14, weight: 400, display: false, muted: false, sample: 'Default UI body text with comfortable line-height.' },
    { role: 'bodySm', meta: '13px / 400', size: 13, weight: 400, display: false, muted: true, sample: 'Metadata · 12K views · 2 days ago (min body size)' },
  ];

  protected readonly spacingTokens = [
    { token: '--space-1', px: 4 },
    { token: '--space-2', px: 8 },
    { token: '--space-3', px: 12 },
    { token: '--space-4', px: 16 },
    { token: '--space-6', px: 24 },
    { token: '--space-8', px: 32 },
    { token: '--space-12', px: 48 },
  ];

  protected readonly radiusTokens = [
    { label: 'xs', token: '--radius-xs', val: '4px', css: 'var(--radius-xs)' },
    { label: 'sm', token: '--radius-sm', val: '8px', css: 'var(--radius-sm)' },
    { label: 'md', token: '--radius-md', val: '12px', css: 'var(--radius-md)' },
    { label: 'lg', token: '--radius-lg', val: '16px', css: 'var(--radius-lg)' },
    { label: 'xl', token: '--radius-xl', val: '24px', css: 'var(--radius-xl)' },
    { label: 'pill', token: '--radius-pill', val: '9999px', css: 'var(--radius-pill)' },
  ];

  protected readonly elevationTokens = [
    { level: '--shadow-0', use: 'Default flat cards', css: 'var(--shadow-0)' },
    { level: '--shadow-1', use: 'Book covers, subtle lift', css: 'var(--shadow-1)' },
    { level: '--shadow-2', use: 'Dropdowns & popovers', css: 'var(--shadow-2)' },
    { level: '--shadow-3', use: 'Mini-players & FABs', css: 'var(--shadow-3)' },
    { level: '--shadow-4', use: 'Modals & dialogs', css: 'var(--shadow-4)' },
  ];

  // Interactive Playground state
  protected readonly btnVariantSegments: readonly CaSegment<CaButtonVariant>[] = [
    { value: 'filled', label: 'Filled' },
    { value: 'tonal', label: 'Tonal' },
    { value: 'outlined', label: 'Outlined' },
    { value: 'ghost', label: 'Ghost' },
    { value: 'danger', label: 'Danger' },
  ];
  protected readonly btnSizeSegments: readonly CaSegment<CaButtonSize>[] = [
    { value: 'sm', label: 'SM' },
    { value: 'md', label: 'MD' },
    { value: 'lg', label: 'LG' },
  ];
  protected readonly playBtnVariant = signal<CaButtonVariant>('filled');
  protected readonly playBtnSize = signal<CaButtonSize>('md');
  protected readonly playBtnPill = signal(true);
  protected readonly playBtnLoading = signal(false);
  protected readonly playBtnDisabled = signal(false);

  protected readonly favourite = signal(true);
  protected readonly selectedCard = signal(false);
  protected readonly chipCategories = ['All', 'Sermons', 'Bible Study', 'Worship'];
  protected readonly selectedChip = signal('Sermons');

  protected readonly sampleInput = signal('https://youtube.com/@christiantube');
  protected readonly passwordVal = signal('grace2026');
  protected readonly noteVal = signal('');
  protected readonly searchVal = signal('');
  protected readonly allSuggestions: readonly CaSearchSuggestion[] = [
    { id: '1', label: 'Romans 8 — Life in the Spirit', subtitle: 'Bible Study', icon: 'menu_book' },
    { id: '2', label: 'The Normal Christian Life', subtitle: 'Watchman Nee · Book', icon: 'auto_stories' },
    { id: '3', label: 'Sermon on the Mount', subtitle: 'Audio Series · 14 tracks', icon: 'headphones' },
  ];
  protected readonly filteredSuggestions = computed(() => {
    const q = this.searchVal().trim().toLowerCase();
    if (!q) return this.allSuggestions;
    return this.allSuggestions.filter((s) => s.label.toLowerCase().includes(q));
  });

  protected readonly bibleOptions: readonly CaSelectOption[] = [
    { value: 'esv', label: 'English Standard Version (ESV)', subtitle: 'English · Offline' },
    { value: 'kjv', label: 'King James Version (KJV)', subtitle: 'English' },
    { value: 'taov', label: 'Tamil OV Bible', subtitle: 'தமிழ் · Study Edition' },
  ];
  protected readonly bibleVersion = signal('esv');
  protected readonly readerFontSize = signal(17);
  protected readonly autoplay = signal(true);
  protected readonly wifiOnly = signal(true);
  protected readonly quality = signal<'auto' | '1080p' | 'audio'>('auto');
  protected readonly columnSegments: readonly CaSegment<number>[] = [
    { value: 1, label: '1 Col' },
    { value: 2, label: '2 Cols' },
    { value: 3, label: '3 Cols' },
  ];
  protected readonly readerCols = signal(1);

  protected readonly demoTabs: readonly CaTabItem[] = [
    { id: 'books', label: 'Books', icon: 'menu_book', badgeCount: 24 },
    { id: 'articles', label: 'Articles', icon: 'article' },
    { id: 'songs', label: 'Songs', icon: 'music_note', badgeCount: 120 },
  ];
  protected readonly activeDemoTab = signal('books');
  protected readonly accOpen = signal(true);

  protected readonly sheetOpen = signal(false);
  protected readonly dialogOpen = signal(false);
  protected readonly dangerDialogOpen = signal(false);
  protected readonly menuItems: readonly CaMenuItem[] = [
    { id: 'watch_later', label: 'Save to Watch Later', icon: 'schedule' },
    { id: 'share', label: 'Share Link', icon: 'share' },
    { id: 'report', label: 'Remove from History', icon: 'delete', destructive: true },
  ];

  protected readonly dlState = signal<CaDownloadState>('idle');
  protected readonly dlProgress = signal(0);
  private dlTimer: ReturnType<typeof setInterval> | null = null;

  protected readonly tableColumns: readonly CaTableColumn[] = [
    { key: 'name', label: 'Component' },
    { key: 'category', label: 'Category' },
    { key: 'prefix', label: 'Selector' },
    { key: 'status', label: 'Status', align: 'end' },
  ];
  protected readonly tableRows = [
    { name: 'Button', category: 'Primitives', prefix: '<ca-button>', status: 'Ready' },
    { name: 'Modal Sheet', category: 'Overlays', prefix: '<ca-modal-sheet>', status: 'Ready' },
    { name: 'Download Button', category: 'Feedback', prefix: '<ca-download-button>', status: 'Ready' },
    { name: 'Data Table', category: 'Data Display', prefix: '<ca-data-table>', status: 'Ready' },
  ];

  protected readonly readerThemeSegments: readonly CaSegment<'auto' | 'paper' | 'sepia' | 'night'>[] =
    [
      { value: 'auto', label: 'Auto' },
      { value: 'paper', label: 'Paper' },
      { value: 'sepia', label: 'Sepia' },
      { value: 'night', label: 'Night' },
    ];
  protected readonly readerTheme = signal<'auto' | 'paper' | 'sepia' | 'night'>('sepia');

  protected selectCategory(cat: GalleryCategory): void {
    this.activeCategory.set(cat);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected scrollToItem(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected copyCode(text: string): void {
    navigator.clipboard?.writeText(text).catch(() => {});
    this.toast.show(`Copied: ${text}`, { variant: 'success', durationMs: 2200 });
  }

  protected setSurfacePreset(preset: 'light' | 'dark' | 'amoled'): void {
    if (preset === 'light') {
      this.theme.setThemeMode('light', false);
      this.theme.setAmoled(false);
    } else if (preset === 'dark') {
      this.theme.setThemeMode('dark', false);
      this.theme.setAmoled(false);
    } else {
      this.theme.setThemeMode('dark', false);
      this.theme.setAmoled(true);
    }
  }

  protected onFontChange(font: AppFontFamily): void {
    this.theme.setAppFont(font);
  }

  protected onSuggestion(item: CaSearchSuggestion): void {
    this.searchVal.set(item.label);
    this.toast.show(`Selected "${item.label}"`);
  }

  protected startDownload(): void {
    this.cancelDownload();
    this.dlState.set('downloading');
    this.dlProgress.set(0);
    this.dlTimer = setInterval(() => {
      const next = this.dlProgress() + 0.15;
      if (next >= 1) {
        this.dlProgress.set(1);
        this.dlState.set('downloaded');
        this.cancelTimerOnly();
        this.toast.show('Romans Study Pack downloaded', { variant: 'success' });
      } else {
        this.dlProgress.set(next);
      }
    }, 180);
  }

  protected cancelDownload(): void {
    this.cancelTimerOnly();
    this.dlState.set('idle');
    this.dlProgress.set(0);
  }

  private cancelTimerOnly(): void {
    if (this.dlTimer) {
      clearInterval(this.dlTimer);
      this.dlTimer = null;
    }
  }
}
