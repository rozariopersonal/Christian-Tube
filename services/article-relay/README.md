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
   environment variable `ARTICLE_ALPHA_PUBLISH_ORIGIN`. Keep
   `ARTICLE_ALPHA_AUTO_SIGNAL` off. Set Alpha Render
   `ARTICLE_NOTICES_ENABLED=true` and deploy the article-enabled backend so
   it loads the provisioned credential. The publisher value is never shared
   with Render.
3. Run **Alpha article relay** on develop with baseline-only checked. Verify
   separately that Alpha recorded the current Releases SHA without creating
   article notices and that the Worker cleared the message. GitHub's queue
   acceptance is not proof that the backend completed ingestion.
4. Enable `ARTICLE_ALPHA_AUTO_SIGNAL=true` only after verified baselining.
   Validate the next genuine fresh article publish on Alpha. Inspect the
   Alpha dead-letter queue if backend acceptance does not arrive. The backend
   owns durable deduplication; requests signed within five minutes may arrive
   more than once without generating duplicate notices.

Main/Beta/Production do not deploy or signal this Worker. If these stages are
approved later, provision separate workers, queues, origins, and credentials
per environment. Never point Alpha at another stage or reuse these secrets.
