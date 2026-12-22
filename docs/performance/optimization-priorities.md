# Performance and cost optimization priorities

## 1. Analytics ingestion

Batch feature-summary upserts and nudge conversions. PostgreSQL updates counters atomically and preserves the latest active day when requests arrive out of order.

A local HTTP benchmark against PostgreSQL measured a five-feature batch at 28 SQL queries and 62.81 ms before, and 7 queries and 30.53 ms after. A one-feature batch moved from 8 to 7 queries and 39.26 to 30.88 ms. Non-usage events remained at 3 queries. These are local medians and include transaction statements.

## 2. Daily analytics rollups

Batch daily bucket writes in groups of 500 and skip updates when values are unchanged. A local ten-bucket run moved from 11 SQL queries and 75.45 ms to 2 queries and 46.20 ms. Integration tests check unchanged row versions and exact bigint values.

The production nine-day sample contained 108 usage events and 18 buckets. The existing read workload is small at this volume. Revisit aggregation and retention as usage grows.

## 3. Transcriber polling

Use native enum comparisons and a non-null primary-key set of completed transcripts. Read-only production query plans showed approximately 240 ms and 40,852 shared-buffer hits before, versus 19 ms and 10,038 hits after. A separate full-result comparison returned the same 826 eligible rows. Buffer hits measure database work and do not directly measure billed transfer.

The existing 100-video transcript write batches and polling interval are unchanged.

## 4. Audio sync

Mobile now merges incremental tracks and prunes only after an authoritative snapshot or a targeted series fetch. The sync cursor advances after the complete operation succeeds and includes track timestamps. Legacy mirrors with inconsistent counts are repaired selectively, with a full snapshot fallback for large repairs. The SQLite upgrade rebuilds the search indexes once to repair stale entries from older replacement writes.

A local SQLite benchmark using 254 synthetic series and 18,629 tracks took 3.35 seconds before and 2.10 seconds after for a full import. This was one run on a Windows desktop. The production catalog had one series with a mismatched advertised track count. Targeted repair avoids a full-catalog download for a small number of inconsistent series. Actual mobile latency and billing savings remain unmeasured.
## 5. Video search

Reuse candidate IDs in a bounded, 30-second process cache keyed by the distributed namespace version. Visibility and video details are checked against PostgreSQL on every request. Fetch the video and its channel and group in one statement. Submitting or rejecting an unpublished video request leaves published search results cached.

An isolated NestJS HTTP benchmark used PostgreSQL, Redis and 49,000 synthetic videos. Across ten warm requests per term, SQL statements fell from 2–3 to 1 and Redis GETs from 1 to 0 per request while the local namespace version was fresh. Namespace versions still refresh periodically. Response hashes and sizes matched for both terms. Local median latency was approximately 14 ms before and after. The vector provider was stubbed, so production vector charges and latency remain unmeasured.

To repeat, create a fresh local PostgreSQL database named `bench_video_search` with the vector and pg_trgm extensions, push the Prisma schema and load `scripts/seed-video-search-benchmark.sql`. Start a dedicated local Redis instance. Set `CT_VIDEO_SEARCH_BENCH_URL` and `CT_VIDEO_SEARCH_BENCH_REDIS_URL` to their loopback URLs, then run `node scripts/benchmark-video-search-cache.cjs`. The script refuses non-loopback endpoints and removes its own Redis keys.

## Verification and cost

The backend unit suite, PostgreSQL integration suite, typecheck and transcriber tests cover the changes. Track production query counts, latency, database transfer, worker polling and cache misses after rollout. Infrastructure billing cannot be inferred from the local benchmarks. No new service or paid dependency is required.\
