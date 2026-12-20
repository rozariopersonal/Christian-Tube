# Component Specifications — 05: Data Display & Media Cards (42–50)

> **Master Spec:** [design-system-spec.md](../../design-system-spec.md)
> **Platforms:** Flutter (`apps/mobile/lib/shared/ui/media/`) & Angular 22 (`apps/web/src/app/shared/ui/data/` & `media/`)

---

## 42. `AppDataTable` (`app-data-table`)

### Purpose & Scope
Structured administrative and management tables (Admin Users, Channel Requests, Batch Sync logs).

### Anatomy & Responsive Behavior
- **`medium` / `expanded`:** Scrollable container (`overflow-x: auto`, `overscroll-behavior: contain`), bg `--surface`, border `1px solid --surface-border`, `--radius-lg`.
  - Sticky header (`--z-sticky`, bg `--surface-variant`, `44px` height, `labelMd` uppercase `--on-surface-muted`, sortable column arrows).
  - Rows: min-height `48px`, `12px 16px` cell padding, `1px solid --surface-border` bottom divider, hover `--surface-hover`.
- **`compact` (`< 600px`):** Automatically transforms into a vertical stack (`12px` gap) of `AppCard(outlined, padding: md)` key-value summary cards so no horizontal table scrolling is needed on phones.

### Functional API
- **Inputs:** `columns: { key, label, sortable?, align?, width? }[]`, `rows: T[]`, `sortBy?: string`, `sortDir: 'asc' | 'desc' = 'asc'`, `loading: bool = false`, `emptyTitle`, `emptyIcon`.
- **Outputs:** `(sortChange)`, `(rowClick)`.
- **States:** `loading` renders 5 `AppSkeleton(listTile)` rows; empty renders `AppEmptyState`.

---

## 43. `AppInfiniteScrollFooter` (`app-infinite-scroll-footer`)

### Purpose & Scope
Unified bottom sentinel and status footer for all paginated feeds (Videos, Shorts, Search, History, Channel Videos, Books).

### State Machine & Visuals
- `idle`: Invisible `1px` `IntersectionObserver` sentinel (`rootMargin: '240px'`) that emits `(loadMore)` once per page.
- `loading`: Centered `AppProgress(circular, md)` with `24px` vertical padding.
- `error`: Centered horizontal row (`bodySm` `--on-surface-muted` "Couldn't load more" + `AppButton(ghost, sm, "Retry")`).
- `end`: Centered `bodySm` `--on-surface-disabled` end-of-list caption with `24px` vertical padding (hidden if list has 0 items).

---

## 44. `AppVideoCard` (`app-video-card`)

### Purpose & Scope
Primary video card across Feed, History, Watch Later, Subscriptions, Channel Detail, Search, and Watch Recommendations.

### Variants & Anatomy
1. **`grid`** *(default on `medium`+ inside `AppResponsiveGrid(feed)`)*:
   - Top: `AppImage(16/9, radius: md, zoomOnHover: true)` inside `--scrim` frame.
     - Bottom-end (`8px` inset): `AppBadge(duration)` or `AppBadge(live)`.
     - Bottom edge (when `watchProgress > 0`): `3px` `AppProgress(linear)` (`--accent`).
   - Bottom (`12px` top gap): `Row` with `AppAvatar(card: 36px)` + `12px` gap + `Expanded` metadata column + trailing `AppIconButton(sm, more_vert)`.
     - Title: `titleSm` (`14px`, `600`, `maxLines: 2`, ellipsis).
     - Channel & meta: `bodySm` (`13px`, `--on-surface-muted`, `maxLines: 2`, e.g., `Channel Name · 12K views · 2 days ago`).
2. **`list`** *(default on `compact`)*:
   - Full-width `16:9` thumbnail (`--radius-md` inside `16px` page padding or edge-to-edge `--radius-none` in dense feeds) + same metadata row below.
3. **`compactRow`** *(Search results, Watch sidebar)*:
   - Horizontal `Row` (`12px` gap): `160px` wide `16:9` thumbnail (`120px` at `320px` viewport) + `Expanded` metadata column (`titleSm` 2 lines + `bodySm` 1 line channel + `bodySm` 1 line views/date) + trailing `AppIconButton(sm, more_vert)`.

### Shared chrome and intentional variants
- Flutter feed/grid, search, and watch recommendations use `MediaCardTitle` and
  `VideoThumbnailLabel`; the label sits at bottom-end and Live takes precedence
  over duration. Search retains multi-select/long press, and recommendations
  retain their denser horizontal row. All keep 16:9 media.
- Angular's shared video card uses `ca-avatar` (missing/broken image falls back)
  and passive `ca-badge` labels. Routes using the shared card inherit these changes
  without changing navigation, watch progress, or queue/menu actions.
- Flutter book/audio download cards reuse the two-line title bound (including
  book cards reached through Downloads search) without changing action pills.
  Library cover cards, Shorts, and other dedicated list layouts remain separate.

### Functional API & Behavior
- **Inputs:** `video: VideoSummary`, `variant: 'grid' | 'list' | 'compactRow'`, `watchProgress?: num`, `menuActions: MenuAction[]`.
- **Outputs:** `(selected)`, `(channelSelected)`, `(actionSelected)`.
- **Navigation Rule:** Clicking card navigates via `context.push('/watch/:id')` (Mobile) / router link (Web). Clicking `more_vert` stops propagation and opens `AppMenu` (Web) or `AppModalSheet` (Mobile compact).

---

## 45. `AppShortCard` (`app-short-card`)

### Purpose & Scope
Vertical `9:16` Shorts tile in Shorts grid, Home Shorts shelf, and Channel Shorts tab.

### Anatomy & Behavior
- `AppImage(9/16, radius: md, zoomOnHover: true)` over `--scrim`.
- Bottom 5-stop dark scrim gradient covering bottom `45%` of card.
- Overlay text (`padding: 10px`): `titleSm` (`--on-scrim`, `maxLines: 2`, ellipsis) + `labelMd` view count (`--on-scrim-muted`, `2px` gap).
- Optional top-end `AppIconButton(sm, immersive, more_vert)` on hover/focus.

---

## 46. `AppBookCard` (`app-book-card`)

### Purpose & Scope
Book cover tile in Library, Books catalog, and Search results.

### Anatomy & Behavior
- `AppImage(2/3, radius: md, fallbackSeed: book.id, zoomOnHover: true)` with `--shadow-1`.
- Optional bottom `3px` `AppProgress(linear)` reading progress bar + optional top-end `AppBadge(success, "Offline")` when downloaded.
- Below cover (`8px` top gap): `titleSm` title (`maxLines: 2`, ellipsis) + `bodySm` muted author (`maxLines: 1`, ellipsis).

---

## 47. `AppAudioCard` & 48. `AppAudioTrackTile`

### `AppAudioCard` (`app-audio-card`)
- `AppImage(1/1, radius: md, zoomOnHover: true)` with bottom-end `AppBadge(neutral, "<N> tracks")`.
- Below art (`8px` gap): `titleSm` series title (`maxLines: 2`, ellipsis) + `bodySm` speaker (`maxLines: 1`, ellipsis).

### `AppAudioTrackTile` (`app-audio-track-tile`)
- Built directly on `AppListTile`:
  - `leading`: Track number (`labelMd`, `tabular-nums`, `--on-surface-muted`) OR animated 3-bar equalizer icon (`--accent`) when currently playing (`static` bar icon under reduced motion).
  - `title`: Track title (`titleSm`, `--accent` when active).
  - `subtitle`: Speaker + duration (`bodySm`, `tabular-nums`).
  - `trailing`: `AppDownloadButton` + optional `AppIconButton(sm, more_vert)`.

---

## 49. `AppChannelCard` & `AppChannelFollowTile`

### `AppChannelCard` (`app-channel-card`)
- Built on `AppCard(outlined, padding: md, interactive: true)`:
  - Centered or horizontal layout: `AppAvatar(lg: 56px)`, `titleMd` channel name (`maxLines: 1`), `bodySm` muted subscriber/video counts (`maxLines: 1`), and `AppButton(filled "Subscribe" | tonal "Subscribed", sm)` (optimistic toggle, stops card click propagation).

### `AppChannelFollowTile` (`app-channel-follow-tile`)
- Built on `AppListTile`: `AppAvatar(md: 40px)` leading, channel name + video count, trailing `AppButton(sm)` Subscribe/Subscribed toggle. Used in Onboarding and Search.

---

## 50. `AppArticleCard` & `AppSongCard`

### Anatomy & Behavior
- Built on `AppCard(outlined, padding: md, interactive: true)`:
  - `titleMd` title (`maxLines: 2`, ellipsis).
  - `bodyMd` muted excerpt / first lyrics stanza (`maxLines: 2` compact, `3` expanded, ellipsis, `6px` top gap).
  - Footer row (`12px` top gap, `Wrap` safe at `320px`): `AppChip(sm)` language/category tag + `bodySm` muted read time or song number (`tabular-nums`) + optional bookmark `AppIconButton(sm)`.
