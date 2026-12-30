# Component Specifications — 04: Overlays, Modals & Feedback (31–41)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/shared/ui/feedback/` & `lib/core/layout/adaptive_sheet_frame.dart`) & Angular 22 (`apps/web/src/app/shared/ui/feedback/`)

---

## 31. `AppModalSheet` (`AdaptiveSheetFrame` / `app-modal-sheet`)

### Purpose & Scope
Universal adaptive sheet for pickers, appearance settings, TOC, comments, video options, study sheets, notes, and channel requests. Replaces all custom bottom sheets and ad-hoc `.modal-backdrop` wrappers.

### Anatomy & Adaptive Measurements
- **`compact` (`< 600px`):**
  - Anchored bottom, full width, top corners `--radius-xl` (`24px`), max height `88dvh`.
  - Centered drag handle `32×4px` (`--radius-xs`, `--surface-border-strong`, `10px` top / `6px` bottom margin).
  - **Default surface (M3 parity):** Opaque `--surface` with top `1px solid --surface-border`. Glassmorphism (`--blur-md: 16px`, surface alpha `0.88` Light / `0.86` Dark / `0.90` AMOLED) is **strictly opt-in** via `surface='glass'`.
  - Keyboard avoidance: animates bottom inset smoothly (`180ms easeOutCubic`) when soft keyboard opens.
- **`medium` / `expanded` (`>= 600px`):**
  - Centered modal dialog, `width: min(640px, calc(100vw - 48px))`, max height `85dvh`, all corners `--radius-xl`, `--shadow-4`, solid `--surface` bg, `1px solid --surface-border`.
  - Header shows trailing close `AppIconButton(sm, close)` by default; drag handle hidden.
- **Internal Structure:** Optional sticky `header` (`titleLg` + optional `subtitle` + `headerActions` + bottom `AppDivider`), internally scrollable `body` (`padding: 16px 20px`, `overscroll-behavior: contain`), optional sticky `footer` (top `AppDivider` + action buttons).

### Functional API & Behavior
- **Inputs:** `open: bool`, `title?`, `subtitle?`, `showHandle: bool = true`, `showCloseButton?: bool`, `dismissible: bool = true`, `maxWidth: num = 640`.
- **Outputs:** `(closed)`.
- **Interaction:** Backdrop tap (`--barrier`), swipe-down gesture (`compact`), `Escape` key (Web), and OS back button (`ShellBackHandler` Priority 1 on Mobile) dismiss when `dismissible=true`. Traps keyboard focus while open and restores focus to trigger on close. Enter `--dur-sheet-enter` (`320ms`), exit `--dur-sheet-exit` (`240ms`).

---

## 32. `AppDialog` (`app-dialog`)

### Purpose & Scope
Focused confirmations, destructive delete warnings, sign-out prompts, update notices, and single-field prompts.

### Anatomy & Measurements
- Always centered on all screen sizes (`width: min(440px, calc(100vw - 32px))`), `--radius-xl` (`24px`), `--shadow-4`, **opaque bg `--surface`** (opt-in `surface='glass'` for `GlassDialogFrame` parity), `1px solid --surface-border`, padding `24px`.
- Slots: optional top icon (`28px`, `--error` when `tone='danger'`), `titleMd` title, scrollable `bodyMd` message/body (`max-height: 55dvh`), right-aligned action row (`8px` gap: `AppButton(ghost)` cancel + `AppButton(filled|danger)` confirm).

### Functional API & Accessibility
- **Inputs:** `open: bool`, `title: string`, `message?: string`, `confirmLabel = 'Confirm'`, `cancelLabel = 'Cancel'`, `tone: 'default' | 'danger' = 'default'`, `loading: bool = false`, `dismissible: bool = true`.
- **Outputs:** `(confirmed)`, `(cancelled)`.
- **Accessibility:** `role="alertdialog"` (when `tone='danger'`) or `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`. Focuses cancel button by default on destructive dialogs to prevent accidental Enter confirmation.

---

## 33. `AppPopover` & `AppMenu` (`app-popover`, `app-menu`)

### Purpose & Scope
Anchored contextual overlays (video card 3-dot menu, topbar overflow menu, reader typography popover, inline select menu).

### Anatomy & Measurements
- Container: `--z-popover` / `--z-dropdown`, bg `--surface-elevated`, border `1px solid --surface-border`, `--radius-md` (`12px`), `--shadow-2`, min-width `180px`, max-width `320px`, padding `6px`.
- **`AppMenu` Item:** Min-height `36px` (Web) / `44dp` (Mobile), padding `8px 12px`, `--radius-sm`, leading `18px` icon + `10px` gap + `bodyMd` label + optional trailing shortcut/check. Destructive item uses `--error` fg + `--error-soft` hover.

### Behavioral & Accessibility Spec
- **Collision Flip:** Automatically flips vertically (above trigger) or horizontally (inline-end aligned) when within `12px` of viewport edge.
- **Keyboard:** `ArrowDown`/`ArrowUp` moves focus, `Enter`/`Space` activates item and closes menu, `Escape` or outside click closes and restores focus to trigger. Uses `role="menu"` / `role="menuitem"`.

---

## 34. `AppTooltip` (`app-tooltip`)

### Purpose & Scope
Brief text hint for icon-only buttons, truncated metadata, and desktop keyboard shortcuts.

### Anatomy & Behavior
- `--z-tooltip`, bg `#0F172A` (Light) / `#F8FAFC` (Dark/AMOLED) with inverted foreground (`#FFFFFF` / `#0F172A`), `labelMd`, padding `6px 10px`, `--radius-sm`, max-width `240px`.
- Trigger: hover (`400ms` delay) or keyboard focus (`0ms` delay) on Web; long-press on Mobile. Dismisses immediately on `Escape` or pointer leave. Purely supplementary (`role="tooltip"`, never contains interactive elements).

---

## 35. `AppToast` (`app-toast` + `ToastService`)

### Purpose & Scope
Transient non-blocking confirmation/feedback (saved to Watch Later, copied link, highlight saved, network failure rollback, double-tap exit notice).

### Anatomy & Measurements
- `--z-toast`, max-width `420px`, min-width `260px`, padding `12px 16px`, `--radius-md`, `--shadow-3`, gap `12px`.
- Variants: `neutral` (bg `--surface-elevated` + `1px solid --surface-border`), `success` / `warning` / `error` (bg `--surface-elevated` + `3px` inline-start semantic color bar + `20px` semantic status icon).
- Slots: leading icon, `bodyMd` message (max 2 lines), optional single `AppButton(ghost, sm)` ("Undo" / "Retry"), optional close `AppIconButton(sm)`.

### Behavioral & Accessibility Spec
- **Placement:** Bottom-center (`compact`), bottom-end (`medium`+, `24px` inset), offset above `--bottom-clearance` (`AppBottomNav` + `AppMiniPlayer`).
- **Queue & Timing:** Shows 1 toast at a time (FIFO queue); auto-dismisses after `4000ms` (`6000ms` if action button present), pauses timer on hover/focus, swipe-to-dismiss on touch.
- **Accessibility:** `role="status"` + `aria-live="polite"` (`role="alert"` + `aria-live="assertive"` for `error`).

---

## 36. `AppBanner` (`app-banner`)

### Purpose & Scope
Persistent inline or top-of-page system notice (offline mode, app update available, audio player error, guest sync prompt).

### Anatomy & Behavior
- Variants: `info` | `success` | `warning` | `error`.
- Tokens: bg `<role>-soft`, border `1px solid <role>` @ `30%`, `--radius-md`, padding `12px 16px`, gap `12px`.
- Layout: Leading `20px` status icon + `Expanded` (`titleSm` optional + `bodyMd` message) + trailing `AppButton(ghost, sm)` + optional dismiss `AppIconButton(sm)`. Wraps cleanly into 2 rows at `320px`.

---

## 37. `AppEmptyState` (`app-empty-state`)

### Purpose & Scope
Zero-data placeholder (empty search results, no downloads, no bookmarks/highlights, no subscriptions, empty watch plan).

### Anatomy & Functional API
- Centered column (`max-width: 360px`, padding `32px 16px`, text-align center):
  - `64×64px` `--surface-variant` circle with `32px` `--on-surface-muted` icon (`16px` bottom gap).
  - `titleMd` title (`8px` bottom gap).
  - `bodyMd` `--on-surface-muted` description (`20px` bottom gap if CTA present).
  - Optional `AppButton(filled, md)` primary CTA + optional `AppButton(ghost, sm)` secondary link.

---

## 38. `AppErrorState` (`app-error-state`)

### Purpose & Scope
Recoverable failure view for network/API/data errors.

### Variants & Behavior
- `full`: Same centered geometry as `AppEmptyState`, using `error_outline` icon in `--error-soft` circle (`--error` icon), concise user-friendly message, and primary `AppButton(tonal, md, "Retry")` (`loading` while retrying).
- `inline`: Delegates to `AppBanner(error)` with trailing "Retry" action.

---

## 39. `AppSkeleton` (`app-skeleton`)

### Purpose & Scope
Content-shaped loading placeholders replacing all raw `"Loading..."` text across both apps.

### Presets & Behavior
- Presets: `rect(width, height, radius)`, `circle(size)`, `text(lines, lastLineWidth = '65%')`, `videoCard`, `bookCard`, `listTile`.
- Tokens: bg `--surface-variant`, animated linear shimmer gradient highlight `--skeleton-highlight` (`1300ms` infinite linear). Under `prefers-reduced-motion` / `disableAnimations`, renders static `--surface-variant`.
- Delay rule: Only shown after `200ms` on warm transitions (immediately on cold empty load). Container sets `aria-busy="true"`, skeleton blocks set `aria-hidden="true"`.

---

## 40. `AppProgress` (`app-progress`)

### Purpose & Scope
Watch progress bars, reading progress, download/upload bars, and inline loading spinners.

### Variants & Tokens
- `linear`: `3px` (cards/mini-player) or `4px` (onboarding/downloads) height, `--radius-pill`, track `--surface-border` (or `rgba(255,255,255,0.28)` on media scrims), fill `--accent`, determinate `0..1` or indeterminate animation.
- `circular`: `sm(16px, stroke 2px)`, `md(24px, stroke 2.5px)`, `lg(36px, stroke 3px)`, stroke color `--accent` (or `currentColor` inside buttons).
- Accessibility: `role="progressbar"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow` (when determinate).

---

## 41. `AppDownloadButton` (`app-download-button`)

### Purpose & Scope
Unified 4-state offline download button reused across Books, Audio tracks/series, Bible versions, and Study SQLite databases.

### State Machine & Visuals
| State | Visual | Interaction |
|---|---|---|
| `idle` | `AppIconButton` with `download` icon (`--on-surface-muted`) + optional `sizeLabel` | Starts download -> `downloading` |
| `downloading` | Determinate `AppProgress(circular, md)` ring (`--accent`) around `14px` `close`/`stop` icon | Tapping cancels download -> `idle` |
| `downloaded` | `check_circle` filled icon (`--success`) | Tapping opens `AppDialog(danger)` "Remove offline download?" |
| `error` | `error_outline` icon (`--error`) | Tapping retries download -> `downloading` |

### Functional API
- **Inputs:** `state: 'idle' | 'downloading' | 'downloaded' | 'error'`, `progress: num = 0`, `sizeLabel?: string`, `itemName: string` (for `aria-label` & delete confirmation).
- **Outputs:** `(download)`, `(cancel)`, `(remove)`, `(retry)`.
