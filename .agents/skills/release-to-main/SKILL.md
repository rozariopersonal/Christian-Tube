---
name: release-to-main
description: >-
  Promote Development (develop) to Staging (main) with thematic squashed commits,
  consolidated plain-language What's New curation, version sync, and safe
  recreation of develop from main. Production is then triggered on demand from main.
---

# Release `develop` to `main`

Run this workflow when promoting verified staging work on `develop` to production (`main`).

## Step 1: Preflight

Run:
```bash
node scripts/release-to-main.mjs preflight
```
Record `OLD_DEVELOP_SHA`. Stop and ask the user if:
- `develop` is behind `main` (`behind > 0`).
- Open PRs target `develop` (warn the user to merge/close or plan to rebase them).
- Working tree or `releases/` submodule has uncommitted changes.

## Step 2: Quality Gates

Run checks for every surface changed in `origin/main..origin/develop`:
- **Mobile** (`apps/mobile/`): `cd apps/mobile && flutter analyze && flutter test`
- **Backend / Web** (if changed): run their respective build/test commands.
- **Migrations**: if `prisma/migrations` or `.sql` files changed, list them for the approval gate.

## Step 3: Analyze Commits & Plan Thematic Squashes

Inspect the commits to promote:
```bash
git log --oneline --no-merges origin/main..origin/develop
```
Group related commits into **thematic buckets** (typically 4–10 logical commits), using conventional commit prefixes (`feat(scope):`, `fix(scope):`, `chore(scope):`), e.g.:
- `feat(bible): YouVersion-style reader, drop-cap chapters, and offline fonts`
- `feat(help): multilingual guided tour, contextual tips, and What's New`
- `feat(analytics): user telemetry, heatmaps, and AI search quality`
- `chore(mobile): slim release APK and build optimizations`

Every changed file in `git diff --name-only origin/main..origin/develop` must belong to exactly one thematic commit (plus any release-prep commit for `pubspec.yaml`, `package.json`, `releases`, and `RELEASE_NOTES.md`).

## Step 4: Consolidate & Curate "What's New"

Read any `releases/unreleased/*.json` and `releases/whats_new.json` (plus the thematic commit list), then produce a **curated** JSON array of user-facing items for the target version `X.Y.Z`:
1. **Drop** internal chores, refactors, CI, tests, and beta-only fixes.
2. **Drop** bug fixes for regressions introduced *after* `origin/main` (fold them into the feature item instead).
3. **Merge** related items into 1 cohesive highlight per feature area.
4. **Follow `AGENTS.md` writing rules**:
   - Zero technical jargon (`bug`, `crash`, `exception`, `null`, `API`, `endpoint`, `cache`, `sync`, `refactor`, `widget`, `PR`, `migration`, `state`, `overflow`).
   - 3–6 word `title`, 1–2 sentence `summary` (~90–120 chars), 2–4 sentence Markdown `detail`, optional `action` (`{ label, route }`).
   - Mark only the top 2–3 highlights `important: true` for `UpdateDialog`.

Write the curated items to a temporary JSON file (e.g. `whats_new_curated.json` in scratch/temp, never left untracked in the repo) and validate:
```bash
node scripts/release-to-main.mjs validate-whats-new <path-to-curated.json> --strict
```

## Step 5: Human Approval Gate

Present to the user and **wait for explicit confirmation** before modifying `main`, `develop`, or `releases/`:
1. Target version (`X.Y.Z`) & build number (`pubspec.yaml`).
2. Proposed **thematic squashed commits** and file groupings.
3. Proposed **curated What's New items** (`title`, `badge`, `important`, `summary`).
4. Any DB migrations or environment/deploy notes.

## Step 6: Execute Release

1. Create the release branch from `origin/main`:
   ```bash
   git checkout -b release/vX.Y.Z origin/main
   ```
2. For each thematic group, stage its files from `origin/develop` and commit:
   ```bash
   git checkout origin/develop -- <files...>
   git commit -m "<thematic conventional commit message>"
   ```
3. Verify byte-for-byte tree parity with `origin/develop`:
   ```bash
   node scripts/release-to-main.mjs verify-parity
   ```
4. Apply curated What's New, bump `releases/manifest.json` revision, and generate `RELEASE_NOTES.md`:
   ```bash
   node scripts/release-to-main.mjs apply-whats-new X.Y.Z <path-to-curated.json>
   ```
5. Commit and push `releases/` submodule (`Christian-Tube-Releases`), then sync version and commit release metadata on `release/vX.Y.Z`:
   ```bash
   git -C releases add whats_new.json manifest.json
   git -C releases commit -m "chore(release): curate What's New for vX.Y.Z"
   git -C releases push origin HEAD
   node scripts/release-to-main.mjs sync-version X.Y.Z
   git add releases package.json apps/mobile/pubspec.yaml RELEASE_NOTES.md
   git commit -m "chore(release): prepare vX.Y.Z"
   ```
6. Merge `release/vX.Y.Z` into `main` and push (triggers **Staging** APK + `christianapp-test` backend + Vercel Staging web):
   ```bash
   git checkout main
   git pull --ff-only origin main
   git merge --ff-only release/vX.Y.Z
   git push origin main
   ```
7. Recreate `develop` (Development) from `main` safely using the saved `OLD_DEVELOP_SHA` and clean up:
   ```bash
   node scripts/release-to-main.mjs reset-develop <OLD_DEVELOP_SHA>
   git branch -d release/vX.Y.Z
   ```
8. **Production on demand** (only after Staging passes):
   Trigger `.github/workflows/release.yml` via `workflow_dispatch` on `main` with `channel: prod` and `tag: vX.Y.Z` (or push tag `vX.Y.Z`), which publishes the Production APK and triggers `RENDER_PROD_DEPLOY_HOOK` & `VERCEL_PROD_DEPLOY_HOOK`.
