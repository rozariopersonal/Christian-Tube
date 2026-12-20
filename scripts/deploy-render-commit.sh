#!/usr/bin/env bash
set -euo pipefail
CHANNEL=$1
RENDER_SERVICE_ID=$2
RELEASE_SHA=$3
if [ -n "$RENDER_API_KEY" ] && [ -n "$RENDER_SERVICE_ID" ]; then
  echo "Triggering Render deploy for $CHANNEL ($RENDER_SERVICE_ID)..."
  DEPLOY_URL="https://api.render.com/v1/services/${RENDER_SERVICE_ID}/deploys"
  PAYLOAD=$(jq -cn --arg sha "$RELEASE_SHA" '{clearCache:"do_not_clear",commitId:$sha}')
  DEPLOY=$(curl -fsS --max-time 15 -X POST "$DEPLOY_URL" \
    -H "Authorization: Bearer ${RENDER_API_KEY}" \
    -H "Content-Type: application/json" \
    -d "$PAYLOAD")

  DEPLOY_ID=$(jq -er '.id | select(type == "string" and length > 0)' <<< "$DEPLOY")
  for attempt in {1..24}; do
    if STATUS_JSON=$(curl -fsS --max-time 10 "$DEPLOY_URL/$DEPLOY_ID" \
      -H "Authorization: Bearer ${RENDER_API_KEY}"); then
      STATUS=$(jq -er '.status' <<< "$STATUS_JSON")
      echo "Render $CHANNEL deploy $DEPLOY_ID: $STATUS"
      case "$STATUS" in
        live)
          DEPLOYED_SHA=$(jq -er '.commit.id' <<< "$STATUS_JSON")
          if [ "$DEPLOYED_SHA" = "$RELEASE_SHA" ]; then exit 0; fi
          echo "::error::Render $CHANNEL is live on an unexpected commit."
          exit 1
          ;;
        build_failed|update_failed|pre_deploy_failed|deactivated|canceled)
          echo "::error::Render $CHANNEL deployment stopped: $STATUS."
          exit 1
          ;;
      esac
    fi
    sleep 20
  done
  echo "::error::Render $CHANNEL did not become live before the polling deadline."
  exit 1
else
  echo "::error::Render deploy requires RENDER_API_KEY and the selected channel service ID."
  exit 1
fi
