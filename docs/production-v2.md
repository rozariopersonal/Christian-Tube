# ChristianApp production V2

## Ownership

V1 continues serving installed legacy clients on its existing Render service and Neon database. V2 serves upgraded clients on `christianapp-prod-v2` and its dedicated Neon endpoint. The production generation is selected in `instances/christian_tube/config.json`. Mobile and web builds must point to the same V2 origin.

| Data | V2 owner |
| --- | --- |
| Videos and channels | V2 YouTube WebSub subscriptions and daily YouTube reconciliation |
| Audio | V2 YouTube processor writing directly to V2 Neon |
| Transcripts | V2 transcriber writing directly to V2 Neon |
| Video search | `christian_tube_prod_v2_videos` |
| Moment search | `christian_tube_prod_v2` |
| Cache and push queue | `ct:christian_tube_prod_v2` |
| User state | V2 after one verified Google sign-in migration |

The same external YouTube, Audio.com, Firebase and Upstash accounts may be used. Their V2 database, cache keys and vector namespaces are separate. V2 never reads the V1 catalog, processor database or shared search namespace during normal operation. The legacy reader is SELECT-only and is used for a verified user's first migration and retries for that user.

## Cutover plan

1. Verify V2 database backups and the approved Neon hostname. Confirm V1 auto-deploy remains disabled and V1 services keep their existing credentials.
2. Run the isolated PostgreSQL migration test and the backend, processor and transcriber quality gates. Verify the PR targets `develop` and passes the merge gate.
3. Copy matching public video vectors to the V2 namespace. Generate embeddings for documents whose V1 text differs from the V2 document. The one-time script requires explicit target approval and resumes by checking existing V2 vectors.
4. Adopt matching Moment vectors using V2 transcripts and rebuild missing or changed chunks. The adoption script records the V2 chunk ledger only after writes succeed. It can be rerun after interruption.
5. Provision the SELECT-only legacy reader. Configure V2's independent webhook secret, internal job secret, V2 video namespace, Moment namespace and sync flags. Leave `SYNC_ON_BOOT=false` to avoid an unbounded catalog sweep.
6. Deploy the verified source commit to the V2 Render service. Its startup runs Prisma migrations before accepting requests. Confirm health and the expected migration status.
7. Renew V2 WebSub subscriptions against the V2 callback. Verify a signed event reaches the durable queue, is processed, and updates V2. Run an authenticated incremental reconciliation to catch changes during cutover.
8. Start the separate V2 processor, transcriber and chunker. Verify each container points to V2 and the V1 containers remain running. The processor's publication cutoff limits the initial audio backlog. Older pending videos can be processed explicitly.
9. Verify video search, Moment search, audio playback, notifications and a test sign-in. Monitor queue depth, API errors, YouTube quota, vector budget and worker restarts.

## User migration

The verified Google subject identifies the legacy account. The email must match and blocked accounts remain blocked. The migration copies subscriptions, preferences, watch state, notes and bookmarks, playback, playlists and notification read state when present, owned videos and Shorts, and signed-in analytics and discovery history. Referenced channel and group records are inserted only when missing. Newer V2 state wins timestamp conflicts. Sessions, device tokens and pending upload jobs are not copied.

A completion receipt prevents later V1 changes from overwriting V2. A failed migration leaves a durable request for the verified account and returns a retryable sign-in response. The background retry processes only these requests. New users without a V1 account receive a completion receipt. Guest device identities cannot be safely matched to a Google account without an explicit verified linking flow. The old app continues to use V1 independently.

## Worker deployment

V2 creates separate Audio.com collections prefixed with `[Prod V2]` so its processor does not modify the legacy collections. New V2 uploads do not reuse title matches from the shared Audio.com account. The account still supplies the upload credentials, and previously migrated tracks retain their existing audio URLs.

Build the processor and chunker images using their repository Dockerfiles. Build the transcriber image using `tools/transcriber/Dockerfile` or tag the existing compatible image as `christian-tube-transcriber:prod-v2`. The production Compose file uses the source baked into the transcriber image. Supply `V2_DATABASE_URL`, `V2_DATABASE_USER`, `LOCAL_PIPELINE_DATABASE_URL`, `V2_AUDIO_COM_TOKEN`, `V2_REDIS_URL`, `V2_REDIS_TOKEN`, `V2_VECTOR_URL`, `V2_VECTOR_TOKEN` and an ISO 8601 `V2_PROCESSOR_PUBLISHED_AFTER` with a timezone through the host secret store. Use `deployment/prod-v2/compose.xpu.yml` for the existing Intel XPU host. The default is CPU.

Run Compose with the project file `deployment/prod-v2/compose.yml`. The V2 workers have separate work volumes and do not use the V1 database. The transcriber retains the existing three-channel English and duration eligibility rules. The chunker has a daily vector budget and retries pending work.

## Monitoring and recovery

Set V2 `DIRECT_URL` to the unpooled Neon endpoint for the same database and schema as `DATABASE_URL`. Startup validates both URLs and runs Prisma migrations over the direct connection. The application continues using the pooled URL. Session advisory locks from migrations can otherwise survive on a pooled server connection and block later deploys.

V2 channel sync and WebSub subscriptions require canonical YouTube channel IDs. During cutover, three unreferenced video-link duplicates were disabled after verifying their existing canonical channels. Keep the canonical records active and resolve new channel submissions before adding them.

Check Render health, signed WebSub subscription logs, the `ProductionV2WebSubDelivery` and `LegacyUserMigrationRequest` queues, `VideoPipelineStatus`, `TranscriptChunkerVideo` and Upstash namespace counts. Check the V2 API's authenticated Moment proxy and search results. Firebase Admin credentials must be valid for the installed app's Firebase project, and devices register their V2 tokens after sign-in. YouTube uploads require a valid OAuth refresh token for the configured Shorts channel.

When the YouTube Data API is unavailable, V2 can verify signed upload events against a matching public player response or completed channel listing. The signed event supplies the publication time, so a delayed or incomplete RSS feed cannot block verification. Unverified, private, unlisted and live videos remain queued for retry. A dedicated Google Cloud project and YouTube API key provide independent quota for V2.

If the V2 deployment fails, keep V1 running. Disable V2 sync and stop only the V2 worker project while investigating. Preserve V2 database and vector data. Re-deploy the last compatible V2 commit with matching environment settings. Never point V2 at V1's database or restore scheduled bulk mirroring. Reconcile missed videos from YouTube after recovery.
