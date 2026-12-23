#!/bin/bash
set -e

INSTANCE_ID="${INSTANCE_ID:-christian_tube}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"
WEB_BUILD="$WEB_DIR/dist/web/browser"
WELL_KNOWN_SRC="$ROOT_DIR/apps/mobile/web/.well-known"
OUTPUT_DIR="$ROOT_DIR/.vercel/output"

echo "==> Building Angular web for instance: $INSTANCE_ID"

# Determine target API base URL:
# - Explicit API_BASE_URL env var wins
# - DEPLOY_ENV=alpha (or develop branch preview) -> ALPHA_API_BASE_URL / christianapp-alpha.onrender.com
# - DEPLOY_ENV=beta|staging -> BETA_API_BASE_URL / STAGING_API_BASE_URL / christianapp-beta.onrender.com
PROD_TARGET_URL="$(node "$ROOT_DIR/scripts/production-target.cjs" apiBaseUrl "$INSTANCE_ID")"
EFFECTIVE_API_URL="${API_BASE_URL:-}"
if [ -z "$EFFECTIVE_API_URL" ]; then
  if [ "${DEPLOY_ENV:-}" = "alpha" ] || { [ -z "${DEPLOY_ENV:-}" ] && [ "${VERCEL_GIT_COMMIT_REF:-}" = "develop" ]; }; then
    EFFECTIVE_API_URL="${ALPHA_API_BASE_URL:-https://ct-alpha-api-duvmfihbna-uw.a.run.app}"
  elif [ "${DEPLOY_ENV:-}" = "beta" ] || [ "${DEPLOY_ENV:-}" = "staging" ] || { [ -z "${DEPLOY_ENV:-}" ] && [ "${VERCEL_ENV:-}" != "production" ]; }; then
    EFFECTIVE_API_URL="${BETA_API_BASE_URL:-${STAGING_API_BASE_URL:-https://ct-beta-api-duvmfihbna-uw.a.run.app}}"
  fi
fi

cd "$WEB_DIR"
if [ "${SKIP_ANGULAR_BUILD:-false}" != "true" ] || [ ! -d "$WEB_BUILD" ]; then
  npm ci
  npm run build
else
  echo "==> Reusing prebuilt Angular dist at $WEB_BUILD (SKIP_ANGULAR_BUILD=true)"
fi

# Copy well-known deep-link verification files if present (App Links / Universal Links)
if [ -d "$WELL_KNOWN_SRC" ]; then
  echo "==> Copying .well-known (deep-link verification) assets"
  mkdir -p "$WEB_BUILD/.well-known"
  cp -R "$WELL_KNOWN_SRC/." "$WEB_BUILD/.well-known/" 2>/dev/null || cp -R "$WELL_KNOWN_SRC" "$WEB_BUILD/"
fi

# ---------------------------------------------------------------
# Assemble the Vercel Build Output API directory.
# static/       -> Angular web build (served as-is)
# functions/*.func -> serverless functions (Open Graph resolver)
# config.json   -> routing (SPA fallback + deep-link -> OG)
# ---------------------------------------------------------------
echo "==> Assembling Vercel Build Output (.vercel/output)"
rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR/static"
mkdir -p "$OUTPUT_DIR/functions/og.func"

cp -R "$WEB_BUILD/." "$OUTPUT_DIR/static/"

# Generate channel-badged web logo & favicons (alpha / beta) when applicable
WEB_CHANNEL="${DEPLOY_ENV:-}"
if [ -z "$WEB_CHANNEL" ] && [ "${VERCEL_GIT_COMMIT_REF:-}" = "develop" ]; then
  WEB_CHANNEL="alpha"
fi
if [ "$WEB_CHANNEL" = "staging" ]; then
  WEB_CHANNEL="beta"
fi
ICON_SRC="$ROOT_DIR/instances/$INSTANCE_ID/assets/icon.png"
if [ "$WEB_CHANNEL" = "alpha" ] || [ "$WEB_CHANNEL" = "beta" ]; then
  if [ -f "$ICON_SRC" ]; then
    PYTHON_BIN="$(command -v python3 || command -v python || true)"
    if [ -n "$PYTHON_BIN" ] && "$PYTHON_BIN" -c "import PIL" 2>/dev/null; then
      echo "==> Generating $WEB_CHANNEL web icons (logo.png, favicon.png, favicon.ico)"
      "$PYTHON_BIN" "$ROOT_DIR/scripts/generate-icons.py" "$ICON_SRC" "$WEB_CHANNEL" --web-dir "$OUTPUT_DIR/static"
    elif [ -f "$ROOT_DIR/apps/mobile/assets/logo.png" ]; then
      echo "==> Copying pre-generated mobile $WEB_CHANNEL logo.png to web static assets"
      cp "$ROOT_DIR/apps/mobile/assets/logo.png" "$OUTPUT_DIR/static/logo.png"
      cp "$ROOT_DIR/apps/mobile/assets/logo.png" "$OUTPUT_DIR/static/favicon.png"
    fi
  fi
fi

WEB_ENV="${DEPLOY_ENV:-}"
if [ -z "$WEB_ENV" ] && [ "${VERCEL_GIT_COMMIT_REF:-}" = "develop" ]; then
  WEB_ENV=alpha
fi
if [ "$WEB_ENV" = "staging" ]; then WEB_ENV=beta; fi
if [ -z "$WEB_ENV" ] && [ "${VERCEL_ENV:-}" != "production" ]; then WEB_ENV=beta; fi
if [ "$WEB_ENV" != "alpha" ] && [ "$WEB_ENV" != "beta" ]; then WEB_ENV=prod; fi
echo "==> Writing runtime environment configuration"
WEB_ENV="$WEB_ENV" EFFECTIVE_API_URL="$EFFECTIVE_API_URL" PROD_TARGET_URL="$PROD_TARGET_URL" node -e "
  const fs = require('fs');
  const env = process.env;
  const config = {
    environment: env.WEB_ENV,
    apiBaseUrl: env.EFFECTIVE_API_URL || undefined,
    apiBaseUrls: {
      alpha: (env.WEB_ENV === 'alpha' && env.EFFECTIVE_API_URL) || env.ALPHA_API_BASE_URL || 'https://ct-alpha-api-duvmfihbna-uw.a.run.app',
      beta: (env.WEB_ENV === 'beta' && env.EFFECTIVE_API_URL) || env.BETA_API_BASE_URL || env.STAGING_API_BASE_URL || 'https://ct-beta-api-duvmfihbna-uw.a.run.app',
      prod: (env.WEB_ENV === 'prod' && env.EFFECTIVE_API_URL) || env.PROD_API_BASE_URL || env.PROD_TARGET_URL
    }
  };
  fs.writeFileSync(process.argv[1], 'window.__APP_CONFIG__ = ' + JSON.stringify(config) + ';\n');
" "$OUTPUT_DIR/static/env-config.js"

cp "$ROOT_DIR/serverless/og.js" "$OUTPUT_DIR/functions/og.func/index.js"
cat > "$OUTPUT_DIR/functions/og.func/.vc-config.json" <<'VC'
{
  "runtime": "edge",
  "entrypoint": "index.js"
}
VC

cat > "$OUTPUT_DIR/config.json" <<'CONFIG'
{
  "version": 3,
  "headers": [
    {
      "source": "/index.html",
      "headers": [{ "key": "Cache-Control", "value": "no-cache, no-store, must-revalidate" }]
    },
    {
      "source": "/env-config.js",
      "headers": [{ "key": "Cache-Control", "value": "no-cache, no-store, must-revalidate" }]
    },
    {
      "source": "/(.*\\.(?:js|css))",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/.well-known/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "no-cache, max-age=0" }]
    }
  ],
  "routes": [
    { "src": "/watch(.*)", "dest": "/og?u=/watch$1" },
    { "src": "/shorts(.*)", "dest": "/og?u=/shorts$1" },
    { "src": "/article(.*)", "dest": "/og?u=/article$1" },
    { "src": "/books(.*)", "dest": "/og?u=/books$1" },
    { "src": "/song(.*)", "dest": "/og?u=/song$1" },
    { "src": "/audio(.*)", "dest": "/og?u=/audio$1" },
    { "src": "/bible(.*)", "dest": "/og?u=/bible$1" },
    { "src": "/feed", "dest": "/og?u=/feed" },
    { "handle": "filesystem" },
    { "src": "/.*", "dest": "/index.html" }
  ]
}
CONFIG

echo "==> Build complete: $OUTPUT_DIR"
