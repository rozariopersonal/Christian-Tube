# ChristianApp production V2 on Cloud Run

The public API and private worker run in `christianapp-518600`, region `us-west1`. Cloud Scheduler invokes the worker with a dedicated service account. The YouTube processor stays on its existing local host.

## Releases

The approved Production job in `.github/workflows/release.yml` selects Cloud Run for v2 and retains Render for v1. GitHub authenticates through the `ct-github-prod` workload identity pool. Its provider restricts access to this repository, the release workflow on main or hotfix branches, and the Production environment. The deployer can update the two services and migration job, write to the `ct-prod-v2` registry, and use the runtime identity.

The release builds images from the checked-out commit, pins their digests, and runs the migration job before staging both services. It checks the staged API and a database read before switching traffic to the worker and API. Failed promotion or live checks restore the previous service revisions. Database migrations are not rolled back by service traffic rollback. Keep migrations compatible with the currently running revisions.

The production v2 client origin lives in `instances/christian_tube/config.json`. Existing installed apps retain their embedded URL until an updated app is published. A production URL override in GitHub or Vercel must also match the Cloud Run origin.

## Operations

The runtime identity accesses version 1 of `ct-prod-v2-config` in Secret Manager. The config is imported with `import-render-config.py`, which validates the database URLs and avoids printing values. To rotate it, add a secret version and update the service and job references deliberately.

`deploy.ps1` stages the API and worker. Run it with `-Activate` to configure public API access, the WebSub origin, and scheduler jobs. Provision `ct-prod-v2-migrate` with the Dockerfile's `migrator` target, the same runtime identity and secret, one task, zero retries, and a 30-minute timeout. Grant the deployer Cloud Run Developer on the job. Set `CLOUD_RUN_MIGRATION_CHECK_ONLY=true` for a status-only execution when verifying setup, then remove it before releases.

### Scheduler changes

After the updated worker is live, apply `configure-scheduler.ps1` with the project ID and the private worker's Cloud Run URL. The regular image release does not update Scheduler jobs. `deploy.ps1 -Activate` also applies this configuration.

The script updates the five active jobs and removes only the retired `ct-prod-v2-video-push` and `ct-prod-v2-embedding` jobs. Video push recovery now runs with the five-minute poll. Analytics runs Mondays at 00:00 UTC and rolls up the preceding seven days plus the current day. Dashboards can lag until the next rollup. If a weekly run is missed for more than a day, use the admin rollup endpoint to backfill the missing dates.

The API rejects worker task routes. Scheduler delivery is at least once. Monitor worker errors, WebSub delivery, and the project-scoped billing budget. Budget alerts do not cap spending.
