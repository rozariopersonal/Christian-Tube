# ChristianApp production v2

## Topology

The existing ChristianApp Render service and Neon database remain dedicated to
installed v1 clients. ChristianApp v2 uses a separate Render service and Neon
database. Alpha and Beta retain their existing service URLs. The app package ID
and signing key remain unchanged for normal Android upgrades.

The active production generation is set in
`instances/christian_tube/config.json`. Set it to `v1` to stage a legacy release.
For v2, set `productionV2ApiBaseUrl` to the actual Render origin, or set the
GitHub repository variable `PROD_V2_API_BASE_URL` for mobile builds. Set the
same variable in the Vercel build environment. A Vercel `PROD_API_BASE_URL`
override takes precedence in the web build and must agree with the mobile URL.

## Provisioning and promotion

1. Keep auto-deploy disabled on the legacy Render service. Pin any legacy
   hotfix to its compatible source commit. Never deploy the v2 schema to its DB.
2. Create a separate Neon database or branch. Configure the v2 Render service
   with its own `DATABASE_URL`, `DIRECT_URL` and `AUTH_JWT_KEYS`. Keep all
   credentials in Render, never in Git.
3. Existing migration history assumes a pre-existing schema. For a brand-new
   empty DB, run `apps/backend/scripts/bootstrap-prod-v2.cjs` from
   `apps/backend` with `PROD_V2_BOOTSTRAP_EMPTY=true` and
   `PROD_V2_BOOTSTRAP_HOST` set to the exact approved database hostname.
   The script verifies emptiness, creates required extensions, pushes the
   schema, restores the additional audio indexes and marks the historical
   migrations as applied. It refuses populated databases. If initialization
   fails partway, inspect the database before any recovery.
4. Optionally seed the public catalog from the legacy DB with
   `seed-prod-v2-catalog.cjs`. Set `SOURCE_DATABASE_URL`, `DATABASE_URL`,
   `PROD_V2_BOOTSTRAP_HOST` and `PROD_V2_SEED_CATALOG=true`. This copies
   allowlisted catalog fields only, excludes user-created videos, and refuses
   nonempty target catalog tables. Review counts and playback afterwards.
5. Set `PROD_V2_MIGRATIONS_READY=true` on v2 Render once baselining is complete.
   The v2 container runs `prisma migrate deploy` and stops on failure.
   Future schema changes need reviewed Prisma migration files.
6. Set GitHub secrets `RENDER_PROD_SERVICE_ID` and
   `RENDER_PROD_V2_SERVICE_ID` to distinct service IDs. The promotion workflow
   selects the ID for the configured generation and refuses identical IDs.
   Keep the Production environment approval gate enabled.
7. Validate the v2 API, sign-in, catalog, playback, search and writes before
   approving a production release. Deploy the web app manually with the same
   production API origin. Existing installed v1 apps keep their embedded URL.

## Operational boundaries

The catalog seed is a snapshot. YouTube sync is disabled on v2 by default to
avoid duplicate WebSub subscriptions and quota use. Establish a single owner
for ongoing catalog updates and vector indexing before enabling v2 sync.
The v2 Redis prefix is separate. The configured read-only video vector namespace
uses the existing public video index. Review other vector namespaces and
external integration credentials before enabling writes.

Accounts and sessions are intentionally separate. A user signing into v2
creates or uses a v2 account. Existing preferences, playlists and history are
not migrated by the catalog seed. Before a broad upgrade rollout, implement
and validate an authenticated, idempotent user-data migration if continuity
is required. Never copy refresh tokens or device tokens between environments.

The existing Beta reset workflow targets the legacy staging branch. Configure
a separate v2 staging database and update the reset source and target together
before using Beta to validate v2 schema changes. Never point staging at either
production database. A Neon restore replaces its destination contents.
