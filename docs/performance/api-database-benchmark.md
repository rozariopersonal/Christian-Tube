# API database benchmark

Measured on 22 December 2026 against an isolated PostgreSQL 17 copy of production-shaped data. The database contained approximately 49,000 videos and 18,900 audio tracks. No production write requests were sent.

The runner sends real HTTP requests through NestJS and Prisma. It measures the change in `pg_stat_statements` for the application role around each request. SQL calls include transaction control. SQL time is server execution time and excludes network and application time. HTTP time includes reading the response body.

Each row shows the median of three sequential requests on the local Docker network. The application cache was disabled. Timings are indicative and do not estimate production latency or provider transfer billing. Fixture setup and cleanup run outside the measured request. The analytics rollup updates derived rows in the isolated copy.

The inventory contained 188 registered routes under the inspected API and health prefixes. After collapsing known controller aliases, 97 distinct route names were exercised across 104 scenarios, covering 97 of 138 inventoried names. Some routes require external providers, privileged job credentials, or destructive maintenance operations and remain unmeasured. The exclusions are listed below.

## Results

| Method and route | Scenario | Status before → after | HTTP ms before → after | SQL calls before → after | SQL ms before → after |
|---|---|---|---:|---:|---:|
| GET /health | — | 200 → 200 | 3.86 → 5.04 | 0 → 0 | 0 → 0 |
| GET /api/videos | limit=20 | 200 → 200 | 11.12 → 12.12 | 2 → 2 | 0.41 → 0.51 |
| GET /api/videos | type=SHORT&limit=20 | 200 → 200 | 9.51 → 12.07 | 2 → 2 | 0.32 → 0.42 |
| GET /api/videos | sort=popular&limit=20 | 200 → 200 | 52.05 → 62.06 | 2 → 2 | 42.43 → 50.38 |
| GET /api/videos | offset=1000&limit=20 | 200 → 200 | 10.46 → 14.76 | 2 → 2 | 2.53 → 4.11 |
| GET /api/search | q=hebrews&limit=20 | 200 → 200 | 582.2 → 63.06 | 5 → 5 | 544.94 → 42.23 |
| GET /api/search | q=prayer&sort=latest&limit=20 | 200 → 200 | 157.53 → 69.99 | 5 → 5 | 128.05 → 55.06 |
| GET /api/videos/:id | — | 200 → 200 | 6.13 → 4.95 | 2 → 2 | 0.12 → 0.07 |
| GET /api/videos/:id/channel-position | — | 200 → 200 | 11.74 → 12.88 | 3 → 3 | 8.32 → 9.16 |
| POST /api/videos/caption-status | — | 200 → 200 | 2.96 → 4.05 | 0 → 0 | 0 → 0 |
| GET /api/channels | — | 200 → 200 | 31.57 → 31.45 | 2 → 2 | 15.22 → 15.57 |
| GET /api/channels/:id | — | 200 → 200 | 4.47 → 4.55 | 1 → 1 | 0.05 → 0.05 |
| GET /api/video-groups | — | 200 → 200 | 3.26 → 3.99 | 1 → 1 | 0.02 → 0.01 |
| GET /api/audio/catalog | — | 200 → 200 | 11.57 → 15.73 | 2 → 2 | 0.71 → 0.83 |
| GET /api/audio/series/:id | page=1&limit=20 | 200 → 200 | 6.66 → 8.35 | 4 → 4 | 0.14 → 0.15 |
| GET /api/audio/track-by-youtube/:videoId | — | 200 → 200 | 5.94 → 7.67 | 3 → 3 | 0.47 → 0.82 |
| GET /api/audio/search | q=prayer&limit=20 | 200 → 200 | 270.75 → 61.21 | 2 → 4 | 261.86 → 42.76 |
| GET /api/audio/sync | since=0 | 200 → 200 | 899.6 → 1515.62 | 3 → 3 | 52.5 → 61.71 |
| GET /api/words | limit=20&seed=1 | 200 → 200 | 10.67 → 8.25 | 2 → 2 | 1.52 → 1.13 |
| GET /api/words | search=love&limit=20 | 200 → 200 | 8.82 → 7.3 | 2 → 2 | 5.79 → 4.49 |
| GET /api/bible/search | q=John%203%3A16&limit=10 | 200 → 200 | 2.97 → 2.34 | 0 → 0 | 0 → 0 |
| GET /api/bible/search/status | — | 200 → 200 | 2.67 → 2.25 | 0 → 0 | 0 → 0 |
| GET /api/bible/online/status | — | 200 → 200 | 5.22 → 3.8 | 1 → 1 | 0.02 → 0.03 |
| GET /api/embedding/status | — | 200 → 200 | 3.26 → 2.08 | 0 → 0 | 0 → 0 |
| GET /api/users/state | — | 200 → 200 | 13.78 → 8.53 | 11 → 5 | 0.55 → 0.18 |
| GET /api/users/preferences | — | 200 → 200 | 5.23 → 4.09 | 1 → 1 | 0.05 → 0.03 |
| GET /api/users/article-collections | — | 200 → 200 | 5.34 → 3.86 | 1 → 1 | 0.04 → 0.03 |
| GET /api/users/playback | — | 200 → 200 | 6.79 → 5.79 | 2 → 2 | 0.07 → 0.06 |
| GET /api/users/playlists | — | 200 → 200 | 6.36 → 4.64 | 1 → 1 | 0.03 → 0.01 |
| GET /api/user/items | — | 403 → 200 | 4.87 → 5.07 | 0 → 1 | 0 → 0.03 |
| GET /api/channels/subscriptions | — | 200 → 200 | 7.17 → 4.19 | 1 → 1 | 0.05 → 0.04 |
| GET /api/notifications | — | 200 → 200 | 7.26 → 3.61 | 1 → 1 | 0.04 → 0.03 |
| GET /api/notifications/notices | — | 200 → 200 | 6.63 → 4.13 | 1 → 1 | 0.04 → 0.03 |
| GET /api/notifications/channel-revocations | — | 200 → 200 | 7.05 → 3.64 | 1 → 1 | 0.06 → 0.04 |
| GET /api/auth/sessions | — | 200 → 200 | 5.32 → 4.2 | 1 → 1 | 0.05 → 0.02 |
| GET /api/shorts/quota-status | — | 200 → 200 | 4.97 → 3.81 | 1 → 1 | 0.02 → 0.02 |
| GET /api/shorts/my-creations | — | 200 → 200 | 18.69 → 10.14 | 3 → 3 | 9.26 → 5.08 |
| GET /api/analytics/recommendations | deviceId=ct-bench-device&platform=android&surface=feed | 200 → 200 | 11.11 → 9.28 | 4 → 4 | 0.08 → 0.07 |
| GET /api/channels/admin/all | — | 200 → 200 | 37.62 → 30.13 | 2 → 2 | 17.16 → 14.3 |
| GET /api/channels/requests | — | 200 → 200 | 4.87 → 4.38 | 1 → 1 | 0.04 → 0.04 |
| GET /api/channels/requests/summary | — | 200 → 200 | 6.57 → 3.84 | 2 → 2 | 0.04 → 0.03 |
| GET /api/video-groups/admin/all | — | 200 → 200 | 4.04 → 3.44 | 1 → 1 | 0.02 → 0.01 |
| GET /api/videos/curated | — | 200 → 200 | 5.56 → 4.85 | 1 → 1 | 0.08 → 0.08 |
| GET /api/videos/requests | — | 200 → 200 | 5.01 → 3.66 | 1 → 1 | 0.02 → 0.02 |
| GET /api/admin/analytics/settings | — | 200 → 200 | 6.61 → 4.89 | 1 → 1 | 0.02 → 0.02 |
| GET /api/admin/analytics/heatmap | — | 200 → 200 | 5.07 → 4.72 | 2 → 2 | 0.05 → 0.04 |
| GET /api/admin/analytics/activity-grid | — | 200 → 200 | 6.12 → 5.02 | 1 → 1 | 0.04 → 0.03 |
| GET /api/admin/analytics/usage-trends | — | 200 → 200 | 8.74 → 6.3 | 1 → 1 | 0.07 → 0.06 |
| GET /api/admin/analytics/hidden-gems | — | 200 → 200 | 5.93 → 4.4 | 2 → 2 | 0.05 → 0.04 |
| GET /api/admin/analytics/ai-search-quality | — | 200 → 200 | 4.72 → 4.43 | 1 → 1 | 0.02 → 0.02 |
| GET /api/sync/status | — | 200 → 200 | 3.06 → 2 | 0 → 0 | 0 → 0 |
| GET /api/users | search=ct-bench | 200 → 200 | 5.8 → 4.27 | 1 → 1 | 0.33 → 0.24 |
| POST /api/users/sync | — | 201 → 201 | 9.18 → 7.49 | 6 → 6 | 0.19 → 0.16 |
| PUT /api/users/preferences | — | 200 → 200 | 18.87 → 11.37 | 11 → 6 | 0.37 → 0.18 |
| PATCH /api/users/preferences | — | 200 → 200 | 17.78 → 10.93 | 11 → 6 | 0.3 → 0.19 |
| POST /api/users/watch-items/batch | 100 watch items | 201 → 201 | 278.04 → 11.33 | 106 → 2 | 8.93 → 2.39 |
| POST /api/user/items | 100 user items | 201 → 201 | 159.82 → 11.16 | 101 → 2 | 4.45 → 1.65 |
| POST /api/users/playback | — | 201 → 201 | 14.32 → 10.55 | 9 → 4 | 0.36 → 0.3 |
| POST /api/users/playlists | — | 201 → 201 | 11.45 → 10.12 | 8 → 8 | 0.24 → 0.23 |
| GET /api/users/playlists/:playlistId | — | 200 → 200 | 4.52 → 4 | 2 → 2 | 0.04 → 0.03 |
| PATCH /api/users/playlists/:playlistId | — | 200 → 200 | 8.37 → 9.1 | 7 → 7 | 0.12 → 0.13 |
| POST /api/users/playlists/:playlistId/items | — | 201 → 201 | 7.67 → 6.83 | 4 → 4 | 0.12 → 0.13 |
| PUT /api/users/playlists/:playlistId/items/reorder | — | 200 → 200 | 11.72 → 10.88 | 9 → 9 | 0.2 → 0.21 |
| DELETE /api/users/playlists/:playlistId/items/:videoId | — | 200 → 200 | 4.3 → 4.28 | 2 → 2 | 0.06 → 0.05 |
| DELETE /api/users/playlists/:playlistId | — | 200 → 200 | 4.68 → 3.87 | 1 → 1 | 0.02 → 0.02 |
| POST /api/channels/:id/subscribe | — | 201 → 201 | 9.71 → 10.71 | 3 → 3 | 0.18 → 0.19 |
| DELETE /api/channels/:id/subscribe | — | 200 → 200 | 5.1 → 5.25 | 1 → 1 | 0.08 → 0.1 |
| POST /api/notifications/device-token | — | 201 → 201 | 8.73 → 8.61 | 6 → 6 | 0.13 → 0.18 |
| DELETE /api/notifications/device-token | — | 200 → 200 | 6.44 → 6.97 | 1 → 1 | 0.02 → 0.02 |
| POST /api/notifications/read | — | 201 → 201 | 4.12 → 6.38 | 1 → 1 | 0.04 → 0.03 |
| POST /api/analytics/events | — | 201 → 201 | 12.26 → 11.9 | 8 → 8 | 0.19 → 0.16 |
| POST /api/analytics/nudge-feedback | — | 201 → 201 | 9.15 → 12.35 | 3 → 3 | 0.12 → 0.16 |
| GET /api/users/state | populated | 200 → 200 | 20.06 → 20.06 | 13 → 7 | 1.82 → 1.58 |
| GET /api/user/items | populated | 403 → 200 | 2.71 → 5.87 | 0 → 1 | 0 → 0.28 |
| POST /api/users/article-collections | — | 201 → 201 | 13.22 → 10.96 | 11 → 6 | 0.23 → 0.16 |
| GET /api/channels/check-admin | email=bench-admin%40example.invalid | 200 → 200 | 2.55 → 2.34 | 0 → 0 | 0 → 0 |
| POST /api/auth/refresh | — | 200 → 200 | 8.43 → 7.87 | 5 → 5 | 0.16 → 0.12 |
| POST /api/auth/logout | — | 200 → 200 | 6.01 → 5.2 | 3 → 3 | 0.07 → 0.07 |
| DELETE /api/auth/sessions/:id | — | 200 → 200 | 6 → 4.99 | 3 → 3 | 0.07 → 0.06 |
| GET /api/users/:id | — | 200 → 200 | 4.67 → 3.46 | 1 → 1 | 0.04 → 0.03 |
| POST /api/users/:id/block | — | 201 → 201 | 6.1 → 4.98 | 1 → 1 | 0.09 → 0.07 |
| POST /api/users/:id/unblock | — | 201 → 201 | 6.94 → 5.51 | 1 → 1 | 0.07 → 0.06 |
| POST /api/users/:id/toggle-block | — | 201 → 201 | 9.82 → 7.16 | 2 → 2 | 0.14 → 0.12 |
| DELETE /api/users/:id | — | 200 → 200 | 16.76 → 10.61 | 9 → 9 | 1.07 → 0.68 |
| PATCH /api/channels/:id/languages | — | 200 → 200 | 7.25 → 5.31 | 1 → 1 | 0.07 → 0.05 |
| POST /api/channels/:id/suspend | — | 201 → 201 | 7.38 → 6.82 | 2 → 2 | 0.14 → 0.13 |
| POST /api/channels/:id/activate | — | 201 → 201 | 7.76 → 6.75 | 2 → 2 | 0.09 → 0.09 |
| POST /api/channels/:id/toggle-active | — | 201 → 201 | 8.03 → 9.7 | 3 → 3 | 0.17 → 0.15 |
| DELETE /api/channels/:id | — | 200 → 200 | 15.13 → 13.1 | 11 → 11 | 0.39 → 0.34 |
| POST /api/channels/request | — | 201 → 201 | 8.04 → 7.32 | 3 → 3 | 0.1 → 0.09 |
| POST /api/channels/requests/:id/reject | — | 201 → 201 | 6.52 → 6.08 | 2 → 2 | 0.07 → 0.06 |
| POST /api/videos/requests/:id/reject | — | 201 → 201 | 7.39 → 7.07 | 2 → 2 | 0.1 → 0.09 |
| PATCH /api/videos/curated/:id | — | 200 → 200 | 17.89 → 17.78 | 7 → 7 | 4.86 → 4.79 |
| DELETE /api/videos/curated/:id | — | 200 → 200 | 19.71 → 17.76 | 4 → 4 | 10.1 → 9.57 |
| POST /api/video-groups | — | 201 → 201 | 6.46 → 6.8 | 2 → 2 | 0.08 → 0.09 |
| PATCH /api/video-groups/:id | — | 200 → 200 | 8.17 → 9.11 | 3 → 3 | 0.09 → 0.1 |
| DELETE /api/video-groups/:id | — | 200 → 200 | 11.46 → 12.23 | 9 → 9 | 0.23 → 0.25 |
| POST /api/words | — | 201 → 201 | 6.04 → 4.9 | 1 → 1 | 0.07 → 0.09 |
| POST /api/words/:id/favourite | — | 201 → 201 | 5.89 → 4.67 | 1 → 1 | 0.06 → 0.05 |
| DELETE /api/words/:id | — | 200 → 200 | 5.19 → 5.33 | 1 → 1 | 0.06 → 0.09 |
| POST /api/shorts/requests | — | 201 → 201 | 8.32 → 7.58 | 3 → 3 | 0.23 → 0.28 |
| DELETE /api/shorts/requests/:id | — | 200 → 200 | 6.12 → 6.36 | 2 → 2 | 0.06 → 0.06 |
| GET /api/bible/online/:versionId/:bookNumber/:chapter | — | 200 → 200 | 3.73 → 4.4 | 1 → 1 | 0.03 → 0.03 |
| POST /api/admin/analytics/rollup | — | 201 → 201 | 31.12 → 9.5 | 3 → 3 | 0.38 → 0.13 |

## Remaining costs

- Full legacy audio sync returned 18.3 MB of JSON. The optimized endpoint returns 2.55 MB with gzip and preserves identity responses for older clients.
- With caching disabled, compressing a full sync increased the local median from 900 ms to 1,516 ms. The warm-cache path avoids repeating that work.
- A separate warm-cache test used local Redis. Redis output during a request and its measurement probes fell from 18.34 MB to about 1.7 KB. The decoded JSON matched byte for byte. The compressed response is held in process for up to one hour, with audio namespace invalidation and cache bypass during Redis failures.
- One pre-release production audio sync request took 15.6 seconds and downloaded 2.53 MB compressed. Production proxy compression may already reduce client bandwidth. Provider transfer billing was not measured.
- A populated user state response was approximately 124 KB in this fixture. Batching reduces SQL round trips while preserving the response.
- Search parity was checked for 10 queries each for video and audio, including Tamil and misspellings. Search results matched the original implementation in those checks.
- The original user-items route returned 403. The corrected route returned 200.

## Routes outside the benchmark

These include upstream YouTube, Firebase, GitHub, vector and audio providers, signed webhooks, background jobs, maintenance and seed operations, static files, and additional route aliases. Their external effects or credentials were not simulated as successful database work.

- DELETE /api/notifications/admin/device-token
- GET /
- GET /api/audio/stream/:id
- GET /api/channels/search-youtube
- GET /api/sermon-rag/config
- GET /api/sync
- GET /api/sync/backfill
- GET /api/sync/sync
- GET /api/sync/webhook
- GET /api/sync/webhooks
- GET /api/videos/search-youtube
- GET /api/words/offline-db
- POST /api/audio/trigger-sync
- POST /api/auth/google
- POST /api/channels
- POST /api/channels/:id/sync
- POST /api/channels/requests/:id/approve
- POST /api/feedback
- POST /api/notifications/admin/device-token
- POST /api/notifications/ingest/articles
- POST /api/notifications/ingest/articles/baseline
- POST /api/notifications/ingest/audio
- POST /api/sermon-rag/query-data/:namespace
- POST /api/sermon-rag/search
- POST /api/shorts/cleanup-legacy-shorts
- POST /api/shorts/initiate-upload
- POST /api/shorts/internal/complete
- POST /api/shorts/record-creation
- POST /api/sync
- POST /api/sync/channel/:id
- POST /api/sync/sync
- POST /api/sync/toggle
- POST /api/sync/video/:id
- POST /api/sync/webhook
- POST /api/sync/webhook/relay
- POST /api/sync/webhooks
- POST /api/videos/curated
- POST /api/videos/import
- POST /api/videos/request
- POST /api/videos/requests/:id/approve
- POST /api/words/seed

## Repeating the benchmark

Run `scripts/benchmark-api-db.cjs` inside the isolated API container with `CT_BENCH_CONFIG` pointing to a private JSON file. The file supplies `databaseUrl`, `jwtSecret`, `baseUrl`, `role` and optionally `samples`, `progress` and `routeFilter`. The API and the database URL must point to the same isolated database. The script requires a loopback API URL and a database named `bench` on a host matching `ct-api-bench-db-*`.

PostgreSQL must preload and enable `pg_stat_statements`. The benchmark connection needs access to statistics and permission to create and remove synthetic fixtures. The API must use the `ct_bench_app` role, a test JWT secret, and a configured synthetic admin email of `bench-admin@example.invalid`. Disable external integrations and background jobs. Never use production credentials or a production API. Output is JSON with SQL verbs, relation names and aggregate timings. It omits SQL parameters and response bodies.
