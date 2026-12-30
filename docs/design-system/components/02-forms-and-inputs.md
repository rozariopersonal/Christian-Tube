# Component Specifications — 02: Form & Input Controls (11–21)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/shared/ui/inputs/`) & Angular 22 (`apps/web/src/app/shared/ui/inputs/`)

### Shared Form Layout & Validation Contract
- Stack form fields with `16px` (`--space-4`) vertical gap; group related fields under `AppSectionHeader` with `24px` (`--space-6`) section gap.
- Required fields display `*` in `--error` after the label and set `aria-required="true"`.
- **Validation Timing:** Validate on blur (first pass), then re-validate live on change while in error state, and always validate all fields on submit (scrolling/focusing the first invalid field).
- **Keyboard & Sheet Footer:** Inside `AppModalSheet`, submit/cancel buttons live in the sticky `footer` slot so they remain reachable above the soft keyboard.

---

## 11. `AppTextField` (`app-text-field`)

### Purpose & Scope
Single-line and multiline text input (notes, channel requests, watch plans, search filters, feedback, admin forms).

### Anatomy & Measurements
- **Default appearance (M3 parity):** `outlined` with floating/resting label transition (`appearance: 'outlined' | 'filled' = 'outlined'`). Static label-above-box (`labelStyle: 'static'`) is opt-in only for dense forms.
- Input container: min-height `40px` (`md`, Web) / `48dp` (`lg`, Mobile), padding `10px 12px`, radius `--radius-sm` (`8px`), gap `8px`.
- Multiline (`textarea`): `minLines: 3`, optional `maxLines: 8` auto-grow with internal vertical scroll thereafter.
- Bottom row (`4px` below box): `helperText` or `errorText` (`bodySm`, left) + `charCount` (`labelMd`, right, `tabular-nums`).

### Functional API
- **Inputs:** `label?`, `placeholder?`, `value: string`, `type: 'text' | 'email' | 'password' | 'number' | 'url' = 'text'`, `multiline: bool = false`, `minLines = 3`, `maxLines = 8`, `maxLength?: int`, `required: bool = false`, `helperText?`, `errorText?`, `leadingIcon?`, `trailingIcon?`, `clearable: bool = false`, `disabled: bool = false`, `readOnly: bool = false`, `autofocus: bool = false`.
- **Outputs:** `(valueChange)`, `(blurred)`, `(submitted)`, `(trailingClick)`.

### State Matrix & Behavior
- **Default:** bg `--surface-variant`, border `1px solid --surface-border`, text `--on-surface`, placeholder `--on-surface-disabled`.
- **Focus:** bg `--surface`, border `2px solid --accent` (padding compensated by `-1px` to prevent layout shift).
- **Error:** border `2px solid --error`, leading `error_outline` (`16px`, `--error`) before `errorText` (`role="alert"`, `aria-invalid="true"`, `aria-describedby`).
- **Password Toggle:** When `type='password'`, automatically renders show/hide `AppIconButton(sm)` with `aria-label="Show password" / "Hide password"`.
- **Disabled / ReadOnly:** Disabled uses `0.38` fg and blocks focus; ReadOnly allows focus/selection/copy without editing.

---

## 12. `AppSearchBar` (`app-search-bar`)

### Purpose & Scope
Global header search (Web TopBar / Mobile Search screen) and inline list search (Audio, Bible, Books, Pickers).

### Anatomy & Measurements
- `topbar`: height `40px`, `max-width: 580px`, `--radius-pill`, bg `--surface-variant`, border `1px solid --surface-border`.
- `inline`: height `44px` (`48dp` mobile), full-width, `--radius-pill`.
- Slots: leading `search` icon (`20px`, `--on-surface-muted`), input (`bodyMd`), trailing `AppProgress(circular, sm)` when `loading`, clear `AppIconButton(sm, close)` when non-empty.

### Functional API
- **Inputs:** `variant: 'topbar' | 'inline' = 'inline'`, `placeholder = 'Search...'`, `value: string`, `suggestions: SearchSuggestion[] = []`, `loading: bool = false`, `debounceMs: int = 250`, `autofocus: bool = false`.
- **Outputs:** `(valueChange)`, `(submitted)`, `(suggestionSelected)`, `(cleared)`.

### Behavioral & Accessibility Spec
- **Autocomplete Dropdown:** Opens below input (`8px` gap, `--z-popover`, `--shadow-2`, `--radius-md`, `--surface-elevated`, `1px solid --surface-border`, max-height `360px` scrollable).
- **Keyboard:** `ArrowDown`/`ArrowUp` cycles suggestions (`aria-activedescendant`), `Enter` selects highlighted suggestion or submits raw query, `Escape` closes dropdown (second `Escape` clears input).
- **Mobile Search:** No leading back arrow (`buildLeading` returns `null` per `AGENTS.md`); OS back dismisses search.

---

## 13. `AppSelect` (`app-select`)

### Purpose & Scope
Single- or multi-select dropdown (accent/theme pickers, sort order, Bible version/book selectors, admin role filters).

### Anatomy & Functional API
- **Inputs:** `label?`, `placeholder = 'Select...'`, `options: { value: T, label: string, subtitle?, icon?, disabled? }[]`, `value: T | T[]`, `multiple: bool = false`, `searchable: bool = false`, `errorText?`, `disabled: bool = false`.
- **Outputs:** `(valueChange)`.

### Behavioral & Responsive Spec
- **Adaptive Presentation:**
  - `compact`: Opens `AppModalSheet` with `AppSearchBar` (if `searchable`) + scrollable `AppListTile`s with checkmarks.
  - `medium`/`expanded`: Opens anchored `AppPopover` (`max-height: 320px`, matches trigger width or min `220px`), flips upward if near bottom edge.
- **Keyboard (Web):** `Enter`/`Space`/`ArrowDown` opens, `ArrowUp`/`ArrowDown` navigates, `Enter` selects, `Escape` closes and restores focus to trigger. Uses `role="combobox"` + `aria-expanded` + `role="listbox"`.

---

## 14. `AppSwitch` (`app-switch`), 15. `AppCheckbox` (`app-checkbox`), 16. `AppRadio` (`app-radio`)

### Purpose & Scope
Boolean toggles (AMOLED mode, autoplay, notifications), multi-select checkboxes (languages, admin bulk actions), and mutually exclusive radio groups (theme mode, quality).

### Anatomy & Measurements
- **`AppSwitch` (`ca-switch`):** M3 track `52×32px` (`--radius-pill`), unchecked thumb `16px` circle growing to `24px` checked (`--on-accent` when on, `--on-surface-muted` when off). On: track `--accent-text`; Off: track `--surface-variant` + `2px solid --surface-border-strong`.
- **`AppCheckbox` (`ca-checkbox`):** Visual box `18×18px` (`--radius-xs: 4px`), border `2px solid --surface-border-strong`, centered inside `40px` desktop / `48px` coarse state-layer halo. Checked/indeterminate: bg `--accent-text`, border `--accent-text`, `14px` `--on-accent` check or minus icon.
- **`AppRadio` (`ca-radio`):** Visual circle `18×18px`, border `2px solid --surface-border-strong`, centered inside `40px` desktop / `48px` coarse state-layer halo. Selected: border `2px solid --accent-text`, inner `10×10px` `--accent-text` dot.
- **Hit Area:** Always wrapped in a `48dp` minimum touch target on Mobile / coarse pointers and full-row `<label>` on Web.

### Functional API & Accessibility
- **Inputs:** `label: string`, `description?: string`, `checked` / `value`, `indeterminate: bool` (checkbox), `disabled: bool = false`, `labelPosition: 'end' | 'start' = 'end'`.
- **Outputs:** `(changed)`.
- **Accessibility:** Native `<input type="checkbox|radio">` or `role="switch"` + `aria-checked`, keyboard `Space` toggle (and `Arrow` keys inside radio groups).

---

## 17. `AppSlider` & `AppStepperSlider` (`app-slider`)

### Purpose & Scope
Media playback scrubbers (video/audio), volume/speed sliders, and reader font-size/line-height controls.

### Anatomy & Measurements
- Track: `4px` height (`--radius-pill`), inactive `--surface-border`, active `--accent`, buffered range (optional media mode) `--on-surface-disabled`.
- Thumb: `18px` circle (`--accent`, `2px` `--surface` border, `--shadow-1`; expands to `22px` while dragging).
- Vertical hit area: `36px` (Web) / `48dp` (Mobile) so scrubbing never misses.
- `showStepper=true`: Flanks slider with `-` and `+` `AppIconButton(sm, tonal)` + `tabular-nums` value readout (`labelLg`).

### Functional API & Behavior
- **Inputs:** `min: num`, `max: num`, `step: num = 1`, `value: num`, `buffered?: num`, `showStepper: bool = false`, `valueLabel?: (v) => string`, `disabled: bool = false`.
- **Outputs:** `(valueChange)` (live during drag), `(changeEnd)` (committed on release — used for seeking/persistence).
- **Keyboard:** `ArrowLeft`/`ArrowDown` (`-step`), `ArrowRight`/`ArrowUp` (`+step`), `Home` (`min`), `End` (`max`). `role="slider"`, `aria-valuemin/max/now/valuetext`.

---

## 18. `AppSegmentedControl` (`app-segmented-control`)

### Purpose & Scope
2–4 mutually exclusive view/mode switches (Audio Grid vs. List, Reader 1/2/3 columns, Line Spacing Compact/Standard/Relaxed, Theme System/Light/Dark).

### Anatomy & Measurements
- Outer track: bg `--surface-variant`, border `1px solid --surface-border`, padding `3px`, radius `--radius-md`.
- Segments: `sm` (`30px` inner / `36px` total) or `md` (`34px` inner / `40px` total), equal width when `fullWidth=true`, `labelMd` / `labelLg`.
- Active pill: bg `--surface`, fg `--on-surface`, `--shadow-1`, radius `calc(--radius-md - 2px)`, slides smoothly (`--dur-fast`).

### Functional API & Accessibility
- **Inputs:** `segments: { value: T, label?, icon?, ariaLabel }[]`, `value: T`, `size: 'sm' | 'md' = 'md'`, `fullWidth: bool = false`, `disabled: bool = false`.
- **Outputs:** `(valueChange)`.
- **Accessibility:** `role="radiogroup"` with `role="radio"` segments; keyboard `ArrowLeft`/`ArrowRight` switches selection.

---

## 19. `AppLanguageDropdown` & 20. `AppBibleVersionPill`

### Purpose & Scope
Domain-specific filter/version triggers shared across Feed, Library, Books, Articles, Songs, and Bible Reader.

### Composition & Behavior
- **Trigger:** `AppChip(action)` or `AppButton(tonal, sm, pill: true)` showing language/version code + `expand_more` icon (`16px`).
- **Picker:** Opens `AppModalSheet` containing `AppSearchBar(inline)` + grouped `AppListTile`s (downloaded/offline badge via `AppBadge(success)` + `AppDownloadButton` where applicable) + sticky "Apply" `footer` for multi-select language filtering.
- **Rule:** Never defines custom backdrop/modal CSS; strictly composes `AppModalSheet`.

---

## 21. `AppGoogleSignInButton` (`app-google-sign-in-button`)

### Purpose & Scope
OAuth sign-in trigger on Profile, Onboarding, and Sync prompts.

### Visual & Brand Compliance
- Follows official Google Identity Branding Guidelines (never recolored with `--accent`):
  - Light: bg `#FFFFFF`, border `1px solid #747775`, fg `#1F1F1F`.
  - Dark / AMOLED: bg `#131314`, border `1px solid #8E918F`, fg `#E3E3E3`.
- Height `44px` (Web) / `48dp` (Mobile), `--radius-pill`, `18px` official 4-color Google `G` mark + `12px` gap + `Roboto Medium 14px` label ("Continue with Google").
- Supports `loading: bool` (disables clicks + shows `AppProgress(circular, sm)`) and `fullWidth: bool`.
