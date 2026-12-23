# Christian Tube Docker services

The root `docker-compose.yml` owns the `christianapp` project. It includes
the local database and API, YouTube processor, transcriber, transcript chunker,
and pipeline dashboard. The dashboard is available at
`http://localhost:4200` and its read-only API at `http://localhost:3001`.

Supply the following values through the host secret store or an ignored root
`.env` file before starting Compose.

- `PRODUCTION_DATABASE_URL` and `PRODUCTION_DATABASE_USER`
- `PRODUCTION_AUDIO_TOKEN`
- `PRODUCTION_REDIS_URL` and `PRODUCTION_REDIS_TOKEN`
- `PRODUCTION_VECTOR_URL` and `PRODUCTION_VECTOR_TOKEN`
- `PROCESSOR_PUBLISHED_AFTER`, an ISO 8601 timestamp with a timezone

The transcriber defaults to the local `db` service. Set
`LOCAL_PIPELINE_DATABASE_URL` to override it. The API and dashboard load
`envs/common.env` and `envs/neon.env`. Their paths can be
overridden with `CHRISTIANAPP_COMMON_ENV_FILE` and
`CHRISTIANAPP_APP_ENV_FILE`.

Start the project with `docker compose up -d`. On the Intel XPU host use
`docker compose -f docker-compose.yml -f docker-compose.xpu.yml up -d`.
The default configuration uses CPU transcription.

On Windows, `.\scripts\compose.ps1 up -d` can reuse the configuration of the
existing `christianapp` containers in memory. Add `--xpu` before `up` for
the Intel host. Explicit environment variables and a root `.env` take
precedence. A fresh installation still needs the production settings above.

The existing volumes are reused. Set `CHRISTIANAPP_DB_VOLUME`,
`CHRISTIANAPP_CONTENT_VOLUME`, and `CHRISTIANAPP_PROCESSOR_VOLUME` to use
different volumes. On a new host, create the configured volumes before starting
and tag a compatible `pgvector/pgvector:pg16` image as
`christianapp-postgres:local`, or set `CHRISTIANAPP_DB_IMAGE`.

The existing production database and Upstash namespaces remain unchanged.
The worker environment includes compatibility identifiers used by the
application to verify its production destination.
