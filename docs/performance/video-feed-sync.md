# Video feed sync benchmark

The scheduled sync compares stored video fields with incoming data and writes only changes. It loads existing videos per page, retains vector indexing retries, and invalidates the video, channel and search caches together. New uploads flush at the end of each page. Edits flush after 50 changes or when a subsequent check finds that two seconds have elapsed. WebSub uploads, confirmed private removals and channel activation changes retain their immediate invalidation paths.

## Local results

Three runs compared develop commit `cfd3dd64` with this change on isolated PostgreSQL 17 and Redis 7. The fixture used 12 channels with 96 videos, a stubbed YouTube response and the real Nest feed handler over HTTP. Timings are local medians. Provider billing, network latency and production data volumes can differ.

| Unchanged sweep | Before | After |
| --- | ---: | ---: |
| Sync time | 424 ms | 71 ms |
| SQL statements | 229 | 37 |
| Video writes | 96 | 0 |
| Redis namespace increments | 27 | 0 |
| SQL statements for next feed request | 2 | 0 |
| Feed response bytes, 20 rows | 25,521 | 25,521 |

With two video edits, writes fell from 96 to 2 and Redis increments from 27 to 3. With one new upload, the feed returned the new video in both versions. The optimized run wrote one video and issued three increments.

## Reproduce

Create an empty local PostgreSQL database named `bench_video_feed`, apply the Prisma schema and run a local Redis instance. Set `CT_FEED_BENCH_URL` and `CT_FEED_BENCH_REDIS_URL` to their loopback URLs, then run `node scripts/benchmark-video-feed-sync.cjs` from the repository root. The script rejects non-loopback URLs and databases containing channels or videos. It removes its own fixtures and cache keys after each run.

Run the same script on the base commit to compare behavior. The benchmark uses synthetic data and does not contact YouTube or production services.
