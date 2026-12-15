# Component Specifications — 03: Layout, Navigation & Disclosure (22–30)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/core/layout/` & `lib/shared/ui/navigation/`) & Angular 22 (`apps/web/src/app/core/layout/` & `src/app/shared/ui/navigation/`)

---

## 22. `AppShell` (`ResponsiveScaffold` / `app-main-shell`)

### Purpose & Scope
Top-level application chrome shared by all routes. Coordinates `AppTopBar`, `AppBottomNav`, `AppNavRail`/`AppSidebar`, `AppMiniPlayer`, `AppFab`, and bottom safe-area clearance.

### Adaptive Layout Rules
- **`compact` (`< 600px`):**
  - Body fills viewport; `AppBottomNav` fixed at bottom (`64px + safe-area-inset-bottom`) on root tabs (`kRootTabs`), hidden on fullscreen players/shorts or pushed detail routes (`BottomBarVisibilityService`).
  - `AppMiniPlayer` docks directly above `AppBottomNav` (or bottom safe area when nav is hidden).
- **`medium` (`600–839px`):**
  - Sticky `AppTopBar` (`56px`) + fixed/sticky left `AppNavRail` (`76px`).
  - Hamburger menu toggles `240px` overlay drawer (`--z-drawer`, `--shadow-3`) with `--z-drawer-backdrop` scrim (`--barrier`); closes on `Escape`, backdrop tap, or route navigation.
- **`expanded` (`>= 840px`):**
  - Sticky `AppTopBar` (`56px`) + sticky inline left sidebar toggling between `76px` (rail) and `240px` (expanded sidebar), state persisted in `localStorage`.

### Functional API & Slots
- **Slots:** `topbarStart`, `topbarCenter` (defaults to `AppSearchBar(topbar)`), `topbarEnd`, `body`, `miniPlayer`, `floatingAction`.
- **Behavioral Contract:** Exposes computed CSS custom property `--bottom-clearance` (and Flutter inherited inset) equal to `bottomNavHeight + miniPlayerHeight` so scrollable lists, `AppToast`, and `AppFab` never collide with docked chrome.

---

## 23. `AppTopBar` (`app-top-bar`)

### Purpose & Scope
Primary page header on Mobile (`AppBar` replacement) and global shell header on Web `medium`/`expanded`.

### Anatomy & Measurements
- Height: `56px` (+ top safe-area inset on Mobile).
- Background: `--surface` (Light) / `--bg` (Dark/AMOLED), bottom `1px solid --surface-border`, `elevation: 0` (`surfaceTintColor: transparent`).
- Inline padding: `16px` (`compact`), `24px` (`medium`+).
- Title: `titleLg` (`18px`, `600`, `maxLines: 1`, ellipsis), optional `bodySm` subtitle.

### Functional API & Behavior
- **Inputs:** `title?: string`, `subtitle?: string`, `actions: { id, icon, label, badgeCount?, primary?, onClick }[] = []`, `pinned: bool = true`, `elevateOnScroll: bool = false`.
- **No Leading Back Arrow (Mobile):** Always sets `automaticallyImplyLeading: false` so titles align flush with `16dp` margins (`AGENTS.md`).
- **Narrow Viewport Collapse (`< 360px`):** When `ScreenClass.needsCollapsedActions` is `true` and `actions.length > 2`, keep at most 1 primary action visible and move remaining actions into a trailing `AppIconButton(more_vert)` opening `AppMenu`.

---

## 24. `AppBottomNav` (`app-bottom-nav`)

### Purpose & Scope
Primary root-tab navigation on `compact` viewports (`< 600px`).

### Anatomy & Measurements
- Height: `64px + env(safe-area-inset-bottom)`.
- Background: `--surface`, top `1px solid --surface-border`, `--z-bottom-nav`.
- Destinations: **5–6 primary tabs max** (equal flex columns, **no horizontal scrolling**): Videos, Shorts, Bible, Library, Words, You.
- Item anatomy: `44×30px` active indicator pill (`--accent-soft`, `--radius-pill`), `24px` icon (`FILL 1` + `--accent` active; `FILL 0` + `--on-surface-muted` inactive), `4px` gap, `labelSm` (`11px`, `maxLines: 1`, ellipsis).

### Behavioral & Accessibility Spec
- **Re-tap Active Tab:** Tapping the currently active tab scrolls its root list smoothly to the top (`scrollToTop`).
- **Visibility Animation:** Slides smoothly (`translateY(100%)`, `--dur-emphasis`) when hidden for fullscreen media.
- **Accessibility:** `<nav aria-label="Primary navigation">`, active link sets `aria-current="page"`.

---

## 25. `AppNavRail` & `AppSidebar` (`app-nav-rail`)

### Purpose & Scope
Left-hand navigation on `medium` (`76px` rail + `240px` overlay drawer) and `expanded` (`76px` <-> `240px` collapsible sidebar).

### Anatomy & Measurements
- **Rail (`76px`):** Centered vertical items (`padding: 8px 4px`), `56×32px` active pill (`--accent-soft`), `24px` icon, `labelSm` below; `1px` right `--surface-border`.
- **Expanded Sidebar / Drawer (`240px`):** Grouped sections (`Primary`, `Library & Study`, `You`, optional `Admin`) separated by `AppDivider`, section label `labelMd` (`--on-surface-muted`, `padding: 12px 16px 4px`), rows `40px` height (`padding: 0 12px`, `--radius-md`, `12px` icon-label gap).
- **Scrolling:** Internal vertical scroll with `overscroll-behavior: contain` and thin themed scrollbar.

---

## 26. `AppTabs` (`app-tabs`)

### Purpose & Scope
In-page section switching (Library: Books/Articles/Songs; Search: All/Videos/Books/Channels; Channel Detail: Videos/Shorts/About; Downloads).

### Anatomy & Measurements
- Height: `44px` (`underline`), `40px` (`pill`), inline gap `4px` (`underline`) or `8px` (`pill`).
- `underline`: bottom `1px solid --surface-border` track + `2px` `--accent` active indicator bar sliding over `--dur-normal`.
- `pill`: active tab bg `--accent-soft`, fg `--accent`, `--radius-pill`.
- Label: `labelLg` (`14px`, `600`), optional leading `18px` icon and trailing `AppBadge(sm)`.

### Functional API & Accessibility
- **Inputs:** `tabs: { id: string, label: string, icon?, badgeCount? }[]`, `activeId: string`, `variant: 'underline' | 'pill' = 'underline'`, `scrollable: bool = true`.
- **Outputs:** `(tabChange)`.
- **Accessibility:** `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`; roving `tabindex` with `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation.

---

## 27. `AppSectionHeader` (`app-section-header`)

### Purpose & Scope
Consistent heading row above carousels, grids, and settings cards.

### Anatomy & Measurements
- Padding: `16px 0 12px` (or `24px 0 12px` for major sections).
- Left: `headlineMd` (`20px`, `600`) or `titleLg` (`18px`, `600`) title + optional `bodySm` muted subtitle (`2px` gap).
- Right: optional `AppButton(ghost, sm)` ("See all" + `chevron_right` icon).

### Behavioral & 320px Safety
- Title column uses `flex: 1; min-width: 0` (`Expanded` in Flutter) so long translated titles wrap cleanly to 2 lines without colliding with the trailing action button at `320px`.

---

## 28. `AppAccordion` (`app-accordion`)

### Purpose & Scope
Collapsible disclosures (video description box, book TOC chapters, Bible study concept details, settings/FAQ sections).

### Anatomy & Functional API
- **Inputs:** `title: string`, `subtitle?: string`, `expanded: bool = false`, `variant: 'card' | 'flush' = 'card'`, `disabled: bool = false`.
- **Outputs:** `(expandedChange)`.
- **Tokens:** `card` wraps in `AppCard(outlined, padding: none)`; header min-height `48px`, padding `12px 16px`, trailing `expand_more` (`20px`) rotating `0deg -> 180deg` (`--dur-fast`); content padding `0 16px 16px`, smooth reveal (`--dur-normal`, instant under reduced motion).
- **Accessibility:** Header is a `<button aria-expanded="true|false" aria-controls="...">`.

---

## 29. `AppMaxWidthBox` & 30. `AppResponsiveGrid`

### `AppMaxWidthBox` (`app-max-width-box`)
- **Inputs:** `variant: 'reading'(720) | 'standard'(1080) | 'player'(1280) | 'ultra'(1600) = 'standard'`, `padded: bool = true`.
- **Behavior:** Centers child horizontally (`margin-inline: auto; width: 100%; max-width: <variant>px`), applies `padding-inline: 16px` (`compact`) / `24px` (`medium`+) when `padded=true`.

### `AppResponsiveGrid` (`app-responsive-grid`)
- **Inputs:** `preset: 'feed'(320) | 'shorts'(150) | 'books'(150) | 'audio'(170) | 'channels'(300) | 'bibleManager'(340)`, `gap: 'sm'(12) | 'md'(16) = 'md'`, `compactSingleColumn: bool = true` (`false` for `shorts`, `books`, `audio`).
- **Behavior:** Uses `SliverGridDelegateWithMaxCrossAxisExtent` (Flutter) / `grid-template-columns: repeat(auto-fill, minmax(<extent>px, 1fr))` (Web). Never accepts raw `crossAxisCount`.
