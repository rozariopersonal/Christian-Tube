# Audio action touch targets

- Flutter: use `ActionIconButton` for labelled standalone icon actions. It reserves a non-overlapping 48 dp layout box and leaves the icon artwork independent of that box. The mini player keeps its filled play/pause affordance, the queue and close actions stay secondary, and queue removal uses the theme's error color and an explicit label.
- Angular: use `ca-button` for text actions (filled, tonal/outlined/ghost, or danger) and `ca-icon-button` for labelled icon actions (filled, tonal/standard, or danger). Compact desktop variants stay compact; coarse-pointer controls reserve at least 48 CSS px. Use the opt-in `.icon-btn.action-target` for native links that navigate, rather than replacing them with buttons.
- Use a wrapping toolbar or a horizontal scroll region for crowded actions. Do not overlap hit areas or enlarge passive glyphs to increase the target.

## Deliberate exceptions

- Passive queue counts, badges, and filter chips are not standalone actions and are unchanged.
- The mini player's reserved height is unchanged; vertical decoration and spacing were tightened. Its lower action row remains horizontally scrollable. The separate download/progress control and reorder drag grip retain their specialized interactions.
- Fixed web player docks, immersive overlays, modal-shell internals, and older `.icon-btn` users are not subject to a global resize. Migrate those direct actions only after testing their own layout.
