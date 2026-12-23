# Pipeline Dashboard

Local web UI for the read-only pipeline dashboard API.

Start the dashboard within the Christian Tube Compose project from the repository root.
Configure the production variables in [Docker services](../../docs/docker-services.md).

```powershell
docker compose up -d --build pipeline-dashboard-web
```

Open `http://localhost:4200`. The API listens on `http://localhost:3001` and reads local PostgreSQL, Neon, and Upstash. Both published ports bind to loopback; the dashboard API skips schema setup and uses read-only PostgreSQL sessions.

The Transcriber tab reads its live queue and eligibility count from the same local PostgreSQL database as the worker. It reports local transcript rows and the Neon outbox (pending, synced, and errors) separately from global Neon pipeline statuses. It uses the channel allowlist, minimum duration, retry limit, ingestion state, and existing-transcript exclusion from the worker configuration.
