# Audio sync transfer

Incremental sync now supports an opt-in compact response. The mobile client requests it for deltas and continues to request full snapshots for initial sync and repairs. Legacy clients retain their response shape. Delta responses negotiate gzip when supported and large enough to benefit.

## Local benchmark

The HTTP benchmark used PostgreSQL 17 with 254 synthetic series and 18,796 tracks. It compared the same data through the legacy and compact paths and checked their normalized contents for equality.

| Scenario | Legacy wire bytes | Compact gzip wire bytes | SQL statements before → after |
| --- | ---: | ---: | ---: |
| 100 changed tracks | 96,328 | 1,624 | 3 → 2 |
| All tracks changed | 17,987,822 | 243,214 | 3 → 2 |

In one local run, the full delta took 1,368 ms in identity format and 534 ms in compact gzip format. The fixture contains highly repetitive text, so production compression ratios and latency will differ. The benchmark did not measure production request frequency or provider billing. Initial full snapshots retain the existing compressed cache path.

## Reproduce

Create an empty local PostgreSQL database named `bench_audio_sync` with the Prisma schema. Set `CT_AUDIO_BENCH_URL` to its loopback connection URL and run `node scripts/benchmark-audio-sync.cjs` from the repository root. The script rejects non-loopback URLs and databases containing audio data, then removes its own fixtures.
