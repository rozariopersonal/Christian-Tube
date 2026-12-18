#!/usr/bin/env bash
set -euo pipefail
: "${RENDER_API_KEY:?missing protected Alpha Render API secret}"

sha=$(git rev-parse HEAD)
[[ $(git ls-remote --exit-code --heads origin refs/heads/develop | cut -f1) == "$sha" ]]
readonly service_id=srv-dcgcn3mc6qcc73egf7s0
readonly origin=https://christianapp-alpha.onrender.com
readonly render="https://api.render.com/v1/services/$service_id"

# Check the full service identity before loading the scoped credential.
service=$(curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" "$render")
jq -e --arg id "$service_id" --arg url "$origin" '
  .id == $id and .name == "christianapp-alpha" and .type == "web_service" and
  .branch == "develop" and .serviceDetails.url == $url
' <<< "$service" >/dev/null
relay_secret=$(curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" \
  "$render/env-vars/ARTICLE_NOTICE_RELAY_SECRET" |
  jq -er '(.envVar.value // .value) | select(type == "string" and test("^[a-f0-9]{64}$"))')
echo "::add-mask::$relay_secret"
revision=$(git ls-remote --exit-code https://github.com/rozariopersonal/Christian-Tube-Releases.git refs/heads/main | cut -f1)
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]

umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
code=$(jq -cn --arg revision "$revision" '{revision:$revision}' |
  curl -sS --max-time 90 -o "$scratch/response" -w '%{http_code}' -X POST \
    -H 'Content-Type: application/json' -H "x-content-relay-secret: $relay_secret" \
    --data-binary @- "$origin/notifications/ingest/articles/baseline")
if [[ "$code" != 200 ]] || ! jq -e --arg revision "$revision" '
  .accepted == true and .mode == "baseline" and (.revision | type == "string" and test("^[a-f0-9]{40}$")) and
  ((.status == "initialized" and .revision == $revision) or .status == "already_initialized")
' "$scratch/response" >/dev/null; then
  echo '::error::Alpha did not confirm the silent baseline.'
  exit 1
fi
jq -r '"Alpha article baseline: \(.status); stored revision \(.revision)."' "$scratch/response"
