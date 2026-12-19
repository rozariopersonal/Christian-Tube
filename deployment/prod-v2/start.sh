#!/bin/sh
set -eu
[ "${PRODUCTION_GENERATION:-}" = "v2" ] || { echo "Expected production generation v2" >&2; exit 1; }
[ "${PROD_V2_MIGRATIONS_READY:-}" = "true" ] || { echo "Production v2 migration baseline is not approved" >&2; exit 1; }
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${AUTH_JWT_KEYS:?AUTH_JWT_KEYS is required}"
npx prisma migrate deploy
exec node dist/main.js
