# Shared mobile search layout

This prototype is intentionally not wired to a user-facing screen. It reuses
the unchanged `PillSearchField` from the filter-sheet work (#587) and gives
feature screens a bounded viewport with field, controls, and body slots.

- **Empty:** the field and feature chip rows sit as a unit near the vertical
  center. The optional history or tips area remains scrollable below.
- **Accepted query:** the same field and controls dock in place. The same
  available body expands upward, preserving any caller-owned scroll
  controller. The layout never triggers search, clears text, changes focus,
  announces a result count, or navigates.
- **Keyboard or limited height:** pass `keyboardVisible` from the context
  above the resizing `Scaffold`. The layout docks immediately, constrains its
  controls to a scrollable region, and does not apply the keyboard inset twice.
  Reduced-motion mode also updates without animation.

## Route adapters after #587

1. **Bible** (`BibleSearchScreen`): use the existing controller and one
   screen-owned `FocusNode`. Replace the current AppBar field and duplicate
   search action with the pill (initial autofocus off). Use the scope/version
   bar as controls. Dock when `state.hasSearched` or a route-prefilled query
   will submit; use the existing clear operation and preserve version/scope.
   Keep direct-reference handling and navigation exactly as now; render a
   direct reference above the results within the body, not in the chip region.
   Place instructional text in a bounded, scrollable body for large type.
2. **Media** (`SearchScreen`): keep the text and focus controllers, per-mode
   history, existing scroll and explicit reset, and selection bar. Pass the
   existing Videos/Shorts/Moments and sorting chips as controls, and the
   controller’s history/loading/error/results state as the body. Derive docking
   from the active mode's accepted query (video `hasSearched`, Moments’
   non-idle query state), including quick topics and history submissions. A
   draft or rejected query must not dock except while the keyboard is visible.
   Preserve explicit keyboard dismissal, route scope and special search
   shortcuts; do not introduce a new autofocus path.
3. Preserve reading order (field, chips, content). Feature-level live regions
   should announce a result count or status change, not re-announce the whole
   list when the layout animates.

Add route-level tests for Bible references and prefills, media history and
quick topics, both modes' clear/reset behavior, tall chips, keyboard, and
screen-reader labels before rollout. The prototype widget tests cover the
same field and scroll identity through animation, reduced motion,
and keyboard space at 320 dp with 2× text.
