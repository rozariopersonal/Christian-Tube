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

## 4. Audio sync follow-up

Full audio sync already has a compressed in-process cache and supports delta requests. Keep the existing cache while measuring cold-start frequency, response bytes, memory and client sync duration before adding pagination.

The current delta response can contain only changed tracks, while the mobile series upsert removes tracks absent from the response. Metadata-only changes can therefore remove local tracks. Add regression tests and define deletion semantics before changing the sync protocol. Mobile clients already installed must remain compatible.

## Verification and cost

The backend unit suite, PostgreSQL integration suite, typecheck and transcriber tests cover the changes. Track production query counts, latency, database transfer, worker polling and cache misses after rollout. Infrastructure billing cannot be inferred from the local benchmarks. No new service or paid dependency is required.\
