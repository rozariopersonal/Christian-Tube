# Versioned updates

Mobile and web release builds generate What's New history from version tags and
conventional commits. The app displays highlights introduced between the last
seen version and the installed version, including versions the user skipped.
Fresh installs record their current version without showing an upgrade notice.

Use `scripts/whats-new-highlights.json` to provide user-facing wording for a
commit. Its keys are unique commit SHA prefixes. Each entry needs a stable `id`,
`badge`, `important`, `title`, `summary` and `detail`. Internal changes are
filtered from automatically generated highlights. Release builds generate the
same history for the app, web and the downloadable release asset.

## Required Android updates

Set the appropriate channel in `scripts/mobile-update-policy.json` to the
minimum supported version when an update must be installed. For example,
setting `prod` to `2.4.9` requires clients older than `2.4.9` to update when a
compatible release is available. Leave the value `null` for optional updates.
The release pipeline validates the minimum and includes it in the release
metadata. Keep the minimum set on subsequent releases until it can be lowered.

The Android gate remembers a confirmed requirement for offline launches. A
newer optional release clears the saved requirement when the app reconnects.
When no policy has been confirmed, a network failure allows the app to open.
Only builds containing the gate can enforce it. Earlier installed builds cannot
be forced to update by this mechanism.
