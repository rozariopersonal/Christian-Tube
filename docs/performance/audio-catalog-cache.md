# Audio catalogue cache

The API caches the series catalogue in the `audio-catalog` Redis namespace for seven days. The response contains series metadata and counts, without inline tracks. Ordinary video syncs leave this namespace untouched.

Audio imports, track moves and removals, and changes to displayed series, channel or group metadata invalidate the namespace. The processor batches invalidation with its existing write outbox and retries failed invalidations. API instances may retain a cached namespace version for up to ten seconds. Browser HTTP caches may retain responses for their existing one-hour freshness period.

The seven-day expiry is a fallback. When Redis is unavailable the API reads from PostgreSQL. Direct database edits and external import scripts must also increment `<CACHE_PREFIX>:ver:audio-catalog` after committing changes.

## Rollout

Update the YouTube processor to this version before deploying the API to production. Older processors increment only the `audio` namespace, so they cannot invalidate the new catalogue namespace. Ensure the processor and API use the same Redis instance and `CACHE_PREFIX`, then increment the new namespace once after the rollout. The mobile client continues to show its local cache while refreshing.
