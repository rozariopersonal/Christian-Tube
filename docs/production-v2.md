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

Legacy production owns YouTube ingestion and WebSub subscriptions. Keep
`YOUTUBE_SYNC_ENABLED=false` and `UPSTASH_VIDEO_VECTOR_READ_ONLY=true` on V2.
The Production V2 catalog mirror workflow copies public channels, groups, videos,
audio, transcripts and pipeline status from legacy Neon every 15 minutes.
It uses a durable watermark, a five-minute overlap and a transaction lock.
Previously mirrored audio tracks are removed only when their V2 timestamp still
matches the source. Video deletions and conflicting V2 edits require review.
The mirror invalidates the V2 video, channel and audio cache namespaces.

The YouTube processor can also mirror after a successful legacy sync by setting
`PROD_V2_DATABASE_URL` on the processor host. Configure
`PROD_V2_REDIS_REST_URL`, `PROD_V2_REDIS_REST_TOKEN` and
`PROD_V2_CACHE_PREFIX` there for immediate V2 cache invalidation. Keep these
credentials in the host secret store. The scheduled workflow remains the
recovery path when the processor is offline.

Moment search uses the legacy `video-chunks` Upstash namespace. Mobile queries
use the authenticated backend proxy when advertised, so the server token stays
on Render. The video search namespace remains shared and read-only. Keep the
transcript chunker writing to the shared Moment namespace.

V2 new-video notices use a durable database outbox populated only for newly
mirrored, recent videos after initialization. Enable
`PROD_V2_MIRROR_NOTICES_ENABLED=true` only on V2 after its backend is deployed.
Firebase and the V2 Redis queue must be configured. Device tokens are registered
by users signing into V2 and are not copied from legacy.

### Planned independent YouTube ingest cutover

The mirror remains the current writer for V2 video rows until cutover. This
preparation does not enable direct sync or change the mirror. Before cutover:

1. Verify V2's YouTube API credentials, active channel list, distinct database and
   cache, and exact V2 callback origin. Do not copy legacy secrets into the repo.
   V2 must not fall back to the legacy callback.
2. Stop both legacy-to-V2 video writers: the scheduled catalog mirror and the
   optional post-sync worker mirror. Split catalog ownership first so standalone
   audio still syncs, audio relations remain valid, and transcription and search
   remain available. Preserve existing V2 catalog rows and leave legacy ingest
   and Alpha unchanged.
3. Enable V2 ingestion using the protected production process. Establish a
   V2-specific callback and verify a real YouTube subscription handshake. If
   using a queue for Render cold starts, use a separate V2 relay and queue, not
   the Alpha relay. Verify that V2 processes an upload into its own database,
   shows it in the feed, and does not produce duplicate notices.
4. Treat the mirror and direct V2 ingestion as mutually exclusive video writers.
   To roll back, stop direct V2 ingest first, then restore the scoped legacy
   video mirror only if needed. Never reinitialize or wipe V2.

## Migrating production data

Run `apps/backend/scripts/migrate-prod-v1-to-v2.cjs` from `apps/backend` after
initializing the v2 schema. Supply `SOURCE_DATABASE_URL` for v1, `DATABASE_URL`
for v2, and `PROD_V2_MIGRATION_HOST` with the exact v2 hostname. The default
run checks the schemas and account identities and reports source counts.
Set `PROD_V2_MIGRATION_APPLY=true` to write. Supply credentials through the
environment and keep them out of logs and Git.

The source is read in a consistent, read-only snapshot. Destination batches
commit independently, so a failed run can be retried. Accounts retain their
IDs and existing v2 identities are checked for conflicts. A blocked v1 account
remains blocked in v2. User preferences merge by field timestamp, and supported
user records use their update timestamps. Catalog and study records already
present in v2 are retained. Microfeed items match by reference, engine and
translation, with counters merged by maximum. Review the reported counts and
validate sign-in, history and playback after running.

The default scope includes catalog, transcripts, sentences, study data,
microfeed, user records and analytics. Set `PROD_V2_MIGRATION_SCOPE=users`
to refresh accounts and associated user data before rollout. Sessions, push
device tokens, local worker state and active short-generation requests are
excluded. Users must sign in again on v2. Guest identities need an authenticated
linking mechanism for continuity across installations.

The public sermon vector namespace can be copied separately using
`apps/backend/scripts/migrate-prod-v2-vectors.cjs`. Supply
`UPSTASH_VECTOR_REST_URL` and `UPSTASH_VECTOR_REST_TOKEN` for the shared
hybrid index. The default run reports counts. Set
`PROD_V2_VECTOR_MIGRATION_APPLY=true` and
`PROD_V2_VECTOR_MIGRATION_TARGET=christian_tube_prod_v2` to copy the
`video-chunks` namespace. The script preserves embeddings, data and metadata,
verifies IDs after each batch, and can be rerun. It overwrites matching IDs in
the dedicated v2 namespace. Review Upstash usage and namespace counts after
the copy. The public video search namespace remains shared and read-only on v2.

This is a one-way snapshot migration. Changes and deletions in v1 after the
snapshot do not automatically propagate. Agree on a final cutover or repeat-run
schedule while both services accept writes. Hard deletions and conflicting
identities require separate review.

The existing Beta reset workflow targets the legacy staging branch. Configure
a separate v2 staging database and update the reset source and target together
before using Beta to validate v2 schema changes. Never point staging at either
production database. A Neon restore replaces its destination contents.
