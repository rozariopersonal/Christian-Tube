# Component Specifications — 01: Core Primitives (1–10)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/shared/ui/primitives/`) & Angular 22 (`apps/web/src/app/shared/ui/primitives/`)

---

## 1. `AppButton` (`ca-button`)

### Purpose & Scope
Primary interactive action trigger across the entire product (form submits, subscribe/follow, retry, dialog confirmations, onboarding CTAs). Replaces all raw `<button>`, `ElevatedButton`, `FilledButton`, `OutlinedButton`, and `TextButton` usages in feature code.

### Anatomy & Measurements
| Size | Min Height | Padding Inline | Font Token | Icon Size | Icon-Label Gap | Radius (default / rounded) |
|---|---|---|---|---|---|---|
| `sm` | `32px` | `12px` (`--space-3`) | `labelMd` (`12px`) | `16px` | `6px` | `--radius-pill` / `--radius-sm` |
| `md` *(default)* | `40px` (`44dp` touch min on mobile via hit padding) | `16px` (`--space-4`) | `labelLg` (`14px`) | `18px` | `8px` | `--radius-pill` / `--radius-md` |
| `lg` | `48px` | `20px` (`--space-5`) | `labelLg` (`14px`) | `20px` | `8px` | `--radius-pill` / `--radius-md` |

### Functional API
- **Inputs:** `variant: 'filled' | 'tonal' | 'outlined' | 'ghost' | 'danger' = 'filled'`, `size: 'sm' | 'md' | 'lg' = 'md'`, `label?: string`, `leadingIcon?: IconId`, `trailingIcon?: IconId`, `loading: bool = false`, `disabled: bool = false`, `fullWidth: bool = false`, `pill: bool = true` (default M3 stadium/pill), `type: 'button' | 'submit' | 'reset' = 'button'` (Web).
- **Outputs:** `(clicked)` / `onPressed` (never fires when `disabled` or `loading` is `true`).
- **Slots:** Default content slot for custom inline label markup when `label` is omitted.

### State Matrix
| Variant | Default | Hover (Web) | Focus-Visible | Pressed | Disabled |
|---|---|---|---|---|---|
| `filled` | bg `--accent-text`, fg `--on-accent` | bg `--accent-hover` (`8%` state layer) | `2px` `--accent` ring, `2px` offset | bg `--accent-pressed` (`12%` state layer) | bg `--on-surface` @ `12%`, fg `--on-surface-disabled` |
| `tonal` | bg `--accent-soft`, fg `--accent` | bg + `--state-hover` | `2px` `--accent` ring | bg + `--state-pressed` | bg `--surface-variant`, fg `--on-surface-disabled` |
| `outlined` | bg transparent, border `1px --surface-border-strong`, fg `--on-surface` | bg `--surface-hover` | `2px` `--accent` ring | bg `--surface-variant` | border `--surface-border`, fg `--on-surface-disabled` |
| `ghost` | bg transparent, fg `--on-surface` (or `--accent`) | bg `--surface-hover` | `2px` `--accent` ring | bg `--surface-variant` | fg `--on-surface-disabled` |
| `danger` | bg `--error`, fg `--on-error` | darken `10%` | `2px` `--error` ring | darken `18%` | bg `--on-surface` @ `12%`, fg `--on-surface-disabled` |

### Behavioral, Responsive & Accessibility Spec
- **Loading Behavior:** When `loading=true`, render a centered `AppProgress(circular, sm)` using the variant's foreground color while keeping the label hidden (`visibility: hidden` / `Opacity(0)`) so the button **never shifts layout width**.
- **Double-Tap Guard:** Consumers handling async mutations set `loading=true` immediately; `AppButton` ignores pointer and keyboard (`Enter`/`Space`) triggers while `loading` or `disabled`.
- **Overflow & Wrapping:** Single-line label (`maxLines: 1`, `ellipsis`) by default; at `320px` inside tight rows, `AppButton` may shrink via `Flexible` without throwing `RenderFlex` overflow.
- **Accessibility:** Native `<button>` (Web) / `Semantics(button: true, enabled: !disabled)` (Flutter). Sets `aria-busy="true"` and `aria-disabled="true"` when loading.

---

## 2. `AppIconButton` (`app-icon-button`)

### Purpose & Scope
Icon-only action trigger (topbar actions, card overflow menus, player transport, reader toolbar, modal close).

### Anatomy & Measurements
| Size | Visual Box | Touch Hit Target (Mobile / Coarse) | Icon Size |
|---|---|---|---|
| `sm` | `32px` | `44px` | `18px` |
| `md` *(default)* | `40px` | `48px` | `22px` |
| `lg` | `48px` | `48px` | `24px` |

### Functional API
- **Inputs:** `icon: IconId`, `label: string` *(required — never optional)*, `variant: 'standard' | 'tonal' | 'filled' | 'immersive' = 'standard'`, `size: 'sm' | 'md' | 'lg' = 'md'`, `selected: bool = false`, `filledIcon: bool = false`, `badgeCount?: int`, `badgeDot: bool = false`, `disabled: bool = false`, `loading: bool = false`.
- **Outputs:** `(clicked)` / `onPressed`.

### State Matrix
- `standard`: transparent bg, fg `--on-surface` (selected: `--accent` + `FILL 1`); hover `--surface-hover`.
- `tonal`: bg `--surface-variant` (selected: `--accent-soft`), fg `--on-surface` (selected: `--accent`).
- `filled`: bg `--accent`, fg `--on-accent`.
- `immersive`: bg `--chrome-fill`, fg `--chrome-fg` (adapts to Light/Dark via `ShortsChrome`).

### Behavioral & Accessibility Spec
- **Badge Positioning:** Numeric badge (`99+` cap) or `8px` dot anchored at `inset-block-start: 2px; inset-inline-end: 2px`, `--error` bg, `--on-error` `labelSm`.
- **Tooltip & Semantics:** `label` drives both `aria-label` + desktop `AppTooltip` (Web) and `tooltip` + `Semantics` (Flutter). Toggle buttons expose `aria-pressed="true|false"`.

---

## 3. `AppFab` (`app-fab`)

### Purpose & Scope
Floating primary action (e.g., `FloatingFeedbackButton`, create short/note). Maximum **one** FAB visible per screen.

### Anatomy & Measurements
- `small`: `40×40px`, `--radius-md`, `20px` icon.
- `regular` *(default)*: `56×56px`, `--radius-lg`, `24px` icon.
- `extended`: `48px` height, `16px` inline padding (`20px` trailing), `20px` icon + `8px` gap + `labelLg`, `--radius-lg`.

### Functional API
- **Inputs:** `icon`, `label?`, `tooltip` *(required)*, `variant: 'small' | 'regular' | 'extended' = 'regular'`, `tone: 'accent' | 'surface' = 'accent'`, `visible: bool = true`.
- **Outputs:** `(clicked)`.

### Behavioral & Responsive Spec
- **Docking & Clearance:** Positioned at `inset-inline-end: 16px` (`24px` on `medium`+), `inset-block-end: calc(var(--bottom-clearance) + 16px)` so it automatically clears `AppBottomNav` and `AppMiniPlayer`.
- **Scroll Collapse:** Optional `extended` -> `regular` collapse on downward scroll (`--dur-normal`). Scale/fade out (`--dur-fast`) when `visible=false` or when a modal/fullscreen player opens.

---

## 4. `AppChip` (`app-chip`)

### Purpose & Scope
Category filters (Feed, Audio, Words), selectable choices (Onboarding topics, Bible/Language filters), and removable filter tokens.

### Anatomy & Measurements
- `sm`: `32px` height, `12px` inline padding, `labelMd`, `16px` icons, `6px` gap.
- `md`: `36px` height, `14px` inline padding, `labelLg`, `18px` icons, `8px` gap.
- Shape: `--radius-pill`.

### Functional API
- **Inputs:** `label: string`, `variant: 'filter' | 'choice' | 'action' | 'input' = 'filter'`, `size: 'sm' | 'md' = 'sm'`, `selected: bool = false`, `leadingIcon?`, `removable: bool = false`, `disabled: bool = false`.
- **Outputs:** `(clicked)`, `(removed)`.

### State Matrix & Behavior
- **Unselected:** bg `--surface-variant`, border `1px solid --surface-border`, fg `--on-surface`.
- **Selected (default M3 filled):** bg `--accent-text`, border `1px solid --accent-text`, fg `--on-accent` (filter variant prepends `16px` `check` icon).
- **Selected (opt-in tinted outline, matching `AppChoiceChip.selectionColor`):** bg `--accent-soft`, border `1px solid --accent`, fg `--accent-text`.
- **Horizontal Chip Rows:** Scrollable with `8px` gap, hidden scrollbar, `padding-inline: 16px` (`compact`) / `0` (`medium`+ inside `MaxWidthBox`), and `scroll-snap-type: x proximity`.
- **Accessibility:** `role="button"` + `aria-pressed` (filter) or `role="radio"` + `aria-checked` (choice group). Removable `×` has `aria-label="Remove <label>"`.

---

## 5. `AppBadge` (`app-badge`)

### Purpose & Scope
Non-interactive status pills, counts, video durations, and LIVE indicators.

### Anatomy & Measurements
- `sm`: min-height `18px`, padding `2px 6px`, `labelSm` (`11px`, `600`, `tabular-nums`).
- `md`: min-height `22px`, padding `3px 8px`, `labelMd` (`12px`, `500`, `tabular-nums`).
- Radius: `--radius-xs` (`4px`) for `duration`/`live`; `--radius-pill` for semantic status pills.

### Functional API
- **Inputs:** `label: string`, `variant: 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'live' | 'duration' = 'neutral'`, `size: 'sm' | 'md' = 'sm'`, `leadingDot: bool = false`, `icon?`.

### Behavioral & Accessibility Spec
- `duration`: `rgba(0,0,0,0.78)` bg, `--on-scrim` text, `tabular-nums`.
- `live`: `--error` bg, `--on-error` text, optional pulsing `6px` white dot (static under `prefers-reduced-motion`).
- Purely informational (`pointer-events: none`); screen readers read the label inline with parent context.

---

## 6. `AppAvatar` (`app-avatar`)

### Purpose & Scope
Channel avatars, user profile photos, speaker thumbnails.

### Anatomy & Measurements
- Sizes: `xs(24)`, `sm(32)`, `card(36)`, `md(40)`, `lg(56)`, `xl(80)`.
- Shape: `--radius-pill` (circle). Optional `2px` outer ring (`--accent` or `--error` for live) with `2px` `--surface` gap.

### Functional API
- **Inputs:** `imageUrl?: string`, `name: string`, `size: 'xs' | 'sm' | 'card' | 'md' | 'lg' | 'xl' = 'md'`, `ring: 'none' | 'accent' | 'live' = 'none'`, `clickable: bool = false`.
- **Outputs:** `(clicked)` (only active when `clickable=true`).

### Behavioral & Edge-Case Spec
- **Fallback:** If `imageUrl` is null/empty or fails to load, render `--accent-soft` circle with `--accent` bold first grapheme of `name` (handles Indic/Unicode grapheme clusters safely; falls back to `person` icon if `name` is empty).
- **Loading:** Shows `AppSkeleton(circle)` until image decodes, then fades in (`--dur-fast`).

---

## 7. `AppImage` (`app-image`)

### Purpose & Scope
Single unified media image surface for thumbnails, book covers, audio art, and channel banners. Eliminates raw `<img>` / `Image.network` / inconsistent `CachedNetworkImage` wrappers.

### Anatomy & Functional API
- **Inputs:** `src?: string`, `alt: string`, `aspectRatio?: '16/9' | '9/16' | '2/3' | '1/1' | '4/1' | number`, `fit: 'cover' | 'contain' = 'cover'`, `radius: 'none' | 'xs' | 'sm' | 'md' | 'lg' = 'md'`, `fallbackIcon: IconId = 'image'`, `fallbackSeed?: string` (for deterministic cover color), `lazy: bool = true`, `zoomOnHover: bool = false`.
- **Outputs:** `(loaded)`, `(errored)`.

### Behavioral & UX Spec
- **Zero CLS:** Always locks container dimensions via `aspectRatio` before bytes arrive.
- **States:** `loading` -> `AppSkeleton(rect)`; `loaded` -> opacity `0 -> 1` (`--dur-fast`); `error` -> `--surface-variant` (or `BookCoverFallbackPalettes` if `fallbackSeed` set) + centered `28px` `--on-surface-muted` icon.
- **Hover Zoom:** When `zoomOnHover=true` on fine-pointer desktop (`@media (hover: hover)`), parent hover scales image to `1.03` over `--dur-normal` inside `overflow: hidden`.
- **Cache Busting:** Respects `?rv=<revision>` URLs from `GitHubDataService`.

---

## 8. `AppCard` (`app-card`)

### Purpose & Scope
Standard surface container for settings groups, channel/article/song cards, stats blocks, and study panels.

### Anatomy & Functional API
- **Inputs:** `variant: 'outlined' | 'tonal' | 'elevated' = 'outlined'`, `padding: 'none' | 'sm' | 'md' | 'lg' = 'md'`, `interactive: bool = false`, `selected: bool = false`, `disabled: bool = false`.
- **Outputs:** `(clicked)` (when `interactive=true`).

### State Matrix & Behavior
- Radius `--radius-lg` (`16px`).
- `outlined`: bg `--surface`, border `1px solid --surface-border`, `--shadow-0`.
- `tonal`: bg `--surface-variant`, border none.
- `elevated`: bg `--surface-elevated`, `--shadow-1`.
- `interactive`: pointer cursor, hover bg `--surface-hover` + border `--surface-border-strong`, `:focus-visible` `2px` `--accent` ring, keyboard `Enter`/`Space` activation.
- `selected`: border `2px solid --accent`, bg `--accent-soft` (optional).

---

## 9. `AppDivider` (`app-divider`)

### Purpose & Scope
Subtle structural separator between list sections, sidebar groups, and sheet headers/footers.

### Functional API & Behavior
- **Inputs:** `orientation: 'horizontal' | 'vertical' = 'horizontal'`, `insetStart: num = 0`, `insetEnd: num = 0`, `label?: string`.
- **Tokens:** `1px` hairline using `--surface-border`. When `label` is provided (horizontal only), renders `labelMd` `--on-surface-muted` centered between two `1px` lines with `12px` gap. Uses `role="separator"` (or `aria-hidden="true"` when purely decorative).

---

## 10. `AppListTile` (`app-list-tile`)

### Purpose & Scope
Universal list row for settings, profile actions, downloads, watch plans, font browser, TOC entries, and picker sheets.

### Anatomy & Measurements
- Min height: `52px` (`48px` when `dense=true`, `64px` when 2-line `subtitle` present). Never fixed height (grows cleanly at 200% font scale).
- Padding: `12px 16px` (`8px 16px` dense), inline gap `12px`.
- Slots: `leading` (icon `24px` or `AppAvatar`), `title` (`titleSm` or `bodyMd`, `maxLines: 1` or `2`), `subtitle?` (`bodySm` `--on-surface-muted`, `maxLines: 2`), `trailing` (switch, badge, download button, chevron).

### Functional API & Behavior
- **Inputs:** `title: string`, `subtitle?: string`, `leadingIcon?`, `dense: bool = false`, `selected: bool = false`, `destructive: bool = false`, `disabled: bool = false`, `showDivider: bool = false`.
- **Outputs:** `(clicked)`.
- **States:** Interactive hover `--surface-hover`; selected bg `--accent-soft` + `--accent` icon/title; destructive fg `--error`; disabled opacity `0.38` + non-clickable.
- **320px Safety:** Title/subtitle column is always `Expanded` / `min-width: 0; flex: 1`, preventing trailing switches or badges from overflowing.
