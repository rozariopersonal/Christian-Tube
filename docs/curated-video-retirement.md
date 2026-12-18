# Curated Videos retirement

## Phase 1: stop exposing authoring on Android and web

Remove links for the curated editor, video-only submissions, and curated-video moderation. Old editor, grouping, and submit URLs redirect to the ordinary video feed; old detail URLs resolve to the ordinary watch page. Channel administration and its request approval remain. This change does not remove videos, content access, or saved data. Historical group browsing remains because it feeds ordinary video/Shorts filters, not just curation.

## Phase 2: retire feature-only code and jobs

Inventory usage of the old client builds and their API traffic before decommissioning the endpoints. Remove the old editor/detail/submit screens under the clients' `features/curated` directories; separate any public group chooser dependencies into normal catalog code. Inspect Android share-intent consumers and retire only the curated-video add/submit branch; keep channel request/add and regular watch/share. Deprecate curated-only routes in the Videos module and preserve explicit compatibility during a monitored Alpha rollout. Replace the video-request portion of admin summaries and push routing; do not change channel request delivery.

Trace data dependencies across `apps/backend/src/modules/videos`, `video-groups`, `channels`, `sync`, Prisma startup, `services/youtube-processor/worker.py`, and transcriber/chunker/catalog code before disabling producers. The curated group IDs `grp-yt-curated` and `grp-song-curated` feed the audio pipeline; prove alternate series sources and stable episode IDs before removing them. Check vectors, locally cached group IDs, references, and deep links. Leave historic watch progress, favourites, playlists, and ordinary library/media access intact.

## Phase 3: reviewed data migration only after traffic and dependency checks

1. Obtain an approved restore-capable backup and rehearse on a non-production copy; no live mutation in this change.
2. In a read-only transaction, prepare ID-level counts grouped by source, channel membership, curated timestamps, request provenance, group membership, and audio/video relations. Cross-check saved items and playlists, publication IDs, transcript/vector foreign keys, and pending jobs. A group marker, missing channel, or curated timestamp alone is not proof of exclusive ownership.
3. Classify as shared, provably curated-only, or ambiguous. Preserve shared and ambiguous rows; detach feature metadata where it is safe, backfill replacements, and confirm no loss of user-referenced playback. Export the exact deletion manifest only if separately approved. Rehearse idempotence, rollback and before/after counts.
4. Only after verified retention and older-client compatibility, remove the unused API, processing paths, columns/tables, and exclusively owned records in separate reviewed changes. No production data cleanup is implied by the client retirement.

Validate after each phase: regular channel listing and approval, feed and Short playback, audio catalogs and downloads, ordinary shared URLs, saved-video and playlist playback, guest/admin flows, and legacy-link fallback.
