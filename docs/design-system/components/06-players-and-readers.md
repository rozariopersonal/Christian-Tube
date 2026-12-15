# Component Specifications — 06: Media Players & Reader/Study Components (51–59)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/shared/ui/media/` & `reader/`) & Angular 22 (`apps/web/src/app/shared/ui/media/` & `reader/`)

---

## 51. `AppVideoPlayerChrome` (`app-video-player-chrome`)

### Purpose & Scope
Responsive watch screen frame and video playback overlay HUD.

### Responsive Layout
- **`compact` (`< 600px`):** Full-width `16:9` player pinned top (`--scrim` bg); below it, scrollable metadata (`titleLg`, views/date, action bar `AppChip`/`AppButton` row, channel follow tile, `AppAccordion` description, and related `AppVideoCard(compactRow)` list).
- **`medium` / `expanded` (`>= 600px`):** `AppMaxWidthBox(player: 1280px)` 2-column grid (`grid-template-columns: minmax(0, 1fr) 360px`, gap `24px`): left column holds player (`--radius-lg`, max-width capped) + metadata + description; right column holds related videos sidebar.

### Overlay HUD & Interaction Spec
- Surface: `--scrim` @ `0.45` fade overlay + bottom 5-stop scrim gradient; all controls use `--on-scrim`.
- Controls: Center play/pause (`56px`), double-tap left/right `±10s` seek ripple (Mobile) or `J`/`K`/`L`/`Space`/`M`/`F` shortcuts (Web), bottom `AppSlider` scrubber (`36px` vertical hit area, buffered track visible), `tabular-nums` elapsed/total time, speed/quality `AppPopover`, fullscreen toggle.
- Auto-hide: Controls fade out (`--dur-normal`) after `3000ms` of pointer/touch inactivity while playing; stay visible while paused, scrubbing, or keyboard-focused.
- Back Handling (Mobile): OS back exits fullscreen to portrait first (`ShellBackHandler` Priority 2) before popping the watch route.

---

## 52. `AppFullAudioPlayerSheet` (`app-full-audio-player-sheet`)

### Purpose & Scope
Expanded audio player modal for sermons, teachings, and songs.

### Anatomy & Interaction Spec
- Built on `AppModalSheet` (fills up to `92dvh` on `compact`, centered `640px` modal on `medium`+):
  - Top bar: series name (`bodySm` muted) + `AppDownloadButton` + queue `AppIconButton`.
  - Center: `AppImage(1/1, radius: lg)` (`width: min(300px, 72vw)`, `--shadow-2`).
  - Track info: `titleLg` track title (`maxLines: 2`) + `bodyMd` speaker (`--on-surface-muted`).
  - Scrubber: `AppSlider` + `tabular-nums` elapsed/remaining `labelMd` row.
  - Transport row (`gap: 16px`, centered): `AppIconButton(lg, replay_10)`, `AppIconButton(lg, skip_previous)`, `56×56px` circular filled play/pause (`--accent` bg, `--on-accent` icon, `AppProgress(circular)` when buffering), `AppIconButton(lg, skip_next)`, `AppIconButton(lg, forward_30)`.
  - Utility row: Playback speed pill (`0.75x`–`2.0x`), Sleep timer, Share, Queue toggle.
  - Error state: Displays `AppBanner(error)` inline at top of sheet with "Retry" action when stream fails.

---

## 53. `AppMiniPlayer` (`app-mini-player`)

### Purpose & Scope
Persistent docked player while browsing other screens.

### Variants & Docking
1. **Audio Mini-Player:**
   - Height `64px`, `--z-mini-player`, bg `--surface`, border `1px solid --surface-border`, `--shadow-3`, top `2px` `AppProgress(linear)`.
   - Anatomy: `40×40px` `AppImage(1/1, radius: sm)` + `Expanded` (`titleSm` 1 line + `bodySm` muted 1 line) + play/pause `AppIconButton(md)` + close `AppIconButton(sm)`.
   - Docking: Full-width directly above `AppBottomNav` on `compact`; floating bottom-end (`max-width: 400px`, `--radius-lg`, `16px` inset) on `medium`+.
   - Gesture: Tapping body expands `AppFullAudioPlayerSheet`; swipe-down or close button stops playback and dismisses.
2. **Video PiP Mini-Player (Web):**
   - `320×180px` (`16:9`), `--radius-lg`, `--shadow-3`, `--z-mini-player`, bottom-end `16px` inset (stacks above audio mini-player if both exist, or pauses audio on video play).
   - Hover/focus overlay (`--scrim` @ `0.55`): Play/Pause, Expand back to `/watch/:id`, Close.

---

## 54. `AppReaderSurface` (`app-reader-surface`)

### Purpose & Scope
Unified reading canvas for Bible Reader, Book Reader, and Article Reader.

### Visual & Behavioral Spec
- Applies `[data-reader-theme='auto|paper|sepia|night']` (Web) / `ReaderThemeData` (Flutter) to set `--reader-bg`, `--reader-fg`, `--reader-muted`, `--reader-border` with `180ms ease` transition.
- Applies user typography tokens (`fontFamily`, `fontSize: 14–28px`, `lineHeight: 1.4/1.65/1.95`, `letterSpacing: -0.02/0/0.04`).
- Measure: `AppMaxWidthBox(reading: 720px)` in 1-column mode; expands to `1080px` (`medium`/`expanded`) in 2–3 column paginated spread mode.
- Double-tap word lookup (`DoubleTapDictionaryArea`) opens Dictionary `AppModalSheet` without interfering with text selection.

---

## 55. `AppReaderChrome` (`app-reader-chrome`)

### Purpose & Scope
Distraction-free auto-hiding top bar and bottom progress/navigation footer for readers.

### Anatomy & Behavior
- **Top Bar (`56px`, `--z-sticky`):** Uses `--reader-bg` (frosted `--blur-sm`) + bottom `1px solid --reader-border`. Shows book/chapter title (`titleMd`, tappable to open TOC/Book-Chapter picker) + `AppIconButton`s (Search, Bookmarks, Audio/Parallel, Appearance `Aa`).
- **Bottom Footer (`max-width: 720px` centered floating pill on `medium`+, edge-to-edge bar on `compact`):** Prev/Next chapter or spread buttons (`AppIconButton(sm)`), `labelMd` (`tabular-nums`) page/chapter readout, and `3px` `AppProgress(linear)`.
- **Immersive Toggle:** Single tap on reading body toggles chrome visibility smoothly (`--dur-normal`); keyboard `ArrowLeft`/`ArrowRight` turns spreads/chapters on Web.

---

## 56. `AppReaderAppearanceSheet` (`app-reader-appearance-sheet`)

### Purpose & Scope
Unified typography and paper-theme customizer shared by Bible, Book, and Article readers.

### Anatomy & Composition
Built on `AppModalSheet` (Mobile & compact Web) or anchored `AppPopover` (`340px` wide on Web `medium`+):
1. **Paper Theme Row:** 4 interactive swatch cards (`Auto`, `Paper`, `Sepia`, `Night`) showing real `--reader-bg` / `--reader-fg` preview + `2px solid --accent` selected ring.
2. **Font Size:** `AppStepperSlider` (`14–28px`, step `1`, live preview).
3. **Line Spacing & Columns:** `AppSegmentedControl` for Compact (`1.4`) / Standard (`1.65`) / Relaxed (`1.95`), plus `1` / `2` / `3` column toggle on `medium`+.
4. **Font Family:** `AppListTile` opening inline drill-down font browser (grouped by script `en`/`ta`/`hi`/`te`/`ml`/`kn`) with live specimen card (`AppSkeleton` while loading) and `AppDownloadButton` for SIL OFL CDN fonts.

---

## 57. `AppSelectionBar` (`app-selection-bar`)

### Purpose & Scope
Floating contextual action bar when the user selects verse(s) or book/article text.

### Anatomy & Behavior
- `--z-popover`, bg `--surface-elevated`, border `1px solid --surface-border`, `--radius-lg`, `--shadow-2`, padding `6px 8px`.
- Row 1 (or single horizontal row): 3 quick-pick `24px` highlight circles (`[4, 2, 0]` from `HighlightPalette`, `40px` tap target) + `palette` `AppIconButton(sm)` (opens `AppHighlightColorPicker`) + vertical `AppDivider` + Copy, Note, Share, Define `AppIconButton(sm)`s.
- Collision Positioning: Anchors `10px` above selection rect; flips below if within `64px` of top bar; clamps horizontally within viewport (`12px` margin). Dismisses on `Escape`, outside tap, or cleared selection.

---

## 58. `AppHighlightColorPicker` (`app-highlight-color-picker`)

### Purpose & Scope
Full 28-swatch highlight color selector inside `AppModalSheet` or `AppPopover`.

### Anatomy & Behavior
- 4 rows (Light, Soft, Base, Deep) × 7 columns (`AppColorTheme` accents) using `HighlightPalette`.
- Each swatch: `32×32px` circle (`44px` hit target), `1px solid --surface-border`, centered `18px` checkmark (`#111827` or `#FFFFFF` via `0.45` luminance threshold) on active color, plus bottom "Remove highlight" `AppButton(ghost, sm)` when text is already highlighted.

---

## 59. `AppNoteEditorSheet` (`app-note-editor-sheet`)

### Purpose & Scope
Create, edit, or delete study notes attached to Bible verses or book passages.

### Anatomy & Behavior
- Built on `AppModalSheet(title: "Note")`:
  - Quoted reference block: `--surface-variant` bg, `3px` inline-start `--accent` bar, `--radius-sm`, padding `10px 12px`, `bodySm` italic excerpt (`maxLines: 3`) + reference caption (`labelMd` `--on-surface-muted`).
  - Editor: `AppTextField(multiline: true, minLines: 4, maxLines: 10, autofocus: true, placeholder: "Write your note...")`.
  - Sticky `footer`: Left `AppButton(ghost, danger, "Delete")` (only when editing existing note, triggers `AppDialog(danger)` confirmation) + Right `AppButton(filled, "Save")` (disabled when empty/unchanged).
  - Unsaved changes guard: Dismissing with dirty text prompts `AppDialog("Discard changes?")`.
