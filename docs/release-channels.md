# Release channels

## Alpha: develop

Every merge builds and deploys all Alpha surfaces. Use plain, descriptive commit subjects. Alpha reads published release tags and source reservations. A new Beta (or stable) base starts `alpha-1`. Otherwise the next Alpha increments only its own counter. A lower hotfix never moves Alpha back from an already higher base.

The release workflow reserves each version with an annotated source tag before building. Concurrent runs retry with the next version if another run reserves it first. Failed or canceled runs can leave unused version numbers. Published releases are never overwritten by a new run.

## Beta: main

Open a manual promotion PR to `main`. Choose the next major/minor/patch once based on its changes, and write just the base (e.g. `2.5.0`) to `releases/beta-base.txt` in that PR. Its first candidate is `v2.5.0-beta.1`. While preparing that release, keep the file unchanged; backport only fixes that are part of the candidate. Every new candidate increments only the Beta suffix. Source tags are immutable; failed publication can skip a number. If the base is already stable, choose a new base in a new promotion PR.

## Emergency patch while main contains unreleased work

1. Confirm which source tag and commit are actually live in Render production, especially after a rollback. Create `hotfix/2.4.1` from `v2.4.0` (example). Apply only the isolated fix already reviewed on `develop`; do not merge either working branch into the hotfix. If the stable tag predates this policy, first backport the workflow and its release helper/test scripts as a CI-only change.
2. Run the release workflow manually on that hotfix branch, select Beta, provide `v2.4.0` as the production tag, and leave all three surfaces selected. The workflow verifies ancestry, rejects merge history, and permits only the next patch. It creates `2.4.1-beta.1` (or the next number on that patch line).
3. The hotfix temporarily uses the shared Beta backend/web. If a higher Beta exists, the hotfix does not replace the rolling Android Beta link. Install the versioned hotfix APK from its release page to test it.
4. After manual production approval, merge or cherry-pick the isolated fix back into `main` and `develop` if not already present. Do not bring the older base file forward or force-reset either branch. Coordinate any open production approvals on other release lines and re-deploy the regular Beta when ready.

## Production approval

Only approve the **Promote to Production** job on the exact Beta run you tested. The job is eligible only after all three builds, the matching Render Beta deployment, and Beta APK publication succeed. Production uses the same source commit and its staged assets; it drops the Beta suffix rather than bumping the version. Render is required and must report that exact commit live before the stable source tag is recorded. Web and mobile publication remain independent, non-blocking after approval; inspect their warnings. Do not use an old run to roll back. Rollback is a separate incident procedure. Keep GitHub's Production environment reviewer protection enabled and allow the intended Beta/hotfix branches as appropriate; workflow YAML cannot set that protection.

Keep API changes backward-compatible with older released apps. The Alpha, Beta, and production labels do not force installed apps to upgrade.
