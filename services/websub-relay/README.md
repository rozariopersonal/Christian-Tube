# YouTube WebSub relay (Alpha)

Cloudflare acknowledges a delivery only after its Queue accepts the Atom bytes. The Queue retries until the authenticated Render endpoint returns successful JSON with `{"accepted":true}`. An HTML startup page or an empty 204 is not confirmation. Render owns idempotency across retries; this transport deliberately redelivers unless it has a clear acknowledgment.

## Setup

- Worker: `christianapp-alpha-websub-relay`. Queues: `christianapp-alpha-websub` and `christianapp-alpha-websub-failed` (failed deliveries). Use the Alpha deployment workflow; no production resources are touched by this config.
- Variables: `WEB_SUB_CALLBACK_ORIGIN` (HTTPS Worker origin), `RENDER_RELAY_URL` (Alpha HTTPS URL ending in `/sync/webhook/relay`), and `YOUTUBE_CHANNEL_IDS` (one to 20 comma-separated, real Alpha test channel IDs).
- Secrets: `WEB_SUB_CALLBACK_SECRET` (32–128 URL-safe characters) and the distinct `WEB_SUB_RELAY_SECRET` (at least 32 characters, matching Render). Keep the callback URL private: `/youtube/websub/<callback secret>`. Request invocation logging is disabled because those URLs carry the callback credential. Log neither headers nor full request URLs. The authenticated forwarding endpoint uses `x-websub-relay-secret`.
- The public `GET /healthz` confirms that the Worker has valid bindings. It does not contact Render or test the Queue. WebSub verification echoes the challenge only for the exact YouTube feed URLs of configured channels. Configure only a test channel before validating a real event.
- Cron submits a renewal for only those approved channels every day at 02:17 UTC, requesting ten days. A successful hub submission is not confirmation of the actual granted lease or of webhook delivery. Initial rollout must verify the hub challenge and one actual test upload. There is no scheduled video sync.
- Queue retries back off from 20 seconds to one hour. Exhausted retries route to the failed-message queue; monitor that queue and replay failures promptly. Free queues retain messages for 24 hours. The relay cannot recover an event that YouTube never sends.

Run the deterministic Worker tests with `node --test services/websub-relay/worker.test.mjs`. A real rollout also requires testing the Render cold start, duplicate delivery, and one notification on an Alpha Android device, with production not subscribed to the test path.
