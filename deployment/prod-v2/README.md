# Production transcription

Run one transcriber against the local PostgreSQL pipeline database. Set
`LOCAL_PIPELINE_DATABASE_URL` to the database on the external
`LOCAL_PIPELINE_NETWORK` (default `christian-tube_default`). Stop any previous
transcriber before starting the replacement.

Use `deployment/prod-v2/compose.yml` for the three production workers. Add
`deployment/prod-v2/compose.xpu.yml` on the Intel XPU host. The transcriber uses
the existing `christian-tube_content-work` volume by default. Set
`V2_TRANSCRIBER_WORK_VOLUME` if the host uses a different volume. The images
can be overridden with `V2_PROCESSOR_IMAGE`, `V2_TRANSCRIBER_IMAGE`, and
`V2_CHUNKER_IMAGE`.

The root Compose file keeps the legacy production processor and local test
workers behind the `legacy-production` and `local-workers` profiles. Starting
the local database and API does not start additional workers.

The worker exports completed transcripts to the approved Prisma database in
groups of 100. Fewer than 100 wait locally. Existing identical transcripts are
marked synced, conflicting transcripts are retained in production for review,
and missing videos are retried hourly. The local export queue survives restarts.
Production receives timestamped transcript content and pipeline status only.

The chunker reads Prisma in a read-only session and writes its chunks
to the configured production Upstash namespace. It does not write to PostgreSQL
or require the removed `VideoSentence` table.

Use `prisma_export_check.ts` with the same database environment variables for
a read-only inventory before enabling the worker.
