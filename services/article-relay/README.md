# Alpha article release relay

Only a successful CFC Releases publication from Christian-Tube's develop sync
can automatically queue a notice. A new payload dated today or either of the
previous two UTC calendar days must be included, both article scrapers must
finish with no detected partial reads, and GitHub must report the new commit
as the current Releases main head. Article payloads go out as before even if
coverage is partial, but that publish is not signaled. Audio changes and
regenerated indexes by themselves are not notifications.

## Alpha rollout

1. In GitHub's protected Alpha environment create the random 32-byte hex
   `ARTICLE_ALPHA_PUBLISH_SECRET`. Never copy secret values into logs or
   messages. Keep the existing Cloudflare and Render API secrets.
2. Run **Alpha article relay** on develop (leave baseline-only unchecked).
   The workflow provisions the Alpha Render-only credential without printing
   it or storing it in GitHub. Copy its public Worker origin to the Alpha
   environment variable `ARTICLE_ALPHA_PUBLISH_ORIGIN`. Leave automatic
   signaling and `ARTICLE_NOTICES_ENABLED` off. Deploy the backend with the
   baseline route and ensure it loads the provisioned Alpha credential.
3. Run **Alpha article relay** on develop with baseline-only checked. This
   sends a direct authenticated request to the verified Alpha Render service.
   A successful run displays the backend-confirmed checkpoint SHA and
   `initialized` or `already_initialized`. An existing checkpoint is never
   changed. No publish message is queued by this operation.
4. Set Alpha Render `ARTICLE_NOTICES_ENABLED=true` and enable
   `ARTICLE_ALPHA_AUTO_SIGNAL=true` only after verified baselining.
   Validate the next genuine fresh article publish on Alpha. Inspect the
   Alpha dead-letter queue if backend acceptance does not arrive. The backend
   owns durable deduplication; requests signed within five minutes may arrive
   more than once without generating duplicate notices.

Main/Beta/Production do not deploy or signal this Worker. If these stages are
approved later, provision separate workers, queues, origins, and credentials
per environment. Never point Alpha at another stage or reuse these secrets.

## Audio publication contract (Alpha, disabled by default)

Use a manually curated, append-only `audio/publications.json` on Releases
`main`; the crawler does not write or infer it. Each object records a stable
`sourceId` (lowercase letters, digits, underscores or hyphens), verified original
publication time `publishedAt` (ISO UTC with milliseconds), exact `seriesId` and
`trackId` from the committed series JSON, and canonical app `language` (e.g. `ta`).
Only record a newly released, verified CFC audio track; do not annotate old
catalog entries as new. The backend verifies the release and its audio response,
matches account languages, and atomically commits its seen ledger and inbox/push
outbox. First ingestion baselines silently. A batch above ten new records stays
silent. Old, future and seen identities are not alerted.

The existing Alpha Worker and queue are reused, but the audio HMAC and backend
secret are separate. To enable later: configure the Worker with
`AUDIO_PUBLISH_ENABLED=true`, `AUDIO_PUBLISH_SECRET`, and `AUDIO_RELAY_SECRET`;
configure the Alpha backend with `AUDIO_NOTICES_ENABLED=true` and matching
`AUDIO_NOTICE_RELAY_SECRET`; configure the GitHub Alpha environment with
`AUDIO_ALPHA_SIGNAL_ENABLED=true`, the existing Worker origin as
`AUDIO_ALPHA_PUBLISH_ORIGIN`, and matching `AUDIO_ALPHA_PUBLISH_SECRET`.
Run **Signal verified Alpha audio publications** from `develop` once for the
baseline, then after an explicit publication. Neither article signaling nor the
scheduled sync enables or invokes this path.
