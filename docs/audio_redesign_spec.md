# Modern Audio Redesign — Product & Technical Specification

> **Status**: Approved Implementation Contract (Supersedes `audio-experience-beta` / `docs/audio_experience_spec.md`)  
> **Scope**: Flutter Client (`apps/mobile` — Android, iOS enablement, Flutter Web), Angular Web App (`apps/web`), Backend API & Prisma Schema (`apps/backend`), and Data Ingestion / CI Pipeline (`tool/`, `.github/`).  
> **Normative Keywords**: **MUST**, **MUST NOT**, and **REQUIRED** denote release-blocking requirements. No unresolved alternatives in this document are delegated to individual widgets.

---

## 1. Executive Vision & Product Decisions

### 1.1 Vision: YouTube Music–Inspired Unified Audio-as-Video-Twin

Christian Tube Audio is redesigned as a first-class, modern listening experience modeled on the clarity, speed, and tactile ergonomics of **YouTube Music**, while deeply unified with Christian Tube's video, channel, and Bible study ecosystem (**Audio-as-Video-Twin**).

Listening and watching are not siloed worlds:
- **Unified Personal Library**: Likes, Watch Later, History, Followed Channels, and custom **Playlists** (`UserPlaylist`) seamlessly hold both **Audio** and **Video** items across Mobile and Web.
- **Seamless Audio ↔ Video Continuity**: Linked tracks expose an instant **`Audio | Video`** toggle in Now Playing, and on mobile, locking the screen during a video automatically hands off to background audio (**Screen-Off Video ↔ Audio Handoff**) and resumes video on unlock.
- **Standalone Audio as First-Class Citizens**: Songs, CFC archive sermons, and audio-only series/tracks work identically everywhere (discovery, search, playlists, likes, watch later, downloads, sharing) without requiring a linked `youtubeVideoId`.
- **Graceful Offline-First Mode (Mobile)**: Losing connectivity never blocks listening; Audio automatically surfaces a `"You're offline · Showing downloads"` banner and promotes verified local downloads to the top of Home and Library.

### 1.2 Core Product Decisions

1. **Single-Row Scoped Home (`/audio`)**: Minimal top bar (`Audio`, Filter, Search), subtle token-driven top gradient, and a **single horizontally scrollable pill row** (`All · Following · Sermons · Teaching · Songs · Library`).
2. **YT Music Discovery Cadence**: Home surfaces **Listen again** (compact square tiles with progress bars), **Quick picks** (4-row 1-tap track list with `Play all`), **From followed channels**, **Featured series**, and **Recently added**.
3. **Tap-Only Filter Sheet**: Filters live in an adaptive bottom sheet with **3 chip sections** (**Language**, **Topic**, **Bible Book**), live result count, and **zero text inputs**. Specific chapter/verse queries are handled naturally in Search.
4. **Unified Shared Library (`/audio?view=library`)**: Combines 4 smart auto-playlists (**Liked**, **Watch Later**, **Downloads** [mobile only], **History**), **Your Playlists** (`+ New Playlist`, backend-synced for Audio & Video), and **Followed Channels** (shared `ChannelService` + new **Audio** tab in `ChannelDetailScreen`).
5. **YT Music Album Hero & Smart Completion**: Series, Channel, and Playlist detail views use a centered album hero with circular actions (`Download`, `+ Playlist`, `Play/Resume`, `Save`, `Share`), clean track rows with animated equalizer for the active track, inline search shown **only when `> 12` tracks**, and smart `≥ 95%` auto-played checkmark with `"Mark as played / unplayed"` toggle.
6. **Tactile Mini-Player & 3-Tab Now Playing**: Persistent slim Mini-Player supports swipe left/right to skip tracks, swipe down to stop & dismiss, and tap to expand. Full Now Playing features the conditional top **`Audio | Video`** toggle, horizontal action pill strip, 5 transport controls, and an **in-place 3-tab bottom drawer** (`UP NEXT` | `SCRIPTURE` | `RELATED`).
7. **Single Playback Authority & Media Exclusivity**: One application-scoped `AudioPlayerController` arbitrates all playback intent, focus blockers, timers, and queues. Active Shorts and full-length video always exclude app audio (except during an authorized Screen-Off Video ↔ Audio Handoff).
8. **Zero Speaker / Person-Credit Classification**: Strictly eliminated across the entire stack (see §1.3).
9. **DB-First Scalable Backend v2**: Audio metadata is served from PostgreSQL (`GET /api/audio/*?contractVersion=2`) with SQL-level filtering, `pg_trgm` search, Redis/Upstash caching, and stateless HMAC-signed cursors. Clients **MUST NOT** read `releases/audio/*.json` directly as a catalog path.
10. **Full Web Parity (`apps/web`)**: The Angular web application achieves functional and visual parity, including Audio.com stream resolution via `contractVersion=2`, `navigator.mediaSession`, keyboard shortcuts, YT Music Web Desktop layout, and unified cross-device sync.

### 1.3 Zero Speaker / Person-Credit Classification Policy

Audio **MUST NOT** include person-credit / speaker classification, filters, ranking, bylines, labels, or generated attribution anywhere in the system:

- **Database**: Drop `speaker` / person-credit columns from Prisma `AudioSeries` and `AudioTrack`. Clear legacy person-credit values from `UserPlayback` rows where media type is audio (the generic column remains only for non-Audio backward compatibility).
- **Local SQLite**: During schema upgrade, clear obsolete speaker columns in local tables; the client **MUST NEVER** read or write them.
- **API**: Omit person-credit fields from both v1 compatibility responses and v2 DTOs.
- **Media Metadata**: Omit `artist` from Flutter `MediaItem` (`AudioBackgroundHandler`) and omit `artist` from Web `navigator.mediaSession.metadata`. Use track title, series title as `album`, and canonical `Channel` name where appropriate — **never** substitute a channel name as a person-credit field.
- **UI, Search & Sharing**: Absent from all cards, track rows, headers, filters, search ranking, grouping, share text, and accessibility/semantic labels. Literal names inside original titles or editorial descriptions are preserved; attribution-only generated text is stripped during ingestion.
- **Canonical Channel Identity**: `Channel` (publisher/ministry identity) remains a first-class, valid entity.

### 1.4 Content Taxonomy

Taxonomy separates orthogonal concepts cleanly:

| Field | Allowed Values & Invariants |
| --- | --- |
| `entityType` | `track`, `series`, `channel`, `editorialCollection`, `playlist` |
| `contentKind` | Track: `sermon`, `bibleTeaching`, `song`, `other` |
| `teachingSubtype` | Optional descriptive ID (e.g., `exposition`, `topical`); never a person identity |
| `collectionType` | Series: `series`, `album`, `archive` |
| `contentKinds` | Series/channel summary: distinct `contentKind` values of member tracks |
| `channelId` | Nullable canonical publisher/channel ID; independent of `contentKind` |
| `topics` | Stable topic IDs with localized display labels |
| `languages` | Non-empty normalized BCP-47/ISO language code array (`und` only if genuinely unknown) |
| `scriptureReferences` | Structured `{ bookId, startChapter, startVerse?, endChapter, endVerse?, label }` |
| `publishedAt` | Nullable UTC ISO-8601 publication timestamp |
| `sequence` | Stable 1-based track order within a series; tie-break by `track.id` |

### 1.5 Platform Capability Contract

| Capability | Android | iOS (Enablement Gate) | Flutter Web | Angular Web (`apps/web`) |
| --- | --- | --- | --- | --- |
| Discover, Search, Library, Playlists, Sync | Required | Required | Required | Required |
| Native File Downloads & Offline-First Mode | Required | Required (after native verification) | Hidden | Hidden |
| Cached Catalog / Saved Metadata Offline | Required | Required | Best effort (IndexedDB) | Best effort (IndexedDB/SW) |
| Background / Lock-Screen Audio | Required (`AudioBackgroundHandler`) | Native verification required | Best effort | Best effort (`navigator.mediaSession`) |
| Screen-Off Video ↔ Audio Handoff | Required | Required (after native verification) | Not applicable | Not applicable |
| System / Headset / Keyboard Controls | Required | Required | Media Session + Keyboard | Media Session + Keyboard |
| Shorts / Video Exclusivity | Required | Required | Required | Required |

Missing capabilities **MUST** hide their controls and empty states cleanly. Web **MUST NEVER** advertise native downloads or download progress. Browser autoplay rejection **MUST** leave the player paused with `"Tap Play to continue"` and never loop retries.

---

## 2. Information Architecture, Canonical Routes & YouTube Music Visual/Component System

### 2.1 Canonical Routes & Navigation Rules

| Destination | Route | Navigation Behavior |
| --- | --- | --- |
| Audio Home / Library | `/audio` (`?view=home\|library&scope=all\|following\|sermon\|bibleTeaching\|song`) | Root tab; pill switching uses route replacement (no history stack bloat) |
| Audio Search | `/audio/search` | `context.push`; query, `type`, and filters in query params |
| Series Detail | `/audio/series/:id` | `context.push` |
| Standalone / Shared Track | `/audio/tracks/:id` (`?t=seconds`) | `context.push`; seeks draft on explicit Play only (never autoplays) |
| Channel Detail (Shared) | `/channels/:id` (with new **Audio** tab) & `/audio/channel/:id` alias | `context.push` |
| Playlist Detail (Unified) | `/playlists/:id` & `/audio/playlists/:id` | `context.push`; supports Audio & Video items |
| Editorial Collection | `/audio/collections/:id` | `context.push` |
| Browse / Shelf See All | `/audio/browse` | `context.push`; `scope`, `entityType`, `sort`, filters in query params |
| Smart Lists | `/audio/liked`, `/audio/watch-later`, `/audio/downloads`, `/audio/history`, `/audio/followed` | `context.push` |
| Now Playing & Filter Sheet | Adaptive modal / bottom sheet | Overlays current route; does not alter Audio route identity |
| Playback Settings | `/settings` (Playback section) | `context.push` from player/menu |

**Strict Navigation & Universal Back Compliance (`AGENTS.md`)**:
- **Zero On-Screen Back Arrows**: No `AppBar`, `SliverAppBar`, or HUD may render a manual back arrow (`automaticallyImplyLeading: false` everywhere). Search delegates return `null` from `buildLeading`.
- **Push over Go**: All drill-downs use `context.push(...)`. `context.go(...)` is reserved for root tab switching and deep-link roots.
- **Universal Back Order**: `ShellBackHandler` resolves Back in strict hierarchy: (1) dismiss keyboard IME → (2) dismiss active modal/sheet/Now Playing → (3) exit active Short/fullscreen video → (4) pop pushed route → (5) orphaned subpage parent fallback (`/audio/*` → `/audio`) → (6) tab history unwind → (7) double-tap exit on `/feed`.
- **Audio Route Identity**: Strictly `path == '/audio' || path.startsWith('/audio/')`. Opening Now Playing over Bible remains a Bible route.
- **Voice-Feedback Control**: Shell floating voice-feedback button is hidden on all `/audio` routes.

### 2.2 Audio Home (`/audio`) — YouTube Music Layout

Ordered top-to-bottom within `MaxWidthBox(maxWidth: 1080)`:
1. **Subtle Top Gradient**: Token-derived gradient (`context.accent.withValues(alpha: 0.12)` fading to `context.tokens.background`) behind the header.
2. **Minimal Top Bar**: Title `Audio` flush at 16dp, trailing `Filter` icon button (with active filter count badge when non-empty) and `Search` icon button.
3. **Single Pill Row**: Horizontally scrollable single-select chips: `All` · `Following` · `Sermons` · `Teaching` · `Songs` · `Library`.
   - Selecting `Library` switches `view=library` in place.
   - Selecting any content scope (`All`, `Following`, `Sermons`, `Teaching`, `Songs`) switches `view=home` and scopes the discovery shelves below.
   - Active Filter Chips (from the Tap-Only Filter Sheet) appear as removable pills directly beneath when active.
4. **Offline Strip (Mobile Only, Conditional)**: When offline, auto-surfaces `"You're offline · Showing downloads"` with a quick link to Downloads and promotes downloaded tracks to the top.
5. **Listen Again**: Horizontal carousel of compact square artwork tiles (`120–140dp`) with bottom linear progress bars (`>= 95%` shows checkmark badge). Always personal; unaffected by browse filters.
6. **Quick Picks**: YT Music 4-row vertical track list (horizontally paged in columns of 4 on compact, or 2-column grid on `medium`/`expanded`) with header `Quick picks` and `Play all` pill button. Tapping any row starts 1-tap playback immediately (creating a frozen queue from the displayed Quick Picks list).
7. **From Followed Channels**: Horizontal shelf / responsive grid of recent audio releases from channels followed via `ChannelService` (omitted when user follows no channels with audio).
8. **Featured Series**: Curated editorial series shelf (max 10 preview items + `See all`). Omitted if editorial data is unavailable.
9. **Recently Added**: Deterministic newest tracks/series shelf (always available as fallback when editorial shelves are absent; never labeled "Popular" without a documented backend signal).

### 2.3 Unified Shared Library (`/audio?view=library`)

1. **4 Smart Auto-Playlists** (2×2 compact grid on `compact`, 4-column row on `medium`/`expanded`):
   - **Liked** (synced `liked` / `audio_liked` unified across Audio & Video)
   - **Watch Later** (synced `watch_later` unified across Audio & Video)
   - **Downloads** (Mobile only — hidden on Web; shows verified track count & storage bytes, labeled `"On this device"`)
   - **History** (synced `audio_history`, 200-item cap, clearable with tombstones + watermark)
2. **Your Playlists**: Header with `+ New Playlist` button (opens centered `AlertDialog` on `medium`+ / scrollable sheet on `compact`), followed by user-created `UserPlaylist` rows showing artwork collage, title, item count (Audio + Video), and overflow rename/delete.
3. **Followed Channels**: Horizontal avatar strip + `See all` powered by shared `ChannelService`. Tapping a channel opens `ChannelDetailScreen`, which now includes a dedicated **Audio** tab alongside Videos/Shorts.

### 2.4 Tap-Only Filter Sheet

- Opened from the Home or Search Filter icon.
- Adaptive container: scrollable bottom sheet on `compact`, centered modal (`maxWidth: 640`, max height 90%) on `medium`/`expanded`.
- **Zero Text Inputs**: Strictly 3 chip sections:
  1. **Language** (multi-select OR chips; empty = all languages)
  2. **Topic** (multi-select OR chips from catalog taxonomy)
  3. **Bible Book** (tappable OT/NT grouped chips, canonical books 1–66; chapter/verse refinement is handled naturally in Search)
- **Footer**: Live result count preview (`"Show 42 results"` / `"Apply"`) + `Reset` button. Edits remain draft until `Apply`; backdrop/swipe dismiss discards drafts.
- Dimensions combine with `AND`; values within a dimension combine with `OR`.

### 2.5 Series, Channel & Playlist Detail

- **YT Music Album Hero**: Centered square artwork (stable 1:1 ratio, skeleton + neutral placeholder), title, concise metadata line (collection type, language(s), track count, total duration — zero speaker byline), expandable description, and a **centered circular action bar**:
  - `Download` (mobile only; reflects aggregate state: Download / Pause / Progress / Verified)
  - `+ Playlist` (adds series/track to any `UserPlaylist`)
  - `Play / Resume` (primary elevated circular button using `colorScheme.primary`)
  - `Save` (bookmark/like series)
  - `Share` (canonical deep link)
- **Inline Search**: Rendered **only when `tracks.length > 12`**. Filters locally (case-insensitive Unicode match on title & scripture reference) without calling the backend.
- **Clean Track Rows**: Track number or animated equalizer bars (when active & playing), title, concise context (duration + scripture pill if present), smart **`≥ 95%` auto-played checkmark**, and overflow menu (`Play next`, `Add to queue`, `+ Playlist`, `Watch Later`, `Mark as played / unplayed`, `Download` [mobile], `Share`).
- **Play All vs. Row Play**: `Play all` always enqueues all playable tracks in full series sequence order (ignoring inline search). Row Play freezes the currently visible playable list.

### 2.6 Slim Persistent Mini-Player & YT Music Now Playing

**Slim Persistent Mini-Player** (owned by `MainLayoutScreen`, height measured and reserved so content is never obscured):
- Displays square artwork, track title, series/channel subtitle, thin top linear progress bar, and `Play/Pause` button.
- **Gestures**:
  - **Tap body**: Expands YT Music Now Playing.
  - **Swipe Left / Right**: Skips to Next / Previous track in queue (with subtle haptic feedback & direction cue).
  - **Swipe Down**: Stops playback, flushes progress, clears active session/timer, and dismisses the Mini-Player.
- **Visibility Matrix**:
  - Visible on all Audio routes, Feed, Bible/Books/Articles (non-fullscreen), Profile, Settings, Search, and Shorts Grid.
  - Hidden during Active Short, Full-Length Video Watch, Fullscreen Reader (reader menu exposes `Now Playing`), and when Now Playing itself is open.

**YT Music Full Now Playing**:
- Adaptive container: full-height scrollable sheet on `compact`; centered modal (`maxWidth: 640`, max height 90%) on `medium`/`expanded` (or split layout on Web Desktop — see §2.7).
- **Top Bar**: Drag handle / dismiss chevron-down, conditional segmented **`Audio | Video`** toggle (rendered **only** when `track.youtubeVideoId != null`), and overflow menu (`Playback settings`, `Go to series`, `Go to channel`).
- **Artwork & Metadata**: Large rounded artwork, track title, series/channel subtitle.
- **Horizontal Action Pill Strip** (horizontally scrollable, 48dp touch targets):
  `Like` · `+ Playlist` · `Watch Later` · `Scripture` (conditional) · `Speed` (`0.75×`–`2×`) · `Sleep` (`Off/15m/30m/45m/60m/End of track`) · `Download` (mobile only) · `Share`
- **Scrubber**: Elapsed / remaining timestamps; disabled/hidden gracefully for unseekable sources.
- **5 Transport Controls**: `Previous` · `Rewind 10s` · `Play/Pause` (primary) · `Forward 30s` · `Next`.
- **3-Tab In-Place Bottom Drawer**:
  - **`UP NEXT`**: Repeat (`Off` / `All` / `One`) and Shuffle toggles, source badge, current track, draggable `Up next` list (with keyboard/a11y `Move earlier`/`Move later`), `Clear up next`, and expandable `Previously played`.
  - **`SCRIPTURE`**: Structured scripture references for the active track with preview metadata and 1-tap **"Read in Bible"** launch (closes Now Playing modal first, pushes Bible at the reference, respects navigation playback preference).
  - **`RELATED`**: Same-series tracks, same-channel audio, and topic-matched tracks (1-tap Play or `Add to queue`).

### 2.7 Web Desktop Parity (`apps/web` — Angular)

- **Layout**: YT Music Web Desktop shell — persistent **left navigation rail** (`Home`, `Library`, `Playlists`, `Channels`), centered max-width content column with Quick Picks grid & horizontal carousels, and a **full-width persistent bottom player bar** (left: Play/Pause/Prev/Next + time; center: artwork, title, Like/+Playlist; right: Volume, Repeat, Shuffle, Speed, Sleep, Queue drawer toggle).
- **Split Now Playing Drawer**: Expanding the bottom bar opens a full-viewport overlay with artwork + **`Audio | Video`** toggle on the left pane and the **3-tab panel (`UP NEXT` | `SCRIPTURE` | `RELATED`)** on the right pane.
- **Audio.com Stream Fix**: Uses `GET /api/audio/stream/:id?contractVersion=2` returning JSON `StreamResolution` (eliminating CORS/redirect failures on direct Audio.com URLs).
- **Browser Media Session & Keyboard Shortcuts**: Integrates `navigator.mediaSession` (metadata without `artist`, action handlers for `play`, `pause`, `previoustrack`, `nexttrack`, `seekbackward`, `seekforward`, `seekto`). Keyboard shortcuts (disabled when focus is in an input/textarea): `Space`/`K` (Play/Pause), `J`/`L` (`-10s`/`+30s`), `Shift+N`/`Shift+P` (Next/Prev), `M` (Mute), `R` (Repeat), `S` (Shuffle), `Escape` (Close overlay).

### 2.8 `AGENTS.md` Responsive, Theme & Accessibility Contract

- **ScreenClass**: Exclusively `ScreenClass.of(context)` (`compact < 600`, `medium 600–839`, `expanded >= 840`) via `LayoutBuilder` / `MediaQuery.sizeOf`. Zero inline width ternaries.
- **Width Caps**: All scrollable content wrapped in `MaxWidthBox(maxWidth: 1080)` with `<= 24dp` outer padding. Grids use `SliverGridDelegateWithMaxCrossAxisExtent` (min tile width `320dp` for cards, `150dp` for compact square tiles) — never bare `fixedCrossAxisCount`.
- **100% Tokenized Theme**: Every color comes from `context.tokens` or `Theme.of(context).colorScheme`. Zero raw `Colors.*`, zero `Color(0x...)`, zero `Brightness.dark ? ... : ...` color ternaries. Supports Light, Dark, AMOLED (true black `tokens.surface`/`background`), and all 7 `AppColorTheme` accents.
- **Typography & Overflow**: Material 3 `textTheme`, body text `>= 13` logical px, zero fixed-height text containers, zero `RenderFlex` overflows at `320`, `600`, `840`, and `1400dp` at max system text scale.
- **Accessibility**: Minimum `48dp` hit targets, semantic labels without person-credit fields, reduced motion support, focus restoration on modal close.

---

## 3. State Management, Single-Authority Playback Arbiter & Screen-Off Video ↔ Audio Handoff

### 3.1 Architecture & Controller Ownership

Widgets are thin, dumb presenters (< ~500 lines/file) reading immutable state from controllers:

| Controller / Service | Responsibility | Lifetime |
| --- | --- | --- |
| `AudioPlayerController` | Sole playback arbiter: `AudioPlayerState`, queue, repeat/shuffle, focus blockers, timers, source generations, handoff state | Application |
| `AudioNavigationPlaybackController` | Route-change listener (`Audio` ↔ non-`Audio`), Shorts/Video focus coordination, Screen-Off Handoff orchestration | Application |
| `AudioBackgroundHandler` | Custom `audio_service` `BaseAudioHandler` bridging lock-screen/headset commands directly into `AudioPlayerController` | Application (Mobile) |
| `AudioHomeController` | Selected pill (`view`, `scope`), active filters, Listen Again / Quick Picks / Shelves projections, offline banner state | Root Audio |
| `AudioSearchController` | Debounced query (300ms), `requestGeneration`, per-type cursors, recent 20 local queries | Search route |
| `AudioSeriesController` / `AudioChannelController` / `AudioPlaylistController` | Detail metadata, inline search (`> 12` tracks), played/progress/download projections | Detail route |
| `AudioLibraryController` | Smart auto-playlists (Liked, Watch Later, Downloads, History), `UserPlaylist` CRUD, followed channels | Audio Library |
| `AudioDownloadService` / `AudioLocalLibrary` / `AudioLocalStore` | Durable snapshots, `.part` resumable downloads, file verification, offline reconciliation | Application |
| `UserPreferenceService` / `UserSyncService` | Field-LWW preferences, coalesced outbox, tombstones, watermarks, identity isolation | Application |

### 3.2 Single-Authority Playback Arbiter

`AudioPlayerController` owns an immutable snapshot containing:
- `sessionId`, `sessionRevision`, `commandRevision`, `sourceLoadGeneration`
- `desiredIntent`: `playing` | `paused`
- `engineStatus`: `idle` | `loading` | `buffering` | `ready` | `completed` | `error`
- `queue`: frozen `List<QueueEntry>` (each with unique `queueEntryId`), `queueIndex`, `originalOrder` (for Shuffle), `repeatMode` (`off` | `all` | `one`), `isShuffled`, `sourceDescriptor`
- `blockers`: `Set<FocusBlocker>` with unique ownership tokens (`shorts`, `watchVideo`, `systemInterruption`, `outputDisconnected`)
- `handoffSession`: nullable `VideoAudioHandoffState` (`videoId`, `trackId`, `alignmentOffsetSeconds`, `wasPlayingOnPause`, `trackChangedDuringBackground`, `pausedOnLockScreen`)
- `position`, `duration`, `bufferedPosition`, `speed`, `sleepTimer` (`mode`, `deadlineUtc`, `boundQueueEntryId`), `error`

**Invariant**: Engine playback (`engine.play()`) is permitted **if and only if**:
1. `desiredIntent == playing`
2. `sourceLoadGeneration` matches the latest command
3. `blockers.isEmpty`
4. A non-dismissed session exists
5. Platform audio focus is granted

Every `await` boundary re-checks all 5 invariants. `AudioPlaybackService` **MUST NEVER** call `play()` autonomously on system interruption end; all OS/headset/notification events route through `AudioBackgroundHandler` → `AudioPlayerController`.

### 3.3 Repeat, Shuffle & Frozen Queue Semantics

- **Frozen Queue**: Tapping a track freezes a snapshot of the displayed playable tracks (window capped at 200 items centered around `selectedIndex`: `start = min(max(0, selectedIndex - 50), loadedCount - 200)` for paginated lists). Subsequent browsing, pagination, or remote sync **never** mutates the active queue.
- **Repeat Modes**:
  - `off`: Advances sequentially; stops paused at end of final entry.
  - `all`: Wraps from final entry back to index `0` at `0:00`.
  - `one`: Loops the active entry from `0:00` on natural completion (explicit `Next` still advances to the next entry).
- **Shuffle**:
  - Enabling Shuffle preserves the active `queueEntryId` at index `0` (or current position), stores `originalOrder`, and Fisher-Yates shuffles all upcoming entries deterministically.
  - Disabling Shuffle restores `originalOrder` while keeping the currently active `queueEntryId` selected without interrupting playback.
- **Smart Completion (`≥ 95%`)**:
  - A track is marked played/completed when engine completion fires OR `duration > 0 && position >= duration * 0.95` (or within `min(5s, 5% of duration)`).
  - Explicit replay of a completed track starts at `0:00`. Users may manually toggle `"Mark as played"` / `"Mark as unplayed"`, which updates `UserWatchItem` (`audio_playback.completed`) and syncs cross-device.
- **Playback When Leaving Audio**:
  - Controlled by `UserPreference.audioNavigationPlayback` (`keepPlaying` [default] | `pause`).
  - Applies **only** on committed `Audio → non-Audio` transitions. Pausing during a load cancels pending autoplay cleanly.

### 3.4 Screen-Off Video ↔ Audio Handoff (Mobile)

Enables seamless background listening when a user locks their phone or backgrounds the app while watching a video that has a matched audio twin.

- **Preference**: `UserPreference.videoBackgroundAudioHandoff` (`bool`, default `true`), synced cross-device and toggled in `/settings` → Playback (`"Continue video as background audio"`).
- **Pre-Resolution (Zero Async Lag on Pause)**:
  - When `VideoPlayerScreen` initializes for `youtubeVideoId`, it eagerly calls `GET /api/audio/track-by-youtube/:videoId?contractVersion=2` (or checks local cache) and caches `_matchedAudioTrack` + `alignmentOffsetSeconds` in memory.
- **Handoff on `AppLifecycleState.paused` (Synchronous Entry)**:
  1. Triggered **only** if: `videoBackgroundAudioHandoff == true`, video is actively playing (not user-paused), `_matchedAudioTrack != null`, and no system blocker prevents audio.
  2. Compute target audio position:
     `audioPos = clamp(videoPos + (alignmentOffsetSeconds ?? 0), 0, trackDuration)`
  3. Pause/suspend the video player synchronously and atomically transfer focus ownership from `watchVideo` to the handoff audio session (no audible overlap, no gap-resume of an unrelated prior queue).
  4. `AudioPlayerController` loads `_matchedAudioTrack` at `audioPos` with `desiredIntent = playing` and claims the Android/iOS foreground media service via `AudioBackgroundHandler`, displaying lock-screen controls (without `artist`).
  5. Record `handoffSession` with `videoId`, `trackId`, `alignmentOffsetSeconds`, `pausedOnLockScreen = false`, `trackChangedDuringBackground = false`.
- **While Screen Is Off**:
  - If the user pauses from the lock screen/headset, set `handoffSession.pausedOnLockScreen = true`.
  - If the user skips to a different track from the lock screen, set `handoffSession.trackChangedDuringBackground = true`.
  - If the sleep timer expires, pause audio and invalidate handoff auto-resume.
- **Resume Back to Video on `AppLifecycleState.resumed`**:
  1. If `handoffSession == null`, do nothing.
  2. If `trackChangedDuringBackground == true`: Keep the user in Audio playback (do not yank them back to the old video); clear `handoffSession`.
  3. Otherwise, compute target video position:
     `videoPos = max(0, audioPos - (alignmentOffsetSeconds ?? 0))`
  4. Pause & release background audio service, re-acquire `watchVideo` focus blocker, seek `VideoPlayerScreen` to `videoPos`.
  5. If `pausedOnLockScreen == true` or sleep timer expired: leave video **paused** at `videoPos`. Otherwise, resume video playback seamlessly at `videoPos`.
  6. Clear `handoffSession`.
- **In-Player `Audio | Video` Toggle**:
  - Uses the exact same timeline mapping (`videoPos = audioPos + (alignmentOffsetSeconds ?? 0)` and inverse) with explicit focus handoff so media never overlaps. When `alignmentOffsetSeconds` is null on a linked video, manual `Video` switch opens at `0:00` labeled `"Open related video"` unless timelines are declared aligned.

---

## 4. Offline Storage, Pinned `AudioLocalStore`, Resumable `.part` Downloads & Offline-First Mode

### 4.1 Durable Pinned Metadata (`AudioLocalStore`)

- Native mobile uses a versioned SQLite/structured `AudioLocalStore` (Web uses IndexedDB for cached catalog/library metadata only, never file downloads).
- **Mandatory Snapshots**: Before any download transfer begins, `AudioLocalStore` MUST persist a durable `TrackSnapshot` and (if `seriesId != null`) `SeriesSnapshot`:
  - `trackId`, `seriesId?`, `title`, `seriesTitle?`, `channelId?`, `channelName?`, `contentKind`, `languages[]`, `sequence?`, `durationSeconds?`, `scriptureReferences[]`, `artworkPath?`, `sourceDescriptor`, `metadataRevision`, `localRelativePath`, `mimeType`, `expectedBytes?`, `checksum?`, `verifiedBytes`, `downloadStatus`, `downloadedAt`.
  - Zero person-credit columns (any legacy columns are cleared on migration and never read/written).
- **Pinning Invariant**: Snapshots referenced by downloads, likes/saves, playlists, active queue, or history are **pinned** and MUST NEVER be evicted by catalog cache pruning.
- **Cold Offline Start**: `AudioLocalStore` alone MUST power cold offline startup, listing, and playback of downloaded tracks without requiring any network call or optional catalog mirror.
- **Device vs. Account Scope**: Downloaded audio files and their file registry live in device scope (`"On this device"`). Signing out hides account-scoped library/history/playlists without deleting downloaded files.

### 4.2 Resumable `.part` Download Lifecycle

1. **Pre-Flight**: Validate mobile capability, source availability, deduplicate by `(trackId, mediaRevision)`. Single-track downloads start immediately; series/bulk downloads show a confirmation dialog with eligible count, known total bytes (or `"Size unavailable"`), skipped count, and metered-network warning if applicable.
2. **Transfer**: Persist `queued` state + pinned snapshot, then download sequentially to `<trackId>.part`.
3. **HTTP Range Resume**: Resume partial downloads using `Range: bytes=<offset>-` **only** when the server `ETag`/`Last-Modified` validator matches. On `416`/mismatch/revision change, truncate and restart safely — never append incompatible bytes.
4. **Verification & Atomic Commit**: Verify expected byte length/checksum (when provided) and basic audio container header, then atomically rename `.part` → final file and mark `completed`. Never mark a `.part` file offline-ready.
5. **Lifecycle Controls**:
   - `Pause`: Retains `.part` bytes.
   - `Cancel pending`: Cancels unfinished jobs and deletes their `.part` files; preserves already completed tracks.
   - `Retry failed`: Retries only failed items.
   - `Process restart`: Incomplete `downloading` entries transition to `paused` (never silently resume on metered networks); surface `"Resume downloads"`.
   - `Storage full`: Pause remaining queue, surface `"Manage storage"`, never falsely mark completed.
6. **Active-File Deletion**: Deleting a file currently open by the playback engine prompts `"Pause playback and remove download"` → pauses/flushes/unloads source → deletes file → removes registry only after filesystem success → retains queue & progress (user can stream when online).
7. **Startup Reconciliation**: Runs off the UI thread. Missing or corrupt files transition to `unavailable`/`failed` with `Redownload`. Never fall back to streaming while offline.

### 4.3 Graceful Offline-First Mode (Mobile)

- Connectivity monitor feeds `AudioHomeController` and `AudioLibraryController`.
- When offline:
  - Audio Home automatically displays a non-blocking banner: **`"You're offline · Showing downloads"`** with a quick tap target to `/audio/downloads`.
  - Verified downloaded tracks and series are promoted to the top of Home (`Listen again` and `Downloaded for offline`) so 1-tap playback works immediately.
  - Non-downloaded remote tracks show an explicit offline disabled state rather than spinning indefinitely.
  - Cached catalog/search snapshots explicitly display `"Offline results"` / `"Cached results"` with last refresh timestamp. Authoritative `404`/`403` errors are never masked as cached content.

---

## 5. Backend Prisma Schema, Scalable v2 API Contract, Redis Caching & Stateless Cursors

### 5.1 Prisma Schema Additions & Migrations

#### A. Audio v2 Models (`apps/backend/prisma/schema.prisma`)
- **`AudioSeries`**:
  - Drop `speaker` column.
  - Add `collectionType` (`series` | `album` | `archive`), `contentKinds String[]`, `languages String[]`, `channelId String?` (FK → `Channel`), `metadataHash String`, `metadataRevision Int`, `latestPublishedAt DateTime?`.
  - Indexes: `@@index([channelId])`, `@@index([latestPublishedAt(sort: Desc), id])`, GIN index on `languages`, `contentKinds`, and `pg_trgm` GIN index on `title`.
- **`AudioTrack`**:
  - Drop `speaker` column.
  - Add `contentKind` (`sermon` | `bibleTeaching` | `song` | `other`), `teachingSubtype String?`, `languages String[]`, `sequence Int?`, `channelId String?`, `youtubeVideoId String?`, `alignmentOffsetSeconds Int?`, `scriptureReferences Json` (array of structured ranges), `scriptureBookIds Int[]` (indexed for fast SQL filtering), `topicIds String[]`, `sourceProvider String`, `sourceKey String`, `downloadAllowed Boolean`, `seekable Boolean`, `streamable Boolean`, `unavailableReason String?`, `metadataHash String`, `publishedAt DateTime?`.
  - Indexes: `@@index([seriesId, sequence, id])`, `@@index([channelId, publishedAt(sort: Desc), id])`, `@@index([youtubeVideoId])`, `@@index([contentKind, publishedAt(sort: Desc), id])`, GIN indexes on `languages`, `topicIds`, `scriptureBookIds`, and `pg_trgm` GIN index on `title`.
- **`AudioTopic`** & **`AudioEditorialCollection`** / **`AudioEditorialCollectionItem`**:
  - Stores validated taxonomy topics (with localized labels) and ordered editorial shelves (`memberEntityType`: `series` | `track`, `ordinal`, `activeFrom`, `activeTo`, `revision`).
- **PostgreSQL `pg_trgm` Extension**:
  - Enabled in migration (`CREATE EXTENSION IF NOT EXISTS pg_trgm;`) for fast, indexed substring and fuzzy title/description search without full-table scans.

#### B. Unified `UserPlaylist` & `UserPlaylistItem` (Audio + Video)
- **`UserPlaylist`**:
  - `id String @id @default(cuid())`
  - `userId String` (FK → `User`, cascade delete)
  - `title String` (max 120 chars)
  - `description String?`
  - `isDeleted Boolean @default(false)`
  - `clientUpdatedAt DateTime`
  - `createdAt DateTime @default(now())`
  - `updatedAt DateTime @updatedAt`
  - `@@index([userId, isDeleted, updatedAt(sort: Desc)])`
- **`UserPlaylistItem`**:
  - `id String @id @default(cuid())`
  - `playlistId String` (FK → `UserPlaylist`, cascade delete)
  - `mediaType String` (`'audio'` | `'video'`)
  - `mediaId String` (`AudioTrack.id` or `Video.id`)
  - `position Int` (ordering index)
  - `payloadJson Json?` (sanitized v2 display snapshot for offline/deleted resilience)
  - `isDeleted Boolean @default(false)`
  - `clientUpdatedAt DateTime`
  - `createdAt DateTime @default(now())`
  - `@@unique([playlistId, mediaType, mediaId])`
  - `@@index([playlistId, isDeleted, position])`
- **Legacy `UserPlayback` Cleanup Migration**:
  - `UPDATE "UserPlayback" SET speaker = NULL WHERE ...` (clear person-credit values for audio rows while leaving non-audio rows intact).

### 5.2 Scalable v2 API Contract (`?contractVersion=2`)

All listing endpoints **MUST** filter and paginate in PostgreSQL (zero full-table in-memory loads), accept `contractVersion=2`, default `limit=30` (max `100`), and return `{ revision, snapshotId, items, total, nextCursor, isComplete }`.

| Endpoint | Purpose & Contract |
| --- | --- |
| `GET /api/audio/catalog?contractVersion=2` | Returns `capabilities: { audioContractVersion: 2, supportedPreferenceFields, supportedUserItemTypes, supportsPlaylists: true }`, `revision`, `scopes`, `topics[]`, `books[]` (1–66 with counts), and ordered shelf descriptors (no full tracklists). |
| `GET /api/audio/home?contractVersion=2` | Returns scoped Home payload (`quickPicks[]`, `featuredSeries[]`, `recentlyAdded[]`, optional `fromFollowedChannels[]` when authenticated) filtered by `scope`, `languages`, `topics`, `bookId`. |
| `GET /api/audio/browse?contractVersion=2` | Paginated SQL-filtered browse (`scope`, `entityType`, `languages`, `topics`, `bookId`, `sort`, `cursor`, `limit`). |
| `GET /api/audio/series/:id?contractVersion=2` | Complete `SeriesDetail` with ordered `tracks[]` (`sequence ASC, id ASC`), `revision`, and unavailable track reasons. |
| `GET /api/audio/tracks/:id?contractVersion=2` | Full `Track` DTO + nullable `seriesSummary`, `channelSummary`, and `relatedTracks[]`. |
| `GET /api/audio/channels/:id/tracks?contractVersion=2` | Paginated channel audio episodes (`languages`, `sort=newest\|oldest`, `cursor`). |
| `GET /api/audio/collections/:id/items?contractVersion=2` | Revision-pinned ordered editorial collection members. |
| `GET /api/audio/search?contractVersion=2` | `pg_trgm` + structured filter search (`q`, `type=all\|series\|track\|channel`, `contentKinds`, `languages`, `topics`, `bookId`, `chapter`, `verse`, `cursor`). `type=all` returns up to 5 previews per group with exact group totals and no shared cursor. |
| `GET /api/audio/stream/:id?contractVersion=2` | Returns JSON `StreamResolution` (`{ trackId, streamUrl, expiresAt, seekable, contentType, fallbackUrls, metadataRevision, youtubeVideoId, alignmentOffsetSeconds }`). Resolves Audio.com URLs server-side for CORS-safe Web & Mobile playback. (`v1` preserves existing redirect behavior.) |
| `GET /api/audio/track-by-youtube/:videoId?contractVersion=2` | Returns matched `Track` + explicit `alignmentOffsetSeconds` (or `404 NOT_FOUND`) for Screen-Off Handoff and `Audio \| Video` toggle. |
| `GET/POST/PATCH/DELETE /api/user/playlists` | Authenticated CRUD for unified `UserPlaylist` and `UserPlaylistItem` (`POST /api/user/playlists/:id/items`, `PATCH /api/user/playlists/:id/reorder`, `DELETE /api/user/playlists/:id/items/:itemId`). |

**Capability Verification Rule**: Clients **MUST** inspect `capabilities.audioContractVersion == 2` before parsing v2 payloads; an older server returning HTTP 200 with a v1 body is treated as unsupported capability, never an empty v2 catalog.

### 5.3 Redis / Upstash `CacheService` Strategy

- **Namespace**: `'audio'` in `CacheService` (Redis / Upstash with graceful bypass if Redis is unavailable).
- **Cache Keys**: Deterministically keyed by `audio:v2:<endpoint>:<revision>:<canonicalSortedParamsHash>`.
- **TTLs**:
  - `catalog`, `home` (unauthenticated slices), `series/:id`, `collections`: `15 minutes` (or until invalidated).
  - `browse`, `search` (public): `5 minutes`.
  - `stream/:id`: Cached strictly below provider expiry (`min(5m, ttl - 60s)`), never caching expired URLs.
- **Invalidation**: Sync pipeline calls `CacheService.invalidateNamespace('audio')` (or bumps the global `audio:revision` key) atomically upon completing a PostgreSQL sync, guaranteeing zero stale reads after ingestion.

### 5.4 Stateless HMAC-Signed Cursors & Standard Errors

- **Cursor Format**: `base64url(JSON({ rev, fp, sort, lastVal, lastId, exp })) + "." + HMAC-SHA256(payload, CURSOR_SECRET)`.
  - `rev`: catalog/collection revision.
  - `fp`: SHA-256 fingerprint of normalized filter/query/sort parameters.
  - `exp`: UTC epoch seconds (`now + 15 minutes`).
- **Validation**:
  - Tampered signature or malformed payload → `400 INVALID_FILTER`.
  - Expired `exp`, mismatched `rev`, or mismatched `fp` → **`409 CURSOR_EXPIRED`** (client preserves displayed rows and offers `"Refresh results"` without mutating any active playback queue).
- **Standard Error Envelope**: `{ code, message, retryable, requestId }` using `400 INVALID_FILTER`, `401 AUTH_REQUIRED`, `403 ACCESS_DENIED`, `404 NOT_FOUND`, `409 CURSOR_EXPIRED` / `REVISION_CHANGED`, `410 SOURCE_REMOVED`, `429 RATE_LIMITED` (with `Retry-After`), `5xx RETRYABLE_SERVER_ERROR`.

---

## 6. Unified Cross-Device User Sync v2

### 6.1 Normalized User State (`UserWatchItem`, `UserPreference`, `UserPlaylist`)

All user mutations flow through `UserSyncService` (single coalesced outbox, server-clock offset adjustment, identity isolation). `AudioSyncService` is reduced to a thin compatibility facade over `UserSyncService`.

- **`UserWatchItem` Types** (per-item atomic LWW with `isDeleted` tombstones):
  - `audio_playback`: per-track `{ positionSeconds, durationSeconds?, completed, lastListenedAt }`
  - `audio_history`: per-track `{ lastListenedAt }` + sanitized v2 display snapshot (200-item visible cap)
  - `audio_saved_track` / `audio_liked`: liked/saved audio tracks (unified with video Likes)
  - `audio_saved_series`: saved audio series
  - `watch_later`: unified Watch Later list accepting both `video` and `audio` items (`payloadJson.mediaType`)
- **`UserPreference` Fields** (field-level LWW via `fieldTimestamps` and backend `PREF_FIELDS` allowlist):
  - `audioNavigationPlayback`: `'keepPlaying'` (default) | `'pause'`
  - `audioPlaybackSpeed`: `0.75 | 1.0 | 1.25 | 1.5 | 1.75 | 2.0` (default `1.0`)
  - `videoBackgroundAudioHandoff`: `boolean` (default `true`)
  - `audioHistoryClearBefore`: monotonic UTC epoch ms (internal watermark, no Settings UI)
- **`UserPlaylist` Hydration**:
  - `GET /api/user/state` returns `{ preferences, fieldTimestamps, audioPlayback, audioSavedTracks, audioSavedSeries, audioLiked, watchLater, audioHistory, audioHistoryClearBefore, playlists: UserPlaylistWithItems[], tombstones }`.

### 6.2 Tombstones, Watermarks & Merge Rules

- **History Recording & Clearing**:
  - A track enters `audio_history` after 10 seconds of actual playback (or completion of a shorter track). Repeated plays update one row.
  - Clearing history enqueues monotonic `audioHistoryClearBefore = max(existing, serverAdjustedNow)` **before** per-item tombstones. Any history item with `lastListenedAt <= audioHistoryClearBefore` is filtered out on all devices; clearing history never deletes playback progress, likes, playlists, or downloads.
- **Cloud Restore Guard**:
  - Cold start always restores paused from local `AudioStorageService` first (zero network blocking).
  - A dismissed session writes a local `sessionDismissed` marker; background cloud pulls **MUST NOT** resurrect a dismissed session or autoplay.
  - Remote `audio_playback` updates the local per-track progress map silently, and may update the active restored session **only** if the session is untouched since cold restore (no local play/pause/seek/queue command and no active focus-resume token).
- **Identity & Guest Handoff**:
  - All local stores and outboxes are namespaced by `userId` or a device guest ID (never a shared guest email).
  - Sign-out / account switch pauses audio, flushes to the outgoing identity, invalidates in-flight async callbacks, and loads the new identity's local state.
  - Guest sign-in performs a one-time idempotent merge (retaining newer account edits and tracking provenance so handoff never repeats).
- **Old-Server Compatibility**: Missing preference fields from an older backend never overwrite valid local preferences; unsupported fields are stored locally and not retried endlessly.
- **Retry Contract**: Acknowledge/evict on `2xx` or permanent `400/404/422`; pause outbox on `401` retaining ops; retry `408/429/5xx` with bounded exponential backoff.

---

## 7. Data Ingestion & Sync Pipeline

### 7.1 Idempotent Ingestion (`metadataHash` & `sequence`)

- The releases repository (`releases/audio/`) remains the authoritative editorial/data sync source for the backend, **never** a direct client read path.
- Each ingested `AudioSeries` and `AudioTrack` computes a deterministic SHA-256 `metadataHash` over its canonical v2 fields (excluding timestamps).
- During sync (`tool/sync_audio` / backend sync job):
  - Rows whose `metadataHash` is unchanged are skipped (fast incremental upserts).
  - `sequence` is assigned deterministically (1-based) from explicit track order with `track.id` tie-break.
  - Person-credit fields in source JSON are stripped; attribution-only generated text is removed while literal names in original titles/prose are preserved.
  - Structured `scriptureReferences` are parsed and validated against canonical Bible books `1–66` and indexed into `scriptureBookIds`.
  - Editorial collections are validated for unique IDs, existing members, homogeneous `memberEntityType`, localized labels, active dates, and explicit ordinals. Invalid collections are quarantined with an operator-visible warning without failing valid discovery data.

### 7.2 Approved Legacy Category Mapping

Archive and YouTube source categories are mapped strictly via editorial rules (never inferred from titles or person names):

| Legacy Source Category | Target `contentKind` |
| --- | --- |
| `Songs` | `song` (series `collectionType = album`) |
| `Verse By Verse`, `Bible Survey` | `bibleTeaching` |
| `General Sermons`, `Christian Living`, `Foundations`, `The Church`, `Discipleship`, `Family & Home`, `Conferences`, `Daily Devotions` | `sermon` |
| `Multilingual`, `YouTube`, unmapped | `other` (unless explicit per-track metadata classifies it) |

`other`-kind tracks remain searchable and reachable via their Channel, and are excluded from misleading teaching shelves. Sync emits a **mapping audit report** summarizing counts per `contentKind` and any unmapped/quarantined records.

### 7.3 Asset Revision & CI Workflow

- **Asset URLs**: All hosted artwork/data URLs are built through `GitHubDataService` using `ReleaseRevision` (`?rv=<revision>` from `releases/manifest.json`). Never hardcode CDN hosts or repo names in feature code.
- **CI Workflow**:
  1. Validate `releases/audio/**` schema, taxonomy mappings, editorial collections, and zero person-credit leakage.
  2. Verify `releases/manifest.json` `revision` was bumped whenever hosted audio metadata or artwork changed.
  3. Run backend sync against PostgreSQL (upserting changed `metadataHash` records, emitting mapping report).
  4. Invalidate Redis `'audio'` cache namespace atomically upon sync success.

---

## 8. Acceptance Matrix (A01–A40)

Every scenario below is a release requirement and MUST be verified at the appropriate test boundary (unit, controller, widget, backend integration, web E2E, or Maestro).

| ID | Scenario | Given / When / Then Acceptance Criteria |
| --- | --- | --- |
| **A01** | First Audio Visit & YT Music Home | **Given** a fresh user with no preferences, **When** they open `/audio`, **Then** Home renders minimal top bar, single pill row (`All · Following · Sermons · Teaching · Songs · Library`) defaulting to `All`, Listen Again / Quick Picks / Featured Series / Recently Added, with zero onboarding gate and zero speaker labels. |
| **A02** | Tap-Only Filter Sheet & Scope Switching | **Given** a user on `/audio`, **When** they open the Filter sheet, select Language + Topic + Bible Book chips (zero text inputs) and tap Apply, **Then** live count updates before Apply, filtered results display with removable chips, and switching to an incompatible scope clears incompatible filters with a visible announcement. |
| **A03** | Debounced Search & Independent Cursors | **Given** a user on `/audio/search`, **When** they type rapidly, switch between `All`/`Series`/`Tracks`/`Channels`, and paginate, **Then** 300ms debounce + `requestGeneration` ensures only the latest response wins, each tab keeps an independent HMAC cursor, and zero duplicate or reordered rows appear. |
| **A04** | Frozen Queue Isolation | **Given** a user taps a Quick Picks or Search track to play, **When** they paginate, change query, or refresh discovery afterward, **Then** the active frozen queue (capped at 200-item window) and its item count remain completely unchanged. |
| **A05** | Series Detail Hero, Inline Search (`> 12`) & Play All | **Given** a series with `> 12` tracks, **When** the user filters locally via inline search and taps row Play vs. `Play all` vs. `Download`, **Then** inline search appears only for `> 12` tracks, row Play freezes the filtered playable list, `Play all` enqueues the full ordered series, and `Download` targets all eligible tracks. |
| **A06** | Leave Audio with `Keep playing` | **Given** audio is playing and `audioNavigationPlayback == keepPlaying`, **When** the user navigates to Bible, Books, or Feed, **Then** audio continues uninterrupted and the slim Mini-Player remains visible (hidden only in fullscreen reader, where reader menu offers Now Playing). |
| **A07** | Leave Audio with `Pause audio` | **Given** audio is playing and `audioNavigationPlayback == pause`, **When** the user navigates from `/audio` to Bible or Settings, **Then** audio pauses once, progress flushes, session/queue remain intact, and returning to `/audio` does not autoplay. |
| **A08** | Pause During Source Load | **Given** a track is in `loading` state, **When** the user taps Pause or departs Audio with `Pause audio`, **Then** `sourceLoadGeneration` invalidates pending autoplay so audio never starts even if buffering finishes. |
| **A09** | Audio → Shorts Grid | **Given** audio is playing, **When** the user navigates to the Shorts Grid, **Then** ordinary departure preference applies (`keepPlaying` continues; `pause` pauses) and the grid adds no video focus blocker. |
| **A10** | Enter Active Short | **Given** audio is playing, **When** the user opens a community, local, or deep-linked Short, **Then** `shorts` focus blocker is acquired and app audio pauses before the Short becomes audible with zero overlap. |
| **A11** | Exit Short Resume Eligibility | **Given** audio was playing before entering a Short with `keepPlaying`, **When** the user exits the Short back to foreground with no other blockers, **Then** video releases ownership first and app audio resumes automatically. |
| **A12** | Stale Short Resume Invalidation | **Given** audio was paused by a Short, **When** the user manually pauses, changes preference, expires sleep timer, disconnects output, or switches account before exiting the Short, **Then** the resume token is invalidated and exiting the Short leaves audio paused. |
| **A13** | Composable System & Short Blockers | **Given** a phone call interrupts an active Short while audio has a pending resume token, **When** the call and Short end in either order, **Then** blockers compose with zero audio overlap and audio resumes only when all blockers clear and eligibility holds. |
| **A14** | Rapid Short → Watch Video Transition | **Given** an active Short is playing, **When** the user navigates directly to full-length `VideoPlayerScreen`, **Then** `watchVideo` blocker is acquired before `shorts` blocker releases so no transient app audio plays. |
| **A15** | User-Paused Video Retains Ownership | **Given** a user is on `VideoPlayerScreen` or an active Short, **When** they tap Pause on the video without leaving the player, **Then** video retains focus ownership and app audio stays blocked. |
| **A16** | Manual `Audio \| Video` Toggle (Aligned & Unaligned) | **Given** a track with `youtubeVideoId` in Now Playing, **When** the user taps the top `Video` toggle, **Then** the toggle is visible only when `youtubeVideoId != null`, seeks to `audioPos + alignmentOffsetSeconds` when aligned (or `0:00` when unaligned), pauses audio, and pressing Back leaves audio paused. |
| **A17** | Screen-Off Video ↔ Audio Handoff (Mobile) | **Given** `videoBackgroundAudioHandoff == true` and a video with a pre-resolved `_matchedAudioTrack` is playing, **When** the user locks the screen (`AppLifecycleState.paused`) and later unlocks (`AppLifecycleState.resumed`), **Then** background audio starts synchronously via `AudioBackgroundHandler` at `videoPos + offset`, and unlocking resumes video at `max(0, audioPos - offset)` unless paused or track-skipped on the lock screen. |
| **A18** | 3-Tab Drawer (`SCRIPTURE`) → Bible Reader | **Given** a track with scripture references in Now Playing, **When** the user opens the `SCRIPTURE` tab and taps `"Read in Bible"`, **Then** Now Playing closes before pushing Bible at that reference, departure rules apply only if underlying route was Audio, and Back returns cleanly. |
| **A19** | Sleep Timer Expiry Across States | **Given** a numeric or end-of-track sleep timer is active, **When** the deadline passes while paused, in a Short, or in native background, **Then** `desiredIntent` becomes `paused`, resume tokens invalidate, and the timer wins over any automatic resume. |
| **A20** | Speed Persistence & End-of-Track Timer Binding | **Given** audio is paused, **When** the user changes speed (`0.75×`–`2×`) or skips a track bound to `End of current track`, **Then** speed persists per identity without starting sound, and skipping cancels the bound timer with `"Sleep timer cleared"`. |
| **A21** | Repeat, Shuffle & Draggable `UP NEXT` Queue | **Given** an active multi-track queue in the `UP NEXT` tab, **When** the user toggles Repeat (`Off`/`All`/`One`), toggles Shuffle, reorders, removes current, or clears up next, **Then** `queueEntryId` identity stays stable, Shuffle preserves the active track and restores `originalOrder` when disabled, and `Clear queue` stops and dismisses. |
| **A22** | Mini-Player Gestures (Swipe Skip & Swipe Dismiss) | **Given** the slim Mini-Player is visible, **When** the user swipes left/right, **Then** it skips Next/Previous; **When** they swipe down to dismiss and restart the app, **Then** the dismissed session does not reappear while per-track progress and history remain resumable. |
| **A23** | Cold Start Restoration | **Given** a non-dismissed session persisted before app kill, **When** the app cold-starts, **Then** the session restores paused with intact queue, position, speed, and valid future timer (expired timers cleared), with zero transient focus tokens or autoplay. |
| **A24** | Smart `≥ 95%` Auto-Played & Manual Toggle | **Given** a track reaches `≥ 95%` of known duration (or engine completion for unknown duration), **Then** it displays the played checkmark and replays from `0:00` on explicit selection; **When** the user taps `"Mark as played / unplayed"`, **Then** completion state updates locally and syncs cross-device. |
| **A25** | Mixed-Availability Series Download | **Given** a series containing downloadable, already-downloaded, and unavailable tracks, **When** the user confirms series download, **Then** confirmation shows accurate eligible count, known bytes (or `"Size unavailable"`), and skipped count; partial failures allow `"Retry failed"` without re-downloading successes. |
| **A26** | Resumable `.part` Download Across Kill & Offline | **Given** a download is in progress to a `.part` file, **When** the app is killed and restarted offline, **Then** incomplete jobs appear as `paused` with `.part` bytes preserved (never marked offline-ready) and previously completed tracks play offline. |
| **A27** | Cold Offline Start & Offline-First Mode (Mobile) | **Given** ordinary catalog cache is evicted and the device is offline, **When** the user opens `/audio`, **Then** `"You're offline · Showing downloads"` appears automatically, pinned `AudioLocalStore` metadata lists and plays all verified downloads without SQLite catalog or network. |
| **A28** | Active Downloaded File Removal & Failure Handling | **Given** the player is playing a local downloaded file, **When** the user taps Remove download, **Then** the app confirms `"Pause playback and remove download"`, pauses/unloads, deletes the file, retains queue/progress, and on filesystem failure retains registry with `Retry`. |
| **A29** | Remote Removal & Corrupt/Missing Local File | **Given** a saved/downloaded track is removed remotely or its local file is corrupted/missing on startup reconciliation, **Then** UI shows truthful `"No longer available"` or `"Redownload"` without substituting another track or streaming offline. |
| **A30** | Unified Library, Custom Playlists & Offline Outbox | **Given** a user likes an audio track, adds Audio + Video items to a custom `UserPlaylist`, and follows a channel offline, **When** they sign in or reconnect, **Then** local-first state projects immediately, guest handoff merges once, outbox syncs via `UserSyncService`, and tombstones prevent resurrection. |
| **A31** | Old-Server Preference & Capability Guard | **Given** a backend omitting `audioContractVersion: 2` or a new preference field, **When** the client hydrates, **Then** existing local preferences are preserved, unsupported v2 controls are hidden, and unsupported fields are not retried endlessly. |
| **A32** | Delayed Remote Progress vs. Local Command | **Given** a delayed `/api/user/state` pull arrives after a local pause, seek, or track change, **When** merge executes, **Then** the local command wins, remote progress updates only the per-track map, and the active session is never overwritten. |
| **A33** | Remote Track Accepted on Untouched Cold Restore | **Given** a paused session untouched since cold start, **When** a newer server-clamped remote `audio_playback` arrives, **Then** the restored session updates atomically to a single-entry queue without autoplay. |
| **A34** | Account Switch Isolation During Load/Sync | **Given** audio is loading or outbox is syncing for Account A, **When** the user signs out or switches to Account B, **Then** audio pauses, Account A flushes, late Account A callbacks are discarded, Account A library/playlists hide, and device downloads remain intact. |
| **A35** | Full Web Parity (`apps/web` & Flutter Web) | **Given** a user on Desktop/Mobile Web, **When** they open Audio, **Then** YT Music desktop rail + bottom player + split 3-tab drawer render, Audio.com streams play via `contractVersion=2` JSON, `navigator.mediaSession` & keyboard shortcuts work, autoplay denial shows `"Tap Play to continue"`, and native download controls are absent. |
| **A36** | Scalable Backend v2, Redis Invalidation & `409 CURSOR_EXPIRED` | **Given** a paginated browse/search session on v2, **When** a cursor expires or sync invalidates the Redis `'audio'` namespace, **Then** the backend returns `409 CURSOR_EXPIRED`, UI preserves existing rows with `"Refresh results"`, and any active playback queue remains untouched. |
| **A37** | `AGENTS.md` Responsive & Accessibility Gate | **Given** viewports at `320`, `600`, `840`, and `1400dp`, landscape orientation, keyboard open, and max text scale, **When** every Audio screen and modal renders, **Then** zero `RenderFlex` overflows occur, `ScreenClass` switches NavigationBar/NavigationRail, lists cap at `MaxWidthBox(1080)`, modals cap at `640dp`, and body text is `>= 13px`. |
| **A38** | `AGENTS.md` Theme, AMOLED & Accent Compliance | **Given** Light, Dark, AMOLED, and all 7 `AppColorTheme` accents, **When** every Audio surface renders, **Then** 100% of colors resolve via `context.tokens`/`colorScheme` with zero raw `Colors.*` or `Brightness.dark` color ternaries and accessible contrast. |
| **A39** | Zero Speaker / Person-Credit Leakage | **Given** legacy speaker/person-credit values injected into releases JSON, SQLite, and `UserPlayback`, **When** ingested, queried via v1/v2 APIs, rendered in UI/semantics, shared, or sent to `MediaItem`/`navigator.mediaSession`, **Then** person-credit fields are 100% absent everywhere while canonical `Channel` identity remains intact. |
| **A40** | Universal Back, Deep Links & Zero Back Arrows | **Given** a deep-linked Audio child route with a nested modal and open keyboard, **When** the user triggers system/gesture/browser Back repeatedly, **Then** zero manual back arrows exist in any AppBar, Back unwinds keyboard → modal → route → logical `/audio` parent → tab history without accidental app exit. |
