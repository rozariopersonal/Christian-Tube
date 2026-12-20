# Selection controls: behavior and scope

| Surface | Selection contract | Activation |
|---|---|---|
| Global Search result type | One pressed filter in a named group; existing result type and URL state | Native button; click, Enter or Space |
| Library language | One pressed filter in a named group; All resets filtering | Native button; click, Enter or Space |
| Songbook languages | Independently pressed filters; All keeps the existing quick-language behavior | Native buttons; no tab or panel relationship |
| Shared chip | Filter/choice announces pressed state; momentary action/input does not; remove is a separate control | Native buttons with native disabled behavior |
| Shared tabs | One selected tab and one tab stop. Arrow keys follow reading direction and wrap; Home/End jump | Focus follows selection; Enter/Space also activate |
| Autoplay | Persistent on/off switch in Settings and Watch; native checked state is the source of truth | Native checkbox with switch semantics |
| Share Start at | Independent checkbox; not a switch | Native checkbox with accent token |

The first three surfaces filter the current result area. They are not tabs.
They use the existing pill styling; selection semantics also drive the selected
accent colors. The existing Ask AI panel tabs and radio choices are not migrated.

## Flutter follow-up (no mobile edits in this pass)

- Save to playlist: `save_to_playlist_sheet.dart` uses `CheckboxListTile` for
  Watch Later and saved playlist memberships.
- Share YouTube: `share_youtube_dialog.dart` uses `CheckboxListTile` for “Part of Songs”
  (SONG vs VIDEO for non-Short videos); retain the current controller and dialog flow.
- Search: `search_video_card.dart` draws its own selection marker and the
  screen/selection bar own the selection state and gestures.
- Profile, language, reader typography, Bible Search, and feed/search filters
  are covered by separate work. Avoid restyling or migrating those in parallel.
