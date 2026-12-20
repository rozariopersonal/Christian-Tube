# Help and walkthrough removal plan

## Scope

Remove the mobile Help & Guides hub, spotlight tours, contextual first-visit
banners, replay controls, their translations and preferences. Keep the separate
onboarding preference setup, feedback, update notes and feature recommendations.

## Implementation

1. Remove the help route, profile link, settings replay action and back fallback.
2. Remove tour initialization, the post-onboarding handoff, spotlight overlay
   and target keys from the shell, feed and Bible reader.
3. Remove contextual banners from Bible, book reader and downloads. Delete
   the help feature, its localization and its dedicated tests.
4. Remove help analytics routing and the obsolete maintenance standard. Keep
   the What's New entry reachable directly from Profile.
5. Leave existing local tour preferences unused so upgrades do not affect
   unrelated user data.

## Verification

- Check for remaining help imports, tour targets and route references.
- Exercise profile update notes, missing notes and return navigation; verify
  settings still opens onboarding and help routes no longer map to analytics.
- Run Flutter analysis and the complete test suite with coverage, then check
  changed lines against origin/develop at the 80% threshold.
- Run the applicable APK and local Maestro smoke gates where the Android
  toolchain and device are available. Monitor PR checks through merge.
