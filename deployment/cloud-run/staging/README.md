# Alpha and Beta on Cloud Run

Each channel has a public API, a private worker, a migration job, its own
runtime and deployer identities, and its own Secret Manager configuration.
The existing Neon databases remain separate. Cache keys use channel-specific
prefixes. Production services and the local transcriber and chunker are
unaffected.

## Releases

The release workflow builds immutable images and runs the channel's Prisma
migration job before staging tagged revisions. It checks API health and a
database read before shifting traffic. A failed promotion restores the previous
service revisions. Database migrations are not rolled back automatically.

Alpha follows develop. Beta follows main. Until main contains the Cloud Run
release workflow, the Beta bridge waits for the main backend quality check and
builds the main commit with the staging runtime fixes. It stops deploying once
main owns the new workflow. GitHub uses Workload Identity Federation with
repository and workflow restrictions.

A manual dispatch of the Beta bridge from develop can deploy the current main
commit with the same staging fixes. It runs the backend unit tests before
promotion. Installed clients using the retired Render URLs need an updated
build with the Cloud Run URLs.

## Initial provisioning

Run provision.ps1 with the channel, image references and an authenticated
gcloud executable. Create the migration job first using -Phase Jobs. Existing
databases without Prisma history require a reviewed baseline. Run
baseline-existing.cjs from the migrator image with the staging environment
variables. Its default is a read-only preflight. Applying requires both
--apply and STAGING_BASELINE_APPLY=true. It verifies schema, search objects,
migration checksums and conflicting rows before recording history. Then set
STAGING_MIGRATION_MODE=deploy on the migration job and verify an execution.

Use -Phase Services to create the API and worker. Use -Phase Schedules to
configure the Cloud Tasks queue and identity permissions. After deploying the
matching worker, run seed-clock.ps1 once for each channel. The private worker
schedules the next tick and the work due in each five-minute slot. Task names
are deterministic so retries do not duplicate work. If the clock stops, seed
it again and inspect the worker and Cloud Tasks logs.

The clock covers polling, weekly analytics, daily cleanup, YouTube sync and
WebSub renewal. No embedding, transcriber or chunker jobs are scheduled here.
Cloud Run scales to zero. The API is capped at two instances and the worker at
one. Cloud Tasks has a shared monthly free allowance, as does Cloud Run.
Artifact Registry, networking and other resources can incur charges. Check
billing for actual usage.

## Verification

Run node --test on release.test.cjs in this directory. Verify /health and
/api/videos?limit=1 on each API, successful worker and Cloud Tasks deliveries,
WebSub subscription requests, and the generated env-config.js on each web
project. Staging WebSub processing completes before acknowledging a push so
Cloud Run can suspend CPU safely. Invalid payloads receive 400 and transient
processing failures receive 503 for retry.

## Pausing staging backends

Set the repository variable `STAGING_BACKENDS_SUSPENDED` to `true` to
prevent release workflows from redeploying Alpha and Beta backends. Production
promotion remains available. The staging database reset schedule remains
independent.

After the production release is verified, pause the `ct-alpha-staging` and
`ct-beta-staging` Cloud Tasks queues, then disable `ct-alpha-api`,
`ct-alpha-worker`, `ct-beta-api`, and `ct-beta-worker` using Cloud Run
manual scaling with a count of zero. Check that no tagged revisions remain
reachable. Keep the migration jobs and secrets for restoration.

To restore staging, clear the repository variable, set those services back to
automatic scaling with `--scaling=auto`, resume both queues, and verify API
health and worker delivery. Seed each channel's clock if its scheduled task
has expired.
