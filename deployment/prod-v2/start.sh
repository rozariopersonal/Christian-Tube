#!/bin/sh
set -eu
[ "${PRODUCTION_GENERATION:-}" = "v2" ] || { echo "Expected production generation v2" >&2; exit 1; }
[ "${PROD_V2_MIGRATIONS_READY:-}" = "true" ] || { echo "Production v2 migration baseline is not approved" >&2; exit 1; }
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${DIRECT_URL:?DIRECT_URL is required}"
: "${AUTH_JWT_KEYS:?AUTH_JWT_KEYS is required}"
SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" && pwd)
node "$SCRIPT_DIR/validate-migration-url.cjs"
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy
if [ -f dist/main.js ]; then
  exec node dist/main.js
elif [ -f dist/src/main.js ]; then
  exec node dist/src/main.js
fi
echo "Compiled backend entry point is missing" >&2
exit 1
