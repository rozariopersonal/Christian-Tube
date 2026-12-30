# Christian-Tube Uniform Design System & UI Component Library Specification

> **Status:** Implementation-Ready Specification (v1.3)
> **Scope:** Mobile (`apps/mobile` — Flutter for Android, iOS, Tablet, Web) & Web (`apps/web` — Angular 22 Standalone SPA)
> **Normative Companion:** [AGENTS.md](../AGENTS.md)
> **Rule:** Every screen in the product **must** be composed from the tokens and reusable components defined in this specification. Ad-hoc per-screen buttons, inputs, modals, cards, colors, or breakpoints are prohibited.

---

## Table of Contents

1. [Executive Summary & Design Principles](#1-executive-summary--design-principles)
2. [Cross-Platform Audit & Drift Register](#2-cross-platform-audit--drift-register)
3. [Design Tokens (Single Source of Truth)](#3-design-tokens-single-source-of-truth)
   - [3.1 Color System & Curated Art Palettes](#31-color-system--curated-art-palettes)
   - [3.2 White-Label Instance Theming Contract](#32-white-label-instance-theming-contract)
   - [3.3 Typography System](#33-typography-system)
   - [3.4 Spacing & Density Scale](#34-spacing--density-scale)
   - [3.5 Sizing, Touch Targets & Aspect Ratios](#35-sizing-touch-targets--aspect-ratios)
   - [3.6 Border Radius & Border Widths](#36-border-radius--border-widths)
   - [3.7 Elevation, Shadows & Glassmorphism](#37-elevation-shadows--glassmorphism)
   - [3.8 Z-Index & Overlay Stacking Hierarchy](#38-z-index--overlay-stacking-hierarchy)
   - [3.9 Opacity & Interactive State Layers](#39-opacity--interactive-state-layers)
   - [3.10 Motion, Transitions & Reduced Motion](#310-motion-transitions--reduced-motion)
   - [3.11 Iconography](#311-iconography)
4. [Responsive Layout, Shell & Platform Chrome](#4-responsive-layout-shell--platform-chrome)
5. [UI Component Library Specification (59 Components)](#5-ui-component-library-specification-59-components)
   - [5.1 Core Primitives (10)](#51-core-primitives)
   - [5.2 Form & Input Controls (11)](#52-form--input-controls)
   - [5.3 Layout, Navigation & Disclosure (9)](#53-layout-navigation--disclosure)
   - [5.4 Overlays, Modals & Feedback (11)](#54-overlays-modals--feedback)
   - [5.5 Data Display & Pagination (2)](#55-data-display--pagination)
   - [5.6 Media & Content Cards (7)](#56-media--content-cards)
   - [5.7 Media Players (3)](#57-media-players)
   - [5.8 Reader & Study Components (6)](#58-reader--study-components)
6. [Product-Wide Composition Map ("Zero Ad-Hoc UI")](#6-product-wide-composition-map-zero-ad-hoc-ui)
7. [Interaction Patterns, Loading & Content Guidelines](#7-interaction-patterns-loading--content-guidelines)
8. [Accessibility (a11y), Multiscript & RTL Standards](#8-accessibility-a11y-multiscript--rtl-standards)
9. [Token Architecture, File Layout & CI Governance](#9-token-architecture-file-layout--ci-governance)
10. [Phased Implementation Roadmap](#10-phased-implementation-roadmap)

---

## 1. Executive Summary & Design Principles

Christian-Tube ships as a white-label multi-instance media and study platform across **Flutter (`apps/mobile`)** and **Angular 22 (`apps/web`)**. This specification defines **one uniform design system and 59-component UI library** so that both apps share identical visual hierarchy, interaction semantics, responsive behavior, and accessibility guarantees.

### Core Principles

1. **Single Source of Truth:** Every color, spacing unit, font role, radius, elevation, duration, and breakpoint is defined once in `packages/design-tokens/tokens.json` and mirrored 1:1 in Flutter (`AppTokens`, `AppDimens`, `AppTypography`, `AppMotion`, `AppElevation`) and Web CSS (`styles/tokens.css`).
2. **Semantic Over Literal:** Feature screens and components must never reference raw hex codes (`#1E293B`), raw framework colors (`Colors.white`), or arbitrary pixel literals (`14px`, `720px`). Everything resolves through semantic roles.
3. **Composable Library Only:** Feature screens are thin assemblers (`AGENTS.md`). They compose `App*` / `app-*` components from `shared/ui/` and never re-implement buttons, inputs, dialogs, toasts, cards, or sheets locally.
4. **Flat-Bordered M3 Clarity:** Default surfaces communicate hierarchy through surface-step contrast and `1px` hairline borders (`surfaceBorder`), reserving drop shadows strictly for floating layers (popovers, sticky chrome, mini-players, modals).
5. **Adaptive by Default:** One Material 3 width-class contract (`compact < 600`, `medium 600–839`, `expanded >= 840`) governs navigation shells, grids, content measures, and adaptive modals across phones, tablets, and desktop browsers.
6. **Immersive Media, Theme-Aware Chrome:** Video frames, shorts, and thumbnails stay dark (`scrim`), while surrounding chrome (toolbars, chips, gradients) adapts cleanly to Light, Dark, and AMOLED themes.
7. **Accessible & Multiscript-Safe:** Every token pair meets WCAG 2.1 AA contrast, supports 200% text scaling without overflow at `320dp`, respects reduced-motion preferences, uses logical directional spacing for RTL readiness, and safely renders tall Indic scripts (Tamil, Hindi, Telugu, Malayalam, Kannada).

---

## 2. Cross-Platform Audit & Drift Register

An audit of `apps/mobile` and `apps/web` surfaced **12 concrete divergences and gaps** resolved by this spec:

| # | Area | Current Mobile (`apps/mobile`) | Current Web (`apps/web`) | Canonical Resolution |
|---|---|---|---|---|
| 1 | **AMOLED Surface Steps** | `surface: #121212`, `surfaceVariant: #121212`, `surfaceElevated: #1E293B` | `surface: #0A0A0A`, `surfaceVariant: #141414`, `surfaceElevated: #1C1C1C` | Both adopt `bg: #000000`, `surface: #0A0A0A`, `surfaceVariant: #141414`, `surfaceElevated: #1C1C1C`. |
| 2 | **Dark Mode `surface == surfaceVariant`** | Both `#1E293B` — cards and subtle fills merge | Both `#1E293B` — cards and subtle fills merge | Separate `surface: #1E293B`, `surfaceVariant: #162032`, `surfaceElevated: #283548`. |
| 3 | **Max Content Width (`MaxWidthBox`)** | `1080dp` cap, `16dp` side padding | `.max-width-box` has **no `max-width` cap** and up to `32px` padding | Enforce `max-width: 1080px` (`1280px` player, `1600px` ultra) and `16px` (`compact`) / `24px` (`medium`+) side padding. |
| 4 | **Grid Min-Extents** | `feed: 320`, `shorts: 150`, `bibleManager: 340` | `feed: 280`, `shorts: 165`, `books: 150`, `audio: 170` | Unify: `feed: 320`, `shorts: 150`, `books: 150`, `audio: 170`, `channels/articles: 300`, `bibleManager: 340`. |
| 5 | **Breakpoints** | Strict `600 / 840` (`ScreenClass`) | `600 / 840` + rogue `720px`, `900px`, unused `1024px` | Enforce `600 / 840` everywhere; delete `720px`, `900px`, `1024px`. |
| 6 | **Pill Radius** | `AppDimens.radiusPill = 20` | `--radius-pill: 9999px` | Standardize `radiusPill = 9999` (true capsule / `StadiumBorder`). |
| 7 | **Web App Font Picker** | All 6 fonts load via `google_fonts` | `index.html` only loads `Inter` & `Outfit`; other 4 silently fail | Load `Inter` & `Outfit` eagerly; dynamically inject Google Fonts stylesheet on demand for `Roboto`, `Poppins`, `Nunito`, `Playfair Display`. |
| 8 | **Missing Token Layers** | `AppDimens` has only 2 call sites; no status, elevation, motion, or icon tokens | No spacing, type scale, elevation, z-index, or motion tokens; no `prefers-reduced-motion` | Define complete token families (§3) on both platforms and enforce in CI. |
| 9 | **Hardcoded Colors & Duplicated Reader Themes** | 157 raw non-transparent color literals + 27 inline `Brightness.dark` checks | Reader paper themes copy-pasted in 3 files; hardcoded `#fff`/`#000` in 9 components | Promote reader themes, status tokens, scrim tokens, and curated art palettes to global theme files. |
| 10 | **Touch Targets** | `AppDimens.minTouchTarget = 48dp` | `.icon-btn: 40px`, `.pill-chip: 32px`, `.more-btn: 28px` | `48dp` on Mobile & `@media (pointer: coarse)`; `40px` desktop fine-pointer (`32px` compact chip with `40px` hit area). |
| 11 | **Sheet Chrome & AppBar Leading** | Only 7/17 sheets use `AdaptiveSheetFrame`; ~9/42 `AppBar`s omit `automaticallyImplyLeading: false` | `language-dropdown` rolls its own modal backdrop | Standardize all sheets on `AppModalSheet` / `AdaptiveSheetFrame` and all bars on `AppTopBar`. |
| 12 | **Missing Primitives & Config Sync** | No shared `Button`, `Input`, `EmptyState`, `ErrorState`, `SectionHeader`, `Dialog`, `Badge`, `Skeleton`; `ThemeService` ignores `app_config.json` | No shared `Button`, `Input`, `Select`, `Tabs`, `Card`, `Badge`, `Toast`, `EmptyState`, `ErrorState`, `Spinner`, `Skeleton`; `app-config.ts` drops `theme` | Implement the 59-component library (§5) and wire instance `config.json` default accent fallback (§3.2). |

---

## 3. Design Tokens (Single Source of Truth)

Naming convention:
- **Canonical key (`tokens.json`):** `category.role.variant` (e.g., `color.surface.elevated`)
- **Flutter:** `context.tokens.<camelCase>` (colors), `AppDimens.<camelCase>`, `AppMotion.<camelCase>`, `AppElevation.<camelCase>`
- **Web CSS:** `--<kebab-case>` on `:root` in `apps/web/src/styles/tokens.css`

### 3.1 Color System & Curated Art Palettes

#### A. Surface, Border & Foreground Tokens

| Canonical Token | CSS Variable | Flutter Token | Light (`:root`) | Dark Slate (`[data-theme='dark']`) | Dark AMOLED (`[data-amoled='true']`) | Usage |
|---|---|---|---|---|---|---|
| `color.bg` | `--bg` | `background` | `#F8FAFC` | `#0F172A` | `#000000` | Root scaffold / page canvas |
| `color.surface` | `--surface` | `surface` | `#FFFFFF` | `#1E293B` | `#0A0A0A` | Cards, sheets, topbar, nav rail, dialogs |
| `color.surface.variant` | `--surface-variant` | `surfaceVariant` | `#F1F5F9` | `#162032` | `#141414` | Recessed fills, inputs, inactive chips, skeleton base |
| `color.surface.elevated` | `--surface-elevated` | `surfaceElevated` | `#FFFFFF` *(+ `--shadow-2`)* | `#283548` | `#1C1C1C` | Elevated menus, popovers, dialogs, raised cards |
| `color.surface.hover` | `--surface-hover` | `surfaceHover` | `rgba(15, 23, 42, 0.04)` | `rgba(255, 255, 255, 0.06)` | `rgba(255, 255, 255, 0.08)` | Hover fill on interactive cards, tiles, and menu items |
| `color.skeleton.highlight` | `--skeleton-highlight` | `skeletonHighlight` | `#F8FAFC` | `#283548` | `#1C1C1C` | Shimmer sweep highlight over `surfaceVariant` |
| `color.surface.border` | `--surface-border` | `surfaceBorder` | `rgba(15, 23, 42, 0.12)` | `rgba(255, 255, 255, 0.12)` | `rgba(255, 255, 255, 0.14)` | `1px` hairline borders & dividers |
| `color.surface.borderStrong` | `--surface-border-strong` | `surfaceBorderStrong` | `rgba(15, 23, 42, 0.24)` | `rgba(255, 255, 255, 0.24)` | `rgba(255, 255, 255, 0.26)` | Outlined buttons, active input borders |
| `color.onSurface` | `--on-surface` | `onSurface` | `rgba(15, 23, 42, 0.90)` | `#F8FAFC` | `#FFFFFF` | Primary headings & body text |
| `color.onSurface.muted` | `--on-surface-muted` | `onSurfaceMuted` | `rgba(15, 23, 42, 0.60)` | `rgba(248, 250, 252, 0.68)` | `rgba(255, 255, 255, 0.68)` | Secondary metadata, subtitles, inactive icons (AA >= 4.5:1) |
| `color.onSurface.disabled` | `--on-surface-disabled` | `onSurfaceDisabled` | `rgba(15, 23, 42, 0.38)` | `rgba(255, 255, 255, 0.38)` | `rgba(255, 255, 255, 0.38)` | Disabled text, placeholders |

#### B. Brand & 13 Selectable Accent Color Themes

| Enum Key | Display Name | Base Hex (`--accent`) | Computed `--on-accent` | Notes |
|---|---|---|---|---|
| `blue` *(default)* | Sapphire Blue | `#3B82F6` | `#000000` *(lum > 0.179)* | Default accent |
| `red` | Royal Crimson | `#DC2626` | `#FFFFFF` | — |
| `green` | Emerald Green | `#10B981` | `#000000` | High-luminance -> `#000000` ink on filled controls |
| `purple` | Violet Purple | `#8B5CF6` | `#000000` | `#000000` hits `4.96:1` (`#0F172A` = `4.22:1`, `#FFFFFF` = `4.23:1`) |
| `amber` | Warm Amber | `#F59E0B` | `#000000` | High-luminance -> `#000000` ink on filled controls |
| `pink` | Rose Pink | `#EC4899` | `#000000` | High-luminance -> `#000000` ink on filled controls |
| `teal` | Cyan Teal | `#06B6D4` | `#000000` | High-luminance -> `#000000` ink on filled controls |
| `youtubeBlack` | YouTube Black | `#000000` | `#FFFFFF` | Resolves to `onSurface` ink in dark/AMOLED themes |
| `midnightBlue` | Midnight Blue | `#1E40AF` | `#FFFFFF` | — |
| `forestGreen` | Forest Green | `#166534` | `#FFFFFF` | — |
| `deepTeal` | Deep Teal | `#115E59` | `#FFFFFF` | — |
| `plum` | Deep Plum | `#6B21A8` | `#FFFFFF` | — |
| `burgundy` | Burgundy | `#9F1239` | `#FFFFFF` | — |

**Derived Accent Tokens:**
- `--accent-soft` / `tokens.accentSoft`: `14%` accent over transparent (`color-mix(in srgb, var(--accent) 14%, transparent)` / `accent.withValues(alpha: 0.14)`).
- `--accent-hover` / `tokens.accentHover`: `color-mix(in srgb, var(--accent) 88%, var(--on-surface))`.
- `--accent-pressed` / `tokens.accentPressed`: `color-mix(in srgb, var(--accent) 78%, var(--on-surface))`.
- `--accent-text` / `tokens.accentText`: Contrast-adjusted accent blended toward `onSurface` until `>= 4.5:1` against `bg`, `surface`, and `surfaceVariant`. **Canonical primary fill for filled buttons and selected solid chips on both platforms.**
- `--on-accent` / `tokens.onAccent`: Computed at runtime via the **WCAG relative luminance threshold `0.179`** (`#000000` when `> 0.179`, else `#FFFFFF`). Both platforms **must** use the same `0.179` threshold — do not use `0.35` or `0.45`.

#### C. Semantic Status Tokens

| Role | CSS Variable | Flutter Token | Light | Dark / AMOLED | Usage |
|---|---|---|---|---|---|
| Favourite | `--favourite` | `favourite` | `#BE123C` | `#FDA4AF` | Favourite toggle & heart indicators |
| Favourite Soft | `--favourite-soft` | `favourite.withValues(alpha: 0.12/0.16)` | `rgba(190, 18, 60, 0.12)` | `rgba(253, 164, 175, 0.16)` | Favourite chip/pill fill |
| Watch Later | `--watch-later` | `watchLater` | `#92400E` | `#FBBF24` | Watch Later toggle & clock indicators |
| Watch Later Soft | `--watch-later-soft` | `watchLater.withValues(alpha: 0.12/0.16)` | `rgba(146, 64, 14, 0.12)` | `rgba(251, 191, 36, 0.16)` | Watch Later chip/pill fill |
| Error | `--error` | `error` | `#B91C1C` | `#FCA5A5` | Validation errors, destructive buttons, LIVE badge |
| Error Soft | `--error-soft` | `errorSoft` | `rgba(185, 28, 28, 0.12)` | `rgba(252, 165, 165, 0.16)` | Error banner fill, destructive hover |
| On Error | `--on-error` | `onError` | `#FFFFFF` | `#450A0A` | Foreground on filled error |
| Success | `--success` | `success` | `#166534` | `#4ADE80` | Downloads complete, saved states |
| Success Soft | `--success-soft` | `successSoft` | `rgba(22, 101, 52, 0.12)` | `rgba(74, 222, 128, 0.16)` | Success pill/banner fill |
| On Success | `--on-success` | `onSuccess` | `#FFFFFF` | `#052E16` | Foreground on filled success |
| Warning | `--warning` | `warning` | `#92400E` | `#FBBF24` | Offline notice, storage warnings |
| Warning Soft | `--warning-soft` | `warningSoft` | `rgba(146, 64, 14, 0.12)` | `rgba(251, 191, 36, 0.16)` | Warning pill/banner fill |
| On Warning | `--on-warning` | `onWarning` | `#FFFFFF` | `#451A03` | Foreground on filled warning |
| Info | `--info` | `info` | `#1D4ED8` | `#93C5FD` | Sync status, informational banners |
| Info Soft | `--info-soft` | `infoSoft` | `rgba(29, 78, 216, 0.12)` | `rgba(147, 197, 253, 0.16)` | Info banner fill |
| On Info | `--on-info` | `onInfo` | `#FFFFFF` | `#172554` | Foreground on filled info |

> **Red Accent vs. Semantic Error Differentiation:** When the user selects `AppColorTheme.red` (`#DC2626`), Light mode `--error` automatically deepens to `#991B1B` (Crimson 800), and all error states **must** pair color with a semantic icon (`error_outline`) and `--error-soft` container tint so destructive/error feedback is never confused with primary accent actions.

#### D. Immersive Media & Chrome Tokens

| Token | CSS Variable | Flutter Token | Light | Dark / AMOLED |
|---|---|---|---|---|
| Scrim | `--scrim` | `scrim` | `#000000` | `#000000` |
| On Scrim | `--on-scrim` | `onScrim` | `#FFFFFF` | `#FFFFFF` |
| On Scrim Muted | `--on-scrim-muted` | `onScrimMuted` | `rgba(255, 255, 255, 0.72)` | `rgba(255, 255, 255, 0.72)` |
| Modal Barrier | `--barrier` | `barrier` | `rgba(0, 0, 0, 0.32)` | `rgba(0, 0, 0, 0.56)` |
| Immersive Chrome Bg | `--chrome-bg` | `shortsChromeBg` | `var(--surface)` | `var(--scrim)` |
| Immersive Chrome Fill | `--chrome-fill` | `shortsChromeFill` | `var(--surface-variant)` | `rgba(0, 0, 0, 0.52)` |
| Immersive Chrome Fg | `--chrome-fg` | `shortsChromeFg` | `var(--on-surface)` | `var(--on-scrim)` |
| Immersive Chrome Muted | `--chrome-fg-muted` | `shortsChromeFgMuted` | `var(--on-surface-muted)` | `var(--on-scrim-muted)` |

**5-Stop Bottom Scrim Gradient:** Dark `rgba(0,0,0, 0 / 0.20 / 0.55 / 0.82 / 0.92)` at stops `0% / 30% / 60% / 85% / 100%`; Light `var(--surface)` at `0% / 25% / 60% / 88% / 96%`.

#### E. Reader Paper Themes (Single Source)

Defined once in `styles/reader-themes.css` (`[data-reader-theme='...']`) and `lib/core/theme/reader_themes.dart`:

| Theme Key | `--reader-bg` | `--reader-fg` | `--reader-muted` | `--reader-border` |
|---|---|---|---|---|
| `auto` | `var(--bg)` | `var(--on-surface)` | `var(--on-surface-muted)` | `var(--surface-border)` |
| `paper` | `#FAF8F5` | `#1F2937` | `#6B7280` | `rgba(31, 41, 55, 0.12)` |
| `sepia` | `#F4ECD8` | `#433422` | `#78644C` | `rgba(67, 52, 34, 0.14)` |
| `night` | `#121620` | `#E2E8F0` | `#94A3B8` | `rgba(226, 232, 240, 0.12)` |

#### F. Highlight Palette (28 Swatches)

7 accent columns × 4 shade rows: **Light** (`68%` white mix), **Soft** (`36%` white mix), **Base** (`0%`), **Deep** (`34%` black mix). Quick-pick defaults: indices `[4, 2, 0]` (Warm Amber Light, Emerald Green Light, Sapphire Blue Light). Contrast text: `#111827` if luminance `> 0.45`, else `#FFFFFF`.

#### G. Curated Art Palette Governance (Formal Exception)

Certain content-creation surfaces require fixed artistic color presets that do **not** change with Light/Dark UI themes:
1. **`ScriptureCardPalettes`** (replacing inline hexes in `scripture_theme_state.dart`): Named, immutable gradient/solid canvas presets for shareable scripture image cards, isolated in `lib/core/theme/art_palettes.dart` (and `shared/ui/art-palettes.ts`).
2. **`PromoPosterPalette`** (in `lib/core/theme/art_palettes.dart`): Crimson-and-gold print flyer palette for QR/promo share posters.
3. **`BookCoverFallbackPalettes`**: Deterministic 6-color muted palette keyed by `bookId.hashCode % 6` for missing book covers.

**Rule:** Raw hex literals are allowed **only** inside `core/theme/` (Flutter) and `styles/tokens.css` + `styles/reader-themes.css` + `art-palettes.ts` (Web). Nowhere else.

---

### 3.2 White-Label Instance Theming Contract

Each white-label deployment (`instances/<id>/config.json`) configures brand defaults:

```json
{
  "instanceId": "christian_tube",
  "appName": "Christian Tube",
  "theme": {
    "defaultAccent": "blue",
    "brandSeedHex": "#3B82F6",
    "defaultMode": "system",
    "logoLight": "assets/logo_light.png",
    "logoDark": "assets/logo_dark.png"
  }
}
```

**Precedence Rules (identical on Flutter & Angular):**
1. If the user has saved a preference (`color_theme`, `theme_mode`, `is_amoled`, `app_font_family`), user preference wins.
2. Otherwise, `ThemeService` seeds initial `colorTheme` from `appConfig.theme.defaultAccent` (or maps `brandSeedHex` to nearest `AppColorTheme` / custom seed) and `themeMode` from `appConfig.theme.defaultMode`.
3. Brand mark sizing in `AppTopBar`: height `28px`, max-width `140px`, `object-fit: contain`.

---

### 3.3 Typography System

#### A. Font Families

| Token | CSS Variable | Flutter | Value / Loading |
|---|---|---|---|
| UI Sans *(default)* | `--font-sans` | `ThemeService.fontFamily` | `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` |
| Display | `--font-display` | `GoogleFonts.outfit` | `'Outfit', var(--font-sans)` |
| Monospace | `--font-mono` | `'JetBrains Mono'` | `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` |
| Selectable UI Fonts | `data-font` | `google_fonts` | `Inter`, `Outfit` (eager); `Roboto`, `Poppins`, `Nunito`, `Playfair Display` (lazy-injected `<link>` on Web when selected) |
| Reader Fonts | `ReaderFontsService` | `FontLoader` + CDN | 35+ SIL OFL `.ttf` fonts from `Christian-Tube-Releases/fonts/` (`en`, `ta`, `hi`, `te`, `ml`, `kn`) |

#### B. Unified 12-Role Type Scale

Body text **must never be `< 13px/sp`**. Containers holding text **must never** have fixed heights so 200% font scaling never clips.

| Semantic Role | CSS Token (`--text-*`) | Flutter `TextTheme` | Size | Line Height | Weight | Tracking | Usage |
|---|---|---|---|---|---|---|---|
| `displayMd` | `--text-display-md` | `displaySmall` | `28px` | `36px` (`1.29`) | `700` | `-0.02em` | Hero / onboarding titles (`--font-display`) |
| `headlineLg` | `--text-headline-lg` | `headlineMedium` | `24px` | `32px` (`1.33`) | `700` | `-0.015em` | Page headers, channel names (`--font-display`) |
| `headlineMd` | `--text-headline-md` | `headlineSmall` | `20px` | `28px` (`1.40`) | `600` | `-0.01em` | Section headers, sheet titles |
| `titleLg` | `--text-title-lg` | `titleLarge` | `18px` | `24px` (`1.33`) | `600` | `-0.005em` | `AppTopBar` titles, modal headers |
| `titleMd` | `--text-title-md` | `titleMedium` | `16px` | `22px` (`1.38`) | `600` | `0` | List card titles, dialog titles, chapters |
| `titleSm` | `--text-title-sm` | `titleSmall` | `14px` | `20px` (`1.43`) | `600` | `0` | Grid card titles, list tile titles |
| `bodyLg` | `--text-body-lg` | `bodyLarge` | `16px` | `24px` (`1.50`) | `400` | `0` | Long-form descriptions, settings copy |
| `bodyMd` | `--text-body-md` | `bodyMedium` | `14px` | `20px` (`1.43`) | `400` | `0` | Default UI body text, list subtitles |
| `bodySm` | `--text-body-sm` | `bodySmall` | `13px` | `18px` (`1.38`) | `400` | `0.005em` | Metadata (channel, views, dates) — **min body size** |
| `labelLg` | `--text-label-lg` | `labelLarge` | `14px` | `20px` (`1.43`) | `600` | `0.01em` | Buttons, tabs, action links |
| `labelMd` | `--text-label-md` | `labelMedium` | `12px` | `16px` (`1.33`) | `500` | `0.02em` | Filter chips, nav rail labels, timestamps |
| `labelSm` | `--text-label-sm` | `labelSmall` | `11px` | `14px` (`1.27`) | `600` | `0.03em` | Badges, duration pills, bottom nav labels |

#### C. Reader Typography Contract
- **Font Size:** `14px` – `28px` (default `17px`, step `1px`).
- **Line Height:** Compact `1.4`, Standard `1.65` *(default)*, Relaxed `1.95` (continuous `1.3–2.2`).
- **Letter Spacing:** Tight `-0.02em`, Normal `0em` *(default)*, Wide `0.04em`.
- **Measure:** `60ch–75ch` (`max-width: 720px` single-column; `1080px` multi-column spread).

---

### 3.4 Spacing & Density Scale

Strict **4px/dp base grid**:

| Token | CSS Variable | Flutter (`AppDimens.*`) | Value | Primary Usage |
|---|---|---|---|---|
| `space.0` | `--space-0` | `space0` | `0` | Flush edges |
| `space.0.5` | `--space-0-5` | `xxs` | `2` | Micro icon/badge nudge |
| `space.1` | `--space-1` | `xs` | `4` | Tight inline gap, badge padding |
| `space.2` | `--space-2` | `sm` | `8` | Button icon gap, compact list gap |
| `space.3` | `--space-3` | `md` | `12` | Card internal gap, compact grid gutter |
| `space.4` | `--space-4` | `lg` | `16` | Compact page padding, card padding, medium+ grid gutter |
| `space.5` | `--space-5` | `lgPlus` | `20` | Sheet/dialog body padding |
| `space.6` | `--space-6` | `xl` | `24` | Medium/expanded page padding, section spacing |
| `space.8` | `--space-8` | `xxl` | `32` | Major group separation, empty-state padding |
| `space.10` | `--space-10` | `xxxl` | `40` | Hero vertical padding |
| `space.12` | `--space-12` | `space12` | `48` | Large empty-state / onboarding rhythm |

---

### 3.5 Sizing, Touch Targets & Aspect Ratios

| Category | Token | Value | Notes |
|---|---|---|---|
| **Touch Target (Mobile / Coarse)** | `--touch-min` / `minTouchTarget` | `48px` / `48dp` | Mandatory on Flutter & `@media (pointer: coarse)` |
| **Pointer Target (Desktop Fine)** | `--touch-desktop` | `40px` | Desktop icon buttons; compact chips `32px` |
| **Control Heights** | `--control-sm` / `md` / `lg` | `32` / `40` / `48px` | Buttons, inputs, search bars, segmented controls |
| **Icon Sizes** | `--icon-xs` / `sm` / `md` / `lg` / `xl` / `xxl` | `14` / `16` / `20` / `24` / `32` / `48px` | Default UI icon `20px`; nav/topbar `24px` |
| **Avatar Sizes** | `--avatar-xs` / `sm` / `md` / `lg` / `xl` | `24` / `32` / `40` / `56` / `80px` | Video card avatar `36px` (or `sm: 32px` compact) |
| **Shell Dimensions** | `--topbar-height` | `56px` | Sticky header / `AppBar` |
| | `--bottom-nav-height` | `64px` | `+ env(safe-area-inset-bottom)` |
| | `--rail-width` / `--sidebar-width` | `76px` / `240px` | Left rail / expanded sidebar & overlay drawer |
| **Aspect Ratios** | `--ratio-video` / `short` / `book` / `audio` / `banner` | `16/9` · `9/16` · `2/3` · `1/1` · `4/1` | Enforced via `AspectRatio` / `aspect-ratio` |

---

### 3.6 Border Radius & Border Widths

| Token | CSS Variable | Flutter (`AppDimens.*`) | Value | Usage |
|---|---|---|---|---|
| `radius.none` | `--radius-none` | `radiusNone` | `0` | Full-bleed players, dividers |
| `radius.xs` | `--radius-xs` | `radiusXs` | `4px` | Badges, duration pills, progress bars, drag handle |
| `radius.sm` | `--radius-sm` | `radiusSm` | `8px` | Inputs, menu items, compact thumbs |
| `radius.md` | `--radius-md` | `radiusMd` | `12px` | Video thumbs, book covers, buttons, banners, popovers |
| `radius.lg` | `--radius-lg` | `radiusLg` | `16px` | Cards, dialogs, floating bars, mini-players |
| `radius.xl` | `--radius-xl` | `radiusXl` | `24px` | Bottom sheets (`AdaptiveSheetFrame`), centered modals |
| `radius.pill` | `--radius-pill` | `radiusPill` | `9999px` | Chips, pills, search bars, avatars, circular buttons |

- `--border-hairline`: `1px` · `--border-focus`: `2px` · `--border-accent-bar`: `3px`

---

### 3.7 Elevation, Shadows & Glassmorphism

| Level | CSS Variable | Flutter `AppElevation` | Light Shadow | Dark / AMOLED Shadow | Usage |
|---|---|---|---|---|---|
| `level0` | `--shadow-0` | `none` | `none` | `none` | Default cards, list tiles |
| `level1` | `--shadow-1` | `sm` | `0 2px 8px rgba(15, 23, 42, 0.08)` | `0 2px 10px rgba(0, 0, 0, 0.32)` | Book covers, floating reader pills |
| `level2` | `--shadow-2` | `md` | `0 8px 24px rgba(15, 23, 42, 0.14)` | `0 8px 24px rgba(0, 0, 0, 0.45)` | Dropdown menus, search suggestions, selection bars |
| `level3` | `--shadow-3` | `lg` | `0 12px 32px rgba(15, 23, 42, 0.18)` | `0 12px 32px rgba(0, 0, 0, 0.55)` | Mini-players, typography popovers, drawers |
| `level4` | `--shadow-4` | `xl` | `0 16px 40px rgba(15, 23, 42, 0.22)` | `0 16px 48px rgba(0, 0, 0, 0.68)` | Modals, dialogs, bottom sheets |

**Glassmorphism (`surface='glass'` opt-in, e.g., `GlassDialogFrame` & Floating Bars):** `--blur-sm: 8px`, `--blur-md: 16px` (`BackdropFilter(sigmaX: 16, sigmaY: 16)`), surface alpha Light `0.88`, Dark `0.86`, AMOLED `0.90` + `1px solid var(--surface-border)`. Default `AppDialog` and `AppModalSheet` surfaces remain **opaque** (`--surface`) per §5.0.

---

### 3.8 Z-Index & Overlay Stacking Hierarchy

| CSS Variable | Value | Layer | Mobile Back-Handler Equivalent |
|---|---|---|---|
| `--z-base` | `0` | Page content | Route body |
| `--z-sticky` | `20` | Sticky headers, reader/filter bars | `SliverAppBar` |
| `--z-topbar` | `30` | Shell top navigation bar | `AppBar` |
| `--z-sidebar` | `35` | Persistent/inline sidebar | `NavigationRail` |
| `--z-dropdown` | `40` | Card action menus, inline dropdowns | `PopupMenuButton` |
| `--z-mini-player` | `50` | Docked audio & video mini-players | Shell overlay slot |
| `--z-bottom-nav` | `55` | Compact bottom navigation bar | `NavigationBar` |
| `--z-drawer-backdrop` | `60` | Medium overlay drawer scrim | Drawer barrier |
| `--z-drawer` | `65` | Medium overlay navigation drawer | `Drawer` |
| `--z-popover` | `70` | Search dropdown, typography popover, selection bar | `OverlayEntry` |
| `--z-modal-backdrop` | `80` | Sheet & dialog backdrop | Modal barrier |
| `--z-modal` | `85` | Bottom sheets, centered modals, dialogs | `showAdaptiveBottomSheet` / `showDialog` |
| `--z-toast` | `90` | Snackbars & toasts | `ScaffoldMessenger` |
| `--z-tooltip` | `100` | Hover tooltips | `Tooltip` |

---

### 3.9 Opacity & Interactive State Layers

| State | Token | Value |
|---|---|---|
| Hover | `--state-hover` | `0.08` |
| Focus | `--state-focus` | `0.12` |
| Pressed / Active | `--state-pressed` | `0.12` |
| Dragged | `--state-dragged` | `0.16` |
| Disabled Container | `--opacity-disabled-bg` | `0.12` |
| Disabled Content | `--opacity-disabled-fg` | `0.38` |

---

### 3.10 Motion, Transitions & Reduced Motion

| Token | CSS Variable | Flutter `AppMotion` | Duration | Easing / Curve | Usage |
|---|---|---|---|---|---|
| `instant` | `--dur-instant` | `instant` | `80ms` | `ease-out` | Micro icon/color flips |
| `fast` | `--dur-fast` | `fast` | `140ms` | `cubic-bezier(0.2, 0, 0, 1)` | Hover, chips, buttons, nav links |
| `normal` | `--dur-normal` | `normal` | `220ms` | `cubic-bezier(0.2, 0, 0, 1)` | Card zoom, theme swap, tab indicator |
| `sheetExit` | `--dur-sheet-exit` | `sheetExit` | `240ms` | `cubic-bezier(0.4, 0, 1, 1)` | Sheet/modal dismissal |
| `emphasis` | `--dur-emphasis` | `emphasis` | `280ms` | `cubic-bezier(0.2, 0, 0, 1)` | Drawer slide, bottom bar hide/show |
| `sheetEnter` | `--dur-sheet-enter` | `sheetEnter` | `320ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Sheet/modal entry |
| `shimmer` | `--dur-shimmer` | `shimmer` | `1300ms` | `linear` (infinite) | Skeleton shimmer sweep |

**Reduced Motion:** Web enforces `@media (prefers-reduced-motion: reduce)` globally in `tokens.css`; Flutter checks `MediaQuery.disableAnimationsOf(context)` and collapses durations to `Duration.zero`.

---

### 3.11 Iconography

- **Family:** **Material Symbols Rounded** on Web (`opsz 24, wght 400, GRAD 0`), **Material Icons Rounded (`Icons.*_rounded`)** on Flutter.
- **State Rule:** Inactive = `FILL 0` (outlined rounded), Active/Selected = `FILL 1` (filled rounded) + `var(--accent)` / `context.primary`.

---

## 4. Responsive Layout, Shell & Platform Chrome

### 4.1 Breakpoint Contract

| Screen Class | Width Range | Navigation Shell | Content Side Padding |
|---|---|---|---|
| `compact` | `< 600px` | Bottom `NavigationBar` (`64px`) | `16px` (`--space-4`) |
| `medium` | `600px – 839px` | Left `NavigationRail` (`76px`) + overlay Drawer (`240px`) + TopBar (`56px`) | `24px` (`--space-6`) |
| `expanded` | `>= 840px` | Left collapsible Sidebar (`76px` <-> `240px`) + TopBar (`56px`) | `24px` (`--space-6`) |

- **Narrow Action Collapse:** `< 360px` (`needsCollapsedActions`) collapses trailing `AppTopBar` actions into an overflow menu.

### 4.2 Content Width Containers (`AppMaxWidthBox`)

| Variant | Max Width | Usage |
|---|---|---|
| `dialog` | `440px` | `AppDialog` confirmations/prompts |
| `sheet` | `640px` | `AppModalSheet` on `medium`+ |
| `reading` | `720px` | Single-column scripture/book/words reading, onboarding |
| `standard` *(default)* | `1080px` | Feed, search, history, profile, library, channels, bible manager |
| `player` | `1280px` | Watch video screen (`minmax(0, 1fr)` player + `360px` sidebar on `medium`+) |
| `ultra` | `1600px` | Multi-column study spreads, admin tables |

### 4.3 Unified Responsive Grid Extents (`AppResponsiveGrid`)

| Surface | Compact (`< 600`) | Medium / Expanded Min Tile Width | Grid Gap |
|---|---|---|---|
| Video Feed / History / Watch Later | `1` col | `320px` | `16px` |
| Shorts Grid | `>= 150px` | `150px` | `12px` |
| Books Catalog | `>= 150px` | `150px` | `16px` |
| Audio Series Grid | `>= 170px` | `170px` | `16px` |
| Channels / Articles Grid | `1` col | `300px` | `16px` |
| Bible Manager Catalog | `1` col | `340px` | `16px` |

### 4.4 Root Navigation & Universal Back

- **Primary Compact Tabs (5–6 max):** Videos (`/feed`), Shorts (`/shorts`), Bible (`/bible`), Library (`/library`), Words (`/words`), You (`/profile`). Secondary destinations (Audio, Channels, Downloads, Watch Plans, Settings) live inside Library/You on `compact` and in grouped Sidebar sections on `medium`/`expanded`.
- **No On-Screen Back Arrows (Mobile):** All Flutter `AppBar`s set `automaticallyImplyLeading: false`; `ShellBackHandler` resolves overlays -> media overrides -> pushed routes -> subpage fallbacks -> tab history -> double-tap exit.

### 4.5 Platform Chrome: System Bars, Safe Areas, Scrollbars & Browser Baseline

- **Mobile System Bars (`SystemUiOverlayStyle`):** Enable Android edge-to-edge (`SystemUiMode.edgeToEdge`) with transparent status and navigation bars. `ThemeService` syncs icon brightness automatically:
  - Light theme -> `Brightness.dark` status/nav bar icons.
  - Dark Slate, AMOLED, & Fullscreen Immersive Media -> `Brightness.light` icons.
  - All screens respect `SafeArea` (top for notch/cutout; bottom handled by `AppBottomNav` / `AdaptiveSheetFrame`).
- **Web Scrollbars & Overscroll:**
  - Global thin themed scrollbars in `styles/utilities.css`: `scrollbar-width: thin; scrollbar-color: var(--surface-border-strong) transparent;`.
  - Scrollable overlays (`AppModalSheet`, `AppDialog`, medium overlay drawer, Bible/Book sidebars) **must** set `overscroll-behavior: contain` to prevent background page scroll bleed.
- **Web Browser Baseline:** Chrome/Edge 111+, Safari 16.2+, Firefox 113+ (required for CSS `color-mix(in srgb, ...)` and `dvh` viewport units).

---

## 5. UI Component Library Specification (59 Components)

Every component defines a **single cross-platform API**:
- **Flutter:** `lib/shared/ui/<group>/app_<name>.dart` (`class App<Name>`) or standard Material 3 widgets themed via `ThemeService` + `AppTokens`
- **Angular:** `src/app/shared/ui/<group>/ca-<name>.component.ts` (`selector: 'ca-<name>'`, standalone, signals `input()` / `output()`)

### 5.0 Cross-Platform Material 3 Parity Contract (Normative — v1.3)

Both `apps/mobile` (Flutter M3) and `apps/web` (Angular `ca-*`) **must** match the canonical defaults below (mirrored in `packages/design-tokens/tokens.json → componentDefaults`) so widgets look identical on Android and Web:

| Widget | Canonical Default Shape & Anatomy | Default Fill / Surface | Opt-In Exceptions |
|---|---|---|---|
| **Button** (`FilledButton` / `ca-button`) | Pill / stadium (`--radius-pill`), heights `32 / 40 / 48px` (`sm / md / lg`) | Filled: `accentText` bg + `onAccent` fg | Rounded rectangle only when explicitly requested (`rounded` mode) |
| **Chip** (`AppChoiceChip` / `ca-chip`) | Pill / stadium (`--radius-pill`), `32px` (`sm`) / `36px` (`md`) | Selected: **solid `accentText` fill** + `onAccent` fg + checkmark | Tinted-outline style only when `selectionColor` / `outlined` variant is explicitly passed |
| **Switch** (`Switch` / `ca-switch`) | M3 track `52×32px`, `2px` border when unchecked, thumb `16px` unchecked → `24px` checked | Active track: `accentText` / `accent`; unchecked: `surfaceVariant` | `48×48px` hit target on mobile / coarse pointers |
| **Checkbox & Radio** (`ca-checkbox`, `ca-radio`) | `18px` visual box/circle inside `40px` desktop / `48px` coarse state-layer halo | Active fill/dot: `accentText` / `accent` | — |
| **Text Field** (`TextField` / `ca-text-field`) | **Outlined** with floating/resting label transition by default | `surface` / `surfaceVariant` per M3 spec | Static label-above-box only via explicit dense-form variant |
| **Dialog** (`AlertDialog` / `ca-dialog`) | Max width `440px`, radius `24px`, centered | **Opaque `surface`** (matching Flutter `AlertDialog`) | Glassmorphism (`blur(16px)`) **only** when `[surface]="'glass'"` (matching `GlassDialogFrame`) |
| **Modal Sheet** (`showModalBottomSheet` / `ca-modal-sheet`) | Top radius `24px`, drag handle `32×4px`, max width `640px` centered on `medium`+ | **Opaque `surface`** on all breakpoints | Glassmorphism **only** when `[surface]="'glass'"` |
| **Interaction States** | Material 3 state layers: hover `8%`, focus `12%`, pressed `12%`, disabled `12% / 38%` | Uses `currentColor` overlay (`color-mix`) | Respects `prefers-reduced-motion` |

**Platform-Specific & Extra Components Rule:**
Either platform may introduce extra components that the other platform does not need (for example, `ca-data-table` / `reader-columns-toggle` on Web, or `double_tap_dictionary_area` / `floating_selection_bar` on Mobile) **provided** they are built strictly from the shared design tokens (`packages/design-tokens/tokens.json`), canonical typography/spacing/radius scales, and existing base primitives so they retain the exact same visual language.

> **Full Per-Component Specs (Functional, UI/UX, Anatomy, States, Behavior & Accessibility):**
> - [01 — Core Primitives (1–10)](./design-system/components/01-primitives.md)
> - [02 — Form & Input Controls (11–21)](./design-system/components/02-forms-and-inputs.md)
> - [03 — Layout, Navigation & Disclosure (22–30)](./design-system/components/03-layout-and-navigation.md)
> - [04 — Overlays, Modals & Feedback (31–41)](./design-system/components/04-overlays-and-feedback.md)
> - [05 — Data Display & Media Cards (42–50)](./design-system/components/05-data-and-media-cards.md)
> - [06 — Media Players & Reader/Study Components (51–59)](./design-system/components/06-players-and-readers.md)

The subsections below provide a quick summary index; the linked files above are the authoritative component-level implementation contracts.

---

### 5.1 Core Primitives

#### 1. `AppButton` (`ca-button`)
- **Variants:** `filled` *(default)* | `tonal` | `outlined` | `ghost` | `danger`
- **Sizes & Anatomy:**
  | Size | Min Height | Padding Inline | Font Role | Icon Size | Icon Gap | Radius (default / rounded) |
  |---|---|---|---|---|---|---|
  | `sm` | `32px` | `12px` (`--space-3`) | `labelMd` (`12px`) | `16px` | `6px` | `--radius-pill` / `--radius-sm` |
  | `md` *(default)* | `40px` | `16px` (`--space-4`) | `labelLg` (`14px`) | `18px` | `8px` | `--radius-pill` / `--radius-md` |
  | `lg` | `48px` | `20px` (`--space-5`) | `labelLg` (`14px`) | `20px` | `8px` | `--radius-pill` / `--radius-md` |
- **API:** `variant`, `size`, `label` (or projected content), `leadingIcon?`, `trailingIcon?`, `loading: bool = false`, `disabled: bool = false`, `fullWidth: bool = false`, `pill: bool = true`, `pressed` / `(clicked)` event.
- **States:**
  - `filled`: bg `--accent-text`, fg `--on-accent`; hover/active M3 state layers (`8%` / `12%`).
  - `tonal`: bg `--accent-soft`, fg `--accent`; hover +`--state-hover`.
  - `outlined`: bg transparent, border `1px solid --surface-border-strong`, fg `--on-surface`; hover bg `--surface-variant`.
  - `ghost`: bg transparent, fg `--on-surface` (or `--accent` when `tone="accent"`); hover bg `--surface-variant`.
  - `danger`: bg `--error`, fg `--on-error` (or outlined/tonal danger via `--error-soft` + `--error`).
  - `loading`: replaces icon/hides label while preserving button width, shows `AppProgress(circular, sm)`, blocks clicks (`aria-busy="true"`).
  - `disabled`: container opacity `0.12` (filled) / border `--surface-border`, fg `--on-surface-disabled`.

#### 2. `AppIconButton` (`app-icon-button`)
- **Variants:** `standard` *(default)* | `tonal` | `filled` | `immersive`
- **Sizes:** `sm` (`36px` visual / `44px` hit on touch, icon `18px`), `md` (`40px` desktop / `48dp` mobile, icon `22px`), `lg` (`48px`, icon `24px`).
- **API:** `icon`, `label` *(required for a11y tooltip / `aria-label`)*, `variant`, `size`, `filledIcon: bool = false`, `badgeCount?: int`, `badgeDot: bool = false`, `disabled: bool = false`, `(clicked)`.
- **Tokens:** Circular (`--radius-pill`). `immersive` uses `--chrome-fill` bg and `--chrome-fg` icon.

#### 3. `AppFab` (`app-fab`)
- **Use:** Primary floating action (e.g., `FloatingFeedbackButton`, create short/note).
- **Variants:** `regular` (`56×56px`, `--radius-lg`, `24px` icon) | `small` (`40×40px`, `--radius-md`, `20px` icon) | `extended` (`48px` height, `16px` inline padding, icon + `labelLg`).
- **API:** `icon`, `label?`, `variant`, `tone: 'accent' | 'surface' = 'accent'`, `(clicked)`.
- **Tokens & Docking:** `--shadow-3`, `--z-mini-player`. Automatically clears `AppBottomNav` + `AppMiniPlayer` + `16px` margin (`24px` on `medium`+).

#### 4. `AppChip` (`ca-chip`)
- **Variants:** `filter` | `choice` | `action` | `input`
- **Sizes:** `sm` (`32px` height, `12px` inline padding, `labelMd`), `md` (`36px` height, `14px` inline padding, `labelLg`).
- **API:** `label`, `variant`, `size`, `selected: bool = false`, `leadingIcon?`, `removable: bool = false`, `disabled: bool = false`, `(clicked)`, `(removed)`.
- **Tokens:** `--radius-pill`, default bg `--surface-variant`, border `1px solid --surface-border`, fg `--on-surface`. Selected (default M3 filled): bg `--accent-text`, border `1px solid --accent-text`, fg `--on-accent` (tinted outline via opt-in `selectionColor`).

#### 5. `AppBadge` (`app-badge`)
- **Variants:** `neutral` | `accent` | `success` | `warning` | `error` | `live` | `duration`
- **Sizes:** `sm` (`18px` min-height, `6px` inline padding, `labelSm`), `md` (`22px` min-height, `8px` inline padding, `labelMd`).
- **API:** `label`, `variant`, `size`, `leadingDot: bool = false`, `icon?`.
- **Tokens:** `duration`: bg `rgba(0,0,0,0.78)`, fg `--on-scrim`, `--radius-xs`. `live`: bg `--error`, fg `--on-error`, uppercase `LIVE`, `--radius-xs`. Status variants: `<role>-soft` bg + `<role>` fg, `--radius-pill`.

#### 6. `AppAvatar` (`app-avatar`)
- **Sizes:** `xs(24)`, `sm(32)`, `md(40)`, `lg(56)`, `xl(80)` (plus `card(36)` alias for video cards).
- **API:** `imageUrl?`, `name` *(for initials + `alt`)*, `size`, `ring: 'none' | 'accent' | 'live' = 'none'`, `clickable: bool = false`.
- **Tokens:** `--radius-pill`. Fallback: `--accent-soft` bg, `--accent` bold initial (first grapheme cluster, safe for Indic scripts).

#### 7. `AppImage` (`app-image`)
- **Use:** All remote thumbnails, book covers, audio artwork, and channel banners.
- **API:** `src`, `alt`, `aspectRatio?` (e.g., `16/9`, `2/3`, `1/1`), `fit: 'cover' | 'contain' = 'cover'`, `radius: RadiusToken = 'md'`, `fallbackIcon?`, `lazy: bool = true`.
- **Behavior:** Reserves exact aspect ratio to prevent CLS; displays `AppSkeleton(rect)` while loading; fades in over `--dur-fast` (`140ms`); falls back to `--surface-variant` + muted icon on load error; honors CDN `?rv=` revision query via `GitHubDataService`.

#### 8. `AppCard` (`app-card`)
- **Variants:** `outlined` *(default)* | `tonal` | `elevated`
- **Padding:** `none(0)` | `sm(12)` | `md(16)` | `lg(20)`
- **API:** `variant`, `padding`, `interactive: bool = false`, `selected: bool = false`, `(clicked)`.
- **Tokens:** Radius `--radius-lg` (`16px`). `outlined`: bg `--surface`, border `1px solid --surface-border`, `--shadow-0`. `tonal`: bg `--surface-variant`, no border. `elevated`: bg `--surface-elevated`, `--shadow-1`. `interactive` adds hover `--surface-hover` + `:focus-visible` ring.

#### 9. `AppDivider` (`app-divider`)
- **API:** `orientation: 'horizontal' | 'vertical' = 'horizontal'`, `insetStart: num = 0`, `insetEnd: num = 0`, `label?` *(centered text divider)*.
- **Tokens:** `1px` thickness, `--surface-border`.

#### 10. `AppListTile` (`app-list-tile`)
- **Use:** Settings rows, menu items, download rows, watch plans, channel/bible list items.
- **Anatomy:** Min-height `52px` (`48px` dense), padding `12px 16px`, gap `12px`. Slots: `leading` (icon/avatar), `title` (`titleSm`/`bodyMd`), `subtitle?` (`bodySm` muted, max 2 lines), `trailing` (chevron, switch, badge, icon button).
- **API:** `title`, `subtitle?`, `dense: bool = false`, `selected: bool = false`, `disabled: bool = false`, `showDivider: bool = false`, `(clicked)`.
- **States:** Hover `--surface-hover`; selected `--accent-soft` + `--accent` title/icon.

---

### 5.2 Form & Input Controls

> **Form Layout & Validation Rules:** Stack fields with `16px` (`--space-4`) vertical gap; mark required labels with `*` (`--error`); validate on blur (then re-validate on change while invalid) and on submit; inside `AppModalSheet`, pin submit/cancel actions to the sticky `footer` slot so they stay reachable when the keyboard opens.

#### 11. `AppTextField` (`app-text-field`)
- **Variants:** `singleline` *(default)* | `multiline` (auto-grow `minLines`..`maxLines`)
- **Sizes:** `md` (`40px` min-height web / `48dp` mobile), `lg` (`48px`).
- **API:** `label?`, `required: bool = false`, `placeholder?`, `value`, `type: 'text' | 'email' | 'password' | 'search' | 'number'`, `helperText?`, `errorText?`, `leadingIcon?`, `trailingIcon?`, `clearable: bool = false`, `maxLength?: int`, `disabled: bool = false`, `readOnly: bool = false`, `(valueChange)`, `(submitted)`.
- **Tokens:** Label `labelMd` (`--on-surface`), input bg `--surface-variant`, border `1px solid --surface-border`, radius `--radius-sm` (`8px`), text `bodyMd`. Focus: `2px solid --accent`, bg `--surface`. Error: `2px solid --error` + `error_outline` icon + `--error` helper (`role="alert"`).

#### 12. `AppSearchBar` (`app-search-bar`)
- **Variants:** `topbar` (`max-width: 580px`, `40px` height), `inline` (full-width, `44px` height).
- **API:** `placeholder`, `value`, `suggestions: SearchSuggestion[]`, `loading: bool`, `autofocus: bool`, `(valueChange)`, `(submitted)`, `(suggestionSelected)`, `(cleared)`.
- **Tokens:** `--radius-pill`, bg `--surface-variant`, border `1px solid --surface-border`, leading search icon, trailing clear `AppIconButton(sm)`. Dropdown: `--z-popover`, `--shadow-2`, `--radius-md`, `1px solid --surface-border`. Keyboard: `ArrowDown`/`ArrowUp`/`Enter`/`Escape`.

#### 13. `AppSelect` (`app-select`)
- **API:** `label?`, `placeholder`, `options: SelectOption<T>[]`, `value: T | T[]`, `multiple: bool = false`, `searchable: bool = false`, `errorText?`, `disabled: bool = false`, `(valueChange)`.
- **Adaptive Behavior:** Opens `AppPopover` menu on `medium`/`expanded`; opens `AppModalSheet` on `compact`.

#### 14. `AppSwitch` (`app-switch`), 15. `AppCheckbox` (`app-checkbox`), 16. `AppRadio` (`app-radio`)
- **API:** `label`, `description?`, `checked` / `value`, `indeterminate: bool` (checkbox), `disabled: bool = false`, `(changed)`.
- **Tokens:** Track/box active fill `--accent`, checkmark/thumb `--on-accent`, inactive border `2px solid --surface-border-strong`. Full `48dp` touch target on mobile; accessible `<label>` hit area on web.

#### 17. `AppSlider` & `AppStepperSlider` (`app-slider`)
- **API:** `min`, `max`, `step`, `value`, `showStepper: bool = false` (`-` / `+` `AppIconButton`s), `valueLabel?: (v) => string`, `disabled: bool = false`, `(valueChange)`, `(changeEnd)`.
- **Tokens:** Track height `4px` (`--radius-pill`), active `--accent`, inactive `--surface-border`, thumb `18px` (`--accent`, `2px` `--surface` ring, `--shadow-1`).

#### 18. `AppSegmentedControl` (`app-segmented-control`)
- **API:** `segments: { value, label?, icon?, ariaLabel }[]` (2–4 items), `value`, `size: 'sm' | 'md'`, `fullWidth: bool = false`, `(valueChange)`.
- **Tokens:** Container bg `--surface-variant`, padding `3px`, radius `--radius-md`, border `1px solid --surface-border`. Active segment: bg `--surface`, fg `--on-surface`, `--shadow-1`, radius `calc(--radius-md - 2px)`.

#### 19. `AppLanguageDropdown` & 20. `AppBibleVersionPill`
- Composed strictly from `AppChip` / `AppButton(tonal)` + `AppModalSheet` + `AppSearchBar` + `AppListTile` (zero custom modal CSS).

#### 21. `AppGoogleSignInButton` (`app-google-sign-in-button`)
- **Use:** Authentication entry points (Profile, Onboarding, Sync prompt).
- **Brand Compliance:** Must adhere to Google Identity Branding Guidelines (official 4-color `G` mark, `Roboto Medium 14px`, Light `#FFFFFF` bg with `#747775` border / Dark `#131314` bg with `#8E918F` border, `40px`/`48dp` height, `--radius-pill`) rather than generic `AppButton(filled)`.

---

### 5.3 Layout, Navigation & Disclosure

#### 22. `AppShell` (`ResponsiveScaffold` / `app-main-shell`)
- **Slots:** `topbarStart`, `topbarCenter` (default `AppSearchBar`), `topbarEnd`, `body`, `miniPlayer`, `floatingAction`.
- **Behavior:** Switches automatically between `compact` bottom bar, `medium` rail + overlay drawer, and `expanded` collapsible sidebar using `ScreenClass`. Applies bottom inset automatically when `AppBottomNav` or `AppMiniPlayer` is visible.

#### 23. `AppTopBar` (`app-top-bar`)
- **Anatomy:** Height `56px`, bg `--surface` (light) / `--bg` (dark), bottom `1px solid --surface-border`, inline padding `16px` (`compact`) / `24px` (`medium`+).
- **API:** `title`, `subtitle?`, `actions: TopBarAction[]`, `pinned: bool = true`, `transparent: bool = false`.
- **Rules:** Mobile enforces `automaticallyImplyLeading: false` (flush-left title). At `< 360px`, trailing actions beyond 1 collapse into an `AppPopover` overflow menu (`more_vert`).

#### 24. `AppBottomNav` (`app-bottom-nav`)
- **Anatomy:** Height `64px + safe-area-inset-bottom`, bg `--surface`, top `1px solid --surface-border`, `--z-bottom-nav`. Max **6 destinations** (no horizontal scrolling). Active item shows `48×28px` pill Web / M3 `StadiumBorder` pill Flutter (`--accent-soft`), filled `24px` icon (`--accent-text`), `labelSm` (`--accent-text`).

#### 25. `AppNavRail` & `AppSidebar` (`app-nav-rail`)
- **Collapsed (`76px`):** Vertical icon stack, `56×32px` active pill (`--accent-soft`), `labelSm` below icon, `1px` right `--surface-border`.
- **Expanded (`240px`):** Grouped sections (`Primary`, `Library & Study`, `You`, optional `Admin`) separated by `AppDivider`, `40px` tall rows (`--radius-md`), `12px` icon-label gap.

#### 26. `AppTabs` (`app-tabs`)
- **Variants:** `underline` *(default — `2px` `--accent` bottom bar)* | `pill` (`--accent-soft` fill).
- **API:** `tabs: { id, label, icon?, badge? }[]`, `activeId`, `scrollable: bool = true`, `(tabChange)`. Keyboard `ArrowLeft`/`ArrowRight`/`Home`/`End`.

#### 27. `AppSectionHeader` (`app-section-header`)
- **API:** `title`, `subtitle?`, `actionLabel?`, `actionIcon?`, `(actionClick)`.
- **Layout:** `Row` with `Expanded` title column + shrink-wrapped ghost `AppButton(sm)` — never overflows at `320px`.

#### 28. `AppAccordion` (`app-accordion`)
- **Use:** Expandable video description, book TOC sections, Bible study concepts, FAQ/settings groups.
- **API:** `title`, `subtitle?`, `expanded: bool`, `variant: 'card' | 'flush'`, `(expandedChange)`. Animated chevron rotation (`--dur-fast`) + smooth height reveal (`--dur-normal`).

#### 29. `AppMaxWidthBox` & 30. `AppResponsiveGrid`
- **`AppMaxWidthBox`:** `variant: 'standard'(1080) | 'reading'(720) | 'player'(1280) | 'ultra'(1600)`, `padded: bool = true` (`16px` compact / `24px` medium+).
- **`AppResponsiveGrid`:** `minTileWidth` (from `GridExtents` enum), `gap` (`12px` or `16px`), `compactSingleColumn: bool`. Never accepts a raw `crossAxisCount`.

---

### 5.4 Overlays, Modals & Feedback

#### 31. `AppModalSheet` (`AdaptiveSheetFrame` / `app-modal-sheet`)
- **Adaptive Behavior:**
  - `compact`: Bottom sheet, top corners `--radius-xl` (`24px`), `32×4px` centered drag handle (`--surface-border-strong`), max-height `88dvh`, opaque `--surface` default (`glass` opt-in frosted `--blur-md`), keyboard-aware bottom padding.
  - `medium`/`expanded`: Centered modal dialog, `max-width: 640px`, `max-height: 85dvh`, `--radius-xl` all 4 corners, drag handle hidden, `--shadow-4`, backdrop `--barrier`.
- **API:** `open: bool`, `title?`, `subtitle?`, `showHandle: bool = true`, `showCloseButton: bool` (default `true` on `medium`+), `dismissible: bool = true`, `headerActions` slot, `footer` slot, `(closed)`. Body is always internally scrollable with `overscroll-behavior: contain`.

#### 32. `AppDialog` (`app-dialog`)
- **Use:** Confirmations, destructive warnings, single-field prompts.
- **Anatomy:** Centered `max-width: 440px`, `--radius-xl` (`24px`), `--shadow-4`, padding `24px`, `titleMd` title, scrollable `bodyMd` content, right-aligned action row (`AppButton(ghost)` cancel + `AppButton(filled|danger)` confirm). Opaque `--surface` default (`glass` opt-in).
- **API:** `open`, `title`, `message?`, `confirmLabel`, `cancelLabel`, `tone: 'default' | 'danger'`, `loading: bool`, `(confirmed)`, `(cancelled)`.

#### 33. `AppPopover` & `AppMenu` (`app-popover`, `app-menu`)
- **Anatomy:** Anchored container (`--z-popover` / `--z-dropdown`), bg `--surface-elevated`, border `1px solid --surface-border`, `--radius-md`, `--shadow-2`, padding `6px`. Menu items: `36px` desktop / `44px` mobile height, `--radius-sm`, leading `18px` icon, `bodyMd` label, optional destructive `--error` tone. Auto-flips on viewport edges; closes on `Escape` or outside click.

#### 34. `AppTooltip` (`app-tooltip`)
- **Web Desktop & Mobile Long-Press:** `--z-tooltip`, bg `--on-surface` (inverted) or `#0F172A` with `--on-scrim` text, `labelMd`, padding `6px 10px`, `--radius-sm`, `400ms` hover delay.

#### 35. `AppToast` (`app-toast` + `ToastService`)
- **Anatomy:** `--z-toast`, max-width `420px`, `--radius-md`, `--shadow-3`, padding `12px 16px`, leading status icon (`20px`), `bodyMd` message, optional single `AppButton(ghost, sm)` ("Undo" / "Retry"), close icon.
- **Variants:** `neutral` | `success` | `warning` | `error`.
- **Placement:** Bottom-center (`compact`), bottom-end (`medium`+), automatically offset above `AppBottomNav` + `AppMiniPlayer`. Auto-dismiss `4000ms` (paused on hover/focus).

#### 36. `AppBanner` (`app-banner`)
- **Use:** Persistent inline/top notices (offline mode, app update available, sync error, audio player error) — distinct from transient `AppToast`.
- **Variants:** `info` | `success` | `warning` | `error`.
- **Tokens:** Bg `<role>-soft`, border `1px solid <role>` @ `30%` alpha, `--radius-md`, padding `12px 16px`, leading icon + `bodyMd` message + optional action button & dismiss button.

#### 37. `AppEmptyState` (`app-empty-state`)
- **Anatomy:** Centered vertical stack (`max-width: 360px`, padding `32px 16px`): `64px` `--surface-variant` circle with `32px` `--on-surface-muted` icon, `titleMd` title, `bodyMd` muted description, optional primary `AppButton(filled)`.

#### 38. `AppErrorState` (`app-error-state`)
- **Variants:** `full` (centered stack like `AppEmptyState` with `--error` icon + "Retry" `AppButton(tonal)`), `inline` (renders `AppBanner(error)` with Retry action).

#### 39. `AppSkeleton` (`app-skeleton`)
- **Presets:** `rect` | `circle` | `text` (multi-line with last line `65%` width) | `videoCard` | `bookCard` | `listTile`.
- **Tokens:** Base `--surface-variant`, highlight `--skeleton-highlight`, `1300ms` linear shimmer (static `--surface-variant` under `prefers-reduced-motion`). Sets `aria-hidden="true"`.

#### 40. `AppProgress` (`app-progress`)
- **Variants:** `linear` (`3px` or `4px` height, `--radius-pill`, track `--surface-border`, fill `--accent`, determinate `0..1` or indeterminate) and `circular` (`sm: 16px`, `md: 24px`, `lg: 36px`).

#### 41. `AppDownloadButton` (`app-download-button`)
- **Use:** Unified offline download control across Books, Audio tracks/series, Bible versions, and Study SQLite packs.
- **States:** `idle` (outlined `download` icon) -> `downloading(progress: 0..1)` (determinate circular progress ring around stop/cancel icon) -> `downloaded` (`check_circle` in `--success`, tap opens delete confirmation `AppDialog`) -> `error` (`error_outline` in `--error`, tap retries).
- **API:** `state: 'idle' | 'downloading' | 'downloaded' | 'error'`, `progress?: num`, `sizeLabel?` (e.g. `"4.2 MB"`), `(download)`, `(cancel)`, `(remove)`, `(retry)`.

---

### 5.5 Data Display & Pagination

#### 42. `AppDataTable` (`app-data-table`)
- **Use:** Admin users, channel requests, structured management views.
- **Responsive Behavior:** Standard scrollable table (`--surface`, `1px solid --surface-border`, `--radius-lg`, sticky header `--surface-variant`, `48px` row height) on `medium`/`expanded`; automatically switches to a vertical list of `AppCard`s on `compact`.
- **API:** `columns`, `rows`, `sortBy`, `sortDir`, `loading`, `emptyState`, `(sortChange)`, `(rowClick)`.

#### 43. `AppInfiniteScrollFooter` (`app-infinite-scroll-footer`)
- **States:** `loading` (centered `AppProgress(circular, md)`), `error` (inline message + `AppButton(ghost, sm, "Retry")`), `end` (`bodySm` muted end-of-list caption), `idle` (invisible `IntersectionObserver` sentinel).

---

### 5.6 Media & Content Cards

#### 44. `AppVideoCard` (`app-video-card`)
- **Variants:** `grid` *(default on medium+)* | `list` *(default on compact)* | `compactRow` *(search results, watch sidebar recommendations)*.
- **Anatomy:** `AppImage(16/9)` (`--radius-md`, `--scrim` bg, `scale(1.03)` hover zoom on desktop), `AppBadge(duration|live)` bottom-right (`8px` inset), optional `3px` bottom watch-progress bar (`--accent`), `AppAvatar(card)` (`36px`), `titleSm` title (max 2 lines, ellipsis), `bodySm` muted channel + views + date (max 1–2 lines), `AppIconButton(sm, more_vert)` opening `AppMenu` (Watch Later, Share, Channel).

#### 45. `AppShortCard` (`app-short-card`)
- **Anatomy:** `AppImage(9/16)` (`--radius-md`, `--scrim` bg), 5-stop bottom scrim gradient, 2-line `titleSm` (`--on-scrim`), `labelMd` view count (`--on-scrim-muted`).

#### 46. `AppBookCard` (`app-book-card`)
- **Anatomy:** `AppImage(2/3)` (`--radius-md`, `--shadow-1`, deterministic `BookCoverFallbackPalettes` if no image), optional `3px` reading progress bar, `titleSm` title (max 2 lines), `bodySm` muted author (max 1 line).

#### 47. `AppAudioCard` & 48. `AppAudioTrackTile`
- **`AppAudioCard`:** `AppImage(1/1)` (`--radius-md`), `titleSm` series title (2 lines), `bodySm` muted speaker + track count.
- **`AppAudioTrackTile`:** Built on `AppListTile` — leading track index or animated `--accent` playing indicator, title, duration (`labelMd`), trailing `AppDownloadButton`.

#### 49. `AppChannelCard` & `AppChannelFollowTile`
- **`AppChannelCard`:** `AppCard(outlined, interactive)` with `AppAvatar(lg)`, `titleMd` name, `bodySm` subscriber/video count, `AppButton(filled "Subscribe" | tonal "Subscribed")`.
- **`AppChannelFollowTile`:** Compact `AppListTile` variant for onboarding and channel lists.

#### 50. `AppArticleCard` & `AppSongCard`
- Built on `AppCard(outlined, interactive)` with `titleMd` title (2 lines), `bodyMd` muted preview (2–3 lines), and trailing metadata row (`AppChip(sm)` language/topic + read time / song number).

---

### 5.7 Media Players

#### 51. `AppVideoPlayerChrome`
- `compact`: Full-width `16:9` player pinned top, metadata + `AppAccordion` description + related `AppVideoCard(compactRow)` below.
- `medium`/`expanded`: `AppMaxWidthBox(player: 1280px)` 2-column grid (`minmax(0, 1fr)` player + metadata left, `360px` related list right).
- Overlay HUD: `--scrim` @ `0.45` backdrop, `--on-scrim` controls (`48dp` play/pause/seek), `AppSlider` scrubber with `28px` vertical hit area, auto-hide after `3000ms` of inactivity.

#### 52. `AppFullAudioPlayerSheet`
- Built on `AppModalSheet` (expanded full height on `compact`, centered `640px` on `medium`+): `AppImage(1/1)` artwork (`max 320px`, `--radius-lg`, `--shadow-2`), track title/speaker, `AppSlider` scrubber, transport row (`48px` prev/next, `56px` circular filled play/pause), speed/sleep-timer/queue `AppIconButton`s.

#### 53. `AppMiniPlayer`
- **Audio:** Height `64px`, `--z-mini-player`, `--surface`, `1px solid --surface-border`, `--shadow-3`, `2px` top `AppProgress(linear)`, `40px` artwork, title/speaker, play/pause + close `AppIconButton`s. Docks directly above `AppBottomNav` on `compact` and bottom-right (`max-width: 420px`, `--radius-lg`, `16px` inset) on `medium`+.
- **Video PiP (Web):** `320×180px` (`16:9`) floating `--radius-lg`, `--shadow-3`, `--z-mini-player`, bottom-right `16px` inset, hover overlay for play/pause/expand/close.

---

### 5.8 Reader & Study Components

#### 54. `AppReaderSurface`
- Applies `[data-reader-theme]` / `ReaderThemeData` (`auto`, `paper`, `sepia`, `night`) + typography tokens (`fontSize`, `lineHeight`, `letterSpacing`, `fontFamily`) with `180ms` color transition.

#### 55. `AppReaderChrome`
- Auto-hiding top bar (`56px`, chapter/book title + `AppIconButton`s for TOC, Search, Bookmarks, Appearance) and bottom progress footer (`max-width: 720px`, page/chapter indicator + `AppProgress(linear)`).

#### 56. `AppReaderAppearanceSheet`
- Built on `AppModalSheet`: 4 paper theme swatch cards (`auto`/`paper`/`sepia`/`night`), `AppStepperSlider` for font size (`14–28px`), `AppSegmentedControl` for line spacing & spread columns (`1`/`2`/`3`), and font family picker (`AppListTile` with `AppDownloadButton`).

#### 57. `AppSelectionBar`
- Floating `--z-popover`, `--shadow-2`, `--radius-lg`, `--surface-elevated`, `1px solid --surface-border`: 3 quick-pick highlight circles + palette trigger + Copy, Note, Share, Define `AppIconButton(sm)`s.

#### 58. `AppHighlightColorPicker`
- 4×7 grid of `28` circular swatches (`32px` visual / `44px` hit target) backed by `HighlightPalette` with contrast-checked checkmark.

#### 59. `AppNoteEditorSheet`
- Built on `AppModalSheet`: quoted passage box (`--surface-variant` + `3px` left `--accent` bar), multiline `AppTextField`, sticky footer with `AppButton(filled, "Save")` + `AppButton(ghost, danger, "Delete")`.

---

## 6. Product-Wide Composition Map ("Zero Ad-Hoc UI")

Every product screen is assembled strictly from the components above:

| Product Screen | Composed Components |
|---|---|
| **Video Feed / Home** | `AppShell` + `AppTopBar` + `AppChip` category row + `AppMaxWidthBox(standard)` + `AppResponsiveGrid(feed)` + `AppVideoCard` + `AppSkeleton(videoCard)` + `AppInfiniteScrollFooter` |
| **Watch Video** | `AppMaxWidthBox(player)` + `AppVideoPlayerChrome` + `AppAvatar` + `AppButton` actions + `AppAccordion` description + `AppVideoCard(compactRow)` + `AppToast` |
| **Shorts Grid & Player** | `AppResponsiveGrid(shorts)` + `AppShortCard` + fullscreen player with `ShortsChrome` + `AppIconButton(immersive)` + `AppModalSheet` comments/options |
| **Words Feed** | `AppMaxWidthBox(reading)` + `AppChip` topics + `AppCard` scripture cards (`ScriptureCardPalettes`) + `AppIconButton` share/save |
| **Bible Reader** | `AppReaderSurface` + `AppReaderChrome` + `AppBibleVersionPill` + `AppSelectionBar` + `AppHighlightColorPicker` + `AppNoteEditorSheet` + `AppReaderAppearanceSheet` + `AppModalSheet` (TOC, Search, Cross-Refs, Compare, Study) |
| **Book & Article Readers** | `AppReaderSurface` + `AppReaderChrome` + `AppSelectionBar` + `AppReaderAppearanceSheet` + `AppModalSheet` (TOC, Highlights, Search, Dictionary, Scripture Ref) |
| **Library (Books / Articles / Songs)** | `AppTopBar` + `AppTabs` + `AppLanguageDropdown` + `AppMaxWidthBox(standard)` + `AppSectionHeader` + `AppResponsiveGrid` + `AppBookCard` / `AppArticleCard` / `AppSongCard` |
| **Audio Library & Series** | `AppSearchBar` + `AppChip` categories + `AppSegmentedControl` view mode + `AppResponsiveGrid(audio)` + `AppAudioCard` / `AppAudioTrackTile` + `AppMiniPlayer` + `AppFullAudioPlayerSheet` |
| **Channels & Channel Detail** | `AppMaxWidthBox(standard)` + `AppResponsiveGrid(channels)` + `AppChannelCard` + `AppTabs` + `AppVideoCard` + `AppModalSheet` channel request |
| **Search** | `AppSearchBar` + `AppTabs` / `AppChip` filters + `AppVideoCard(compactRow)` / `AppBookCard` / `AppChannelFollowTile` + `AppEmptyState` |
| **Profile, Settings, Downloads, Watch Plans** | `AppMaxWidthBox(standard)` + `AppSectionHeader` + `AppCard` + `AppListTile` + `AppSwitch` + `AppSelect` + `AppDialog` + `AppBanner` + `AppEmptyState` |
| **Onboarding** | `AppMaxWidthBox(reading)` + `AppProgress(linear)` + `AppChip` / `AppChannelFollowTile` + `AppButton(lg)` |
| **Admin (Web)** | `AppMaxWidthBox(ultra)` + `AppTopBar` + `AppSearchBar` + `AppDataTable` + `AppBadge` + `AppDialog` + `AppToast` |

---

## 7. Interaction Patterns, Loading & Content Guidelines

1. **Skeleton Delay Threshold:** Show `AppSkeleton` only if a request takes `> 200ms` (or immediately on initial empty cold load) to prevent flicker on cached responses. Never render raw `<p>Loading...</p>` text.
2. **Optimistic UI:** Subscriptions, bookmarks, watch-later toggles, and highlight colors update UI state immediately and roll back with `AppToast(error)` if the network call fails.
3. **Pull-to-Refresh & Pagination:** Mobile feeds wrap scroll views in `RefreshIndicator` styled with `--accent` / `--surface`. Both platforms use `AppInfiniteScrollFooter` for paginated lists.
4. **Text Truncation Rules:**
   - Video / Book / Audio / Article card titles: `maxLines: 2`, ellipsis.
   - Channel names, author names, chips, tabs, buttons, badges: `maxLines: 1`, ellipsis.
   - Article/song excerpts & list subtitles: `maxLines: 2` (or `3` on `expanded`), ellipsis.
5. **Formatting Consistency:**
   - Durations: `M:SS` (`4:08`) or `H:MM:SS` (`1:04:22`) in tabular numerals (`font-variant-numeric: tabular-nums`).
   - Counts: Compact localized (`1.2K`, `3.4M`).

---

## 8. Accessibility (a11y), Multiscript & RTL Standards

1. **WCAG 2.1 AA Contrast:** `>= 4.5:1` for primary/muted text, `>= 3.0:1` for large text (`>= 18px bold` / `>= 24px`) and UI borders/icons across Light, Dark Slate, AMOLED, and all 7 accents (enforced via dynamic `--on-accent`).
2. **Focus & Keyboard:**
   - Web global `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`.
   - Modals, sheets, drawers, and popovers trap focus, dismiss on `Escape`, and restore focus on close.
3. **Screen Readers:** Mandatory `aria-label` / `tooltip` on icon buttons; `role="status"` + `aria-live="polite"` on toasts; `role="alert"` on form errors and error banners; `aria-busy="true"` on loading regions.
4. **Multiscript Safety:** Tamil, Hindi, Telugu, Malayalam, and Kannada require `>= 1.45` UI line-height and `>= 1.65` reader line-height; never set fixed `height:` on text containers.
5. **RTL & Logical Layout Readiness:**
   - **Web:** Always use CSS logical properties (`margin-inline`, `padding-inline`, `inset-inline-start`, `border-inline-start`, `text-align: start`) instead of `left`/`right`.
   - **Flutter:** Always use `EdgeInsetsDirectional`, `AlignmentDirectional`, and `BorderRadiusDirectional`.
   - Directional icons (chevrons, forward/back, list bullets) mirror in RTL; media transport icons (play, pause, fast-forward) do **not** mirror.

---

## 9. Token Architecture, File Layout & CI Governance

### 9.1 Canonical `packages/design-tokens/tokens.json` Schema

```json
{
  "$schema": "./tokens.schema.json",
  "version": "1.3.0",
  "breakpoints": { "compactMax": 599, "mediumMin": 600, "expandedMin": 840, "narrowActionCollapse": 360 },
  "contentWidths": { "dialog": 440, "sheet": 640, "reading": 720, "standard": 1080, "player": 1280, "ultra": 1600 },
  "gridExtents": { "feed": 320, "shorts": 150, "books": 150, "audio": 170, "channels": 300, "bibleManager": 340 },
  "space": { "0": 0, "0.5": 2, "1": 4, "2": 8, "3": 12, "4": 16, "5": 20, "6": 24, "8": 32, "10": 40, "12": 48 },
  "sizing": { "touchMin": 48, "touchDesktop": 40, "controlSm": 32, "controlMd": 40, "controlLg": 48, "topbar": 56, "bottomNav": 64, "rail": 76, "sidebar": 240 },
  "radius": { "none": 0, "xs": 4, "sm": 8, "md": 12, "lg": 16, "xl": 24, "pill": 9999 },
  "typography": {
    "fonts": { "sans": "Inter", "display": "Outfit", "mono": "JetBrains Mono" },
    "scale": { "displayMd": [28, 36, 700], "headlineLg": [24, 32, 700], "headlineMd": [20, 28, 600], "titleLg": [18, 24, 600], "titleMd": [16, 22, 600], "titleSm": [14, 20, 600], "bodyLg": [16, 24, 400], "bodyMd": [14, 20, 400], "bodySm": [13, 18, 400], "labelLg": [14, 20, 600], "labelMd": [12, 16, 500], "labelSm": [11, 14, 600] }
  },
  "opacity": { "hover": 0.08, "focus": 0.12, "pressed": 0.12, "dragged": 0.16, "disabledBg": 0.12, "disabledFg": 0.38 },
  "elevation": { "blurSm": 8, "blurMd": 16 },
  "motion": { "instant": 80, "fast": 140, "normal": 220, "sheetExit": 240, "emphasis": 280, "sheetEnter": 320, "shimmer": 1300 },
  "zIndex": { "base": 0, "sticky": 20, "topbar": 30, "sidebar": 35, "dropdown": 40, "miniPlayer": 50, "bottomNav": 55, "drawerBackdrop": 60, "drawer": 65, "popover": 70, "modalBackdrop": 80, "modal": 85, "toast": 90, "tooltip": 100 },
  "colors": {
    "light": { "bg": "#F8FAFC", "surface": "#FFFFFF", "surfaceVariant": "#F1F5F9", "surfaceElevated": "#FFFFFF", "skeletonHighlight": "#F8FAFC" },
    "dark": { "bg": "#0F172A", "surface": "#1E293B", "surfaceVariant": "#162032", "surfaceElevated": "#283548", "skeletonHighlight": "#283548" },
    "amoled": { "bg": "#000000", "surface": "#0A0A0A", "surfaceVariant": "#141414", "surfaceElevated": "#1C1C1C", "skeletonHighlight": "#1C1C1C" },
    "status": {
      "light": { "error": "#DC2626", "errorOnRedAccent": "#991B1B", "success": "#16A34A", "warning": "#D97706", "info": "#2563EB" },
      "dark": { "error": "#F87171", "success": "#4ADE80", "warning": "#FBBF24", "info": "#60A5FA" }
    },
    "accents": { "blue": "#3B82F6", "red": "#DC2626", "green": "#10B981", "purple": "#8B5CF6", "amber": "#F59E0B", "pink": "#EC4899", "teal": "#06B6D4" },
    "readerThemes": {
      "paper": { "bg": "#FAF8F5", "fg": "#1F2937", "muted": "#6B7280" },
      "sepia": { "bg": "#F4ECD8", "fg": "#433422", "muted": "#78644C" },
      "night": { "bg": "#121620", "fg": "#E2E8F0", "muted": "#94A3B8" }
    }
  }
}
```

### 9.2 Target File Layout

**Mobile (`apps/mobile/lib/`):**
```
lib/core/
├── dimens.dart                      # AppDimens (spacing, radii, sizes, touch targets, aspect ratios)
├── theme/
│   ├── app_tokens.dart              # AppTokens (surfaces, borders, fg, accent, status, scrim)
│   ├── app_motion.dart              # AppMotion (durations, curves, reduced-motion helper)
│   ├── app_elevation.dart           # AppElevation (box shadows, blur sigmas)
│   ├── app_typography.dart          # Canonical 12-role M3 TextTheme
│   ├── reader_themes.dart           # Paper/sepia/night/auto palettes
│   ├── art_palettes.dart            # ScriptureCardPalettes, PromoPosterPalette, BookCoverFallbackPalettes
│   ├── highlight_palette.dart       # 28-swatch palette
│   └── theme_service.dart           # ThemeMode + 7 accents + AMOLED + app_config fallback
└── layout/
    ├── adaptivity.dart              # ScreenClass, GridExtents, AppNavMode
    ├── content_width.dart           # AppMaxWidthBox, showAdaptiveBottomSheet
    ├── adaptive_sheet_frame.dart    # Frosted sheet shell
    └── responsive_scaffold.dart     # Extracted navigation shell builder

lib/shared/ui/
├── primitives/                      # AppButton, AppIconButton, AppChip, AppBadge, AppAvatar, AppCard, AppDivider, AppListTile
├── inputs/                          # AppTextField, AppSearchBar, AppSelect, AppToggleControls, AppSlider, AppSegmentedControl
├── navigation/                      # AppTopBar, AppTabs, AppSectionHeader, AppAccordion
├── feedback/                        # AppModalSheet, AppDialog, AppPopover, AppTooltip, AppToast, AppBanner, AppEmptyState, AppErrorState, AppSkeleton, AppProgress
├── media/                           # AppVideoCard, AppShortCard, AppBookCard, AppAudioCard, AppAudioTrackTile, AppChannelCard, AppArticleCard, AppSongCard, AppMiniPlayer
└── reader/                          # AppReaderSurface, AppReaderChrome, AppReaderAppearanceSheet, AppSelectionBar, AppHighlightColorPicker, AppNoteEditorSheet
```

**Web (`apps/web/src/`):**
```
src/styles/
├── tokens.css                       # All CSS custom properties + prefers-reduced-motion
├── reader-themes.css                # Unified [data-reader-theme] variables
├── utilities.css                    # .max-width-box (1080px cap), .font-display, .sr-only, :focus-visible
└── styles.css                       # Entrypoint importing tokens, reader-themes, utilities

src/app/shared/ui/
├── primitives/                      # button, icon-button, chip, badge, avatar, card, divider, list-tile
├── inputs/                          # text-field, search-bar, select, toggle-controls, slider, segmented-control, language-dropdown
├── navigation/                      # top-bar, tabs, section-header, accordion, responsive-grid
├── feedback/                        # modal-sheet, dialog, popover, tooltip, toast, banner, empty-state, error-state, skeleton, progress
├── data/                            # data-table, infinite-scroll-footer
├── media/                           # video-card, short-card, book-card, audio-card, audio-track-tile, channel-card, article-card, song-card, mini-player
└── reader/                          # reader-surface, reader-chrome, reader-typography-toggle, reader-columns-toggle, reader-spread-footer, text-selection-popover
```

### 9.3 Automated CI Guardrails

- **Token Parity Check:** Script validating `tokens.json` values match `app_tokens.dart`, `dimens.dart`, and `styles/tokens.css`.
- **Static Lint Checks:**
  - Zero raw hex colors or `Colors.*` outside `core/theme/` (Flutter) and `styles/` + `art-palettes.ts` (Web).
  - Zero `Brightness.dark` checks outside `core/theme/` and `shorts_chrome.dart`.
  - Zero raw `@media` width breakpoints outside `360 / 599 / 600 / 839 / 840` on Web.
  - Zero `AppBar` calls without `automaticallyImplyLeading: false` on Flutter.
- **Dev Design System Gallery:** Both apps expose a dev-only route (`/design-system` in Angular, `kDebugMode` gallery route in Flutter) displaying all 59 components with live switchers for Light/Dark/AMOLED, all 13 accents, and text-scale preview.
- **Multi-Viewport Tests:**
  - Flutter widget tests at `320`, `600`, `840`, `1400` logical px (`1.0x` and `1.5x` text scale) across Light, Dark, AMOLED.
  - Playwright viewport tests at `320×667`, `375×812`, `768×1024`, `1440×900` checking zero horizontal overflow, focus rings, and contrast.

---

## 10. Phased Implementation Roadmap

| Phase | Scope | Key Deliverables |
|---|---|---|
| **Phase 1: Token Parity & Foundations** | Both platforms | Create `packages/design-tokens/tokens.json`; update `AppTokens`, `AppDimens`, `AppMotion`, `AppElevation`, `AppTypography` & `styles/tokens.css`; align AMOLED, Dark `surfaceVariant`, Light `surfaceElevated`/`surfaceHover`/`skeletonHighlight`; add status tokens, Red-accent error override & computed `onAccent`; unify `reader-themes`; isolate `art_palettes`; fix Web lazy font loading & white-label `app_config` fallback. |
| **Phase 2: Layout, Shell & Chrome Alignment** | Both platforms | Cap Web `.max-width-box` at `1080px`; unify `GridExtents` & `AppResponsiveGrid`; remove rogue `720px`/`900px`/`1024px` web breakpoints; consolidate Web compact bottom nav to 5–6 tabs; extract `responsive_scaffold.dart`; sync Mobile `SystemUiOverlayStyle` & Web scrollbars/`overscroll-behavior`. |
| **Phase 3: Core Primitives, Inputs, Feedback & Gallery** | Both platforms | Implement `primitives/` (10), `inputs/` (11), `navigation/` (9), `feedback/` (11), and `data/` (2) components with unit/widget tests + dev `/dev/design-system` Component Gallery. |
| **Phase 4: Media, Players & Reader Migration** | Both platforms | Migrate all 17 Mobile sheets onto `AdaptiveSheetFrame` and all Web modals onto `AppModalSheet`; standardize all cards, players, and reader components onto the library; compose every screen per §6. |
| **Phase 5: Hardcoded Cleanup & CI Enforcement** | Both platforms | Remove remaining 157 raw mobile colors, 27 `Brightness.dark` checks, and ~9 missing `automaticallyImplyLeading: false` flags; enable token-parity & lint checks + multi-viewport visual/layout CI tests. |
