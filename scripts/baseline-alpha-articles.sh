#!/usr/bin/env bash
set -euo pipefail
: "${RENDER_API_KEY:?missing protected Alpha Render API secret}"

sha=$(git rev-parse HEAD)
assert_develop_tip() {
  local tip
  tip=$(git ls-remote --exit-code --heads origin refs/heads/develop | cut -f1)
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ || "$tip" != "$sha" ]]; then
    echo '::error::The Alpha baseline requires the current develop checkout.'
    exit 1
  fi
}
assert_develop_tip
readonly service_id=srv-dcgcn3mc6qcc73egf7s0
readonly render="https://api.render.com/v1/services/$service_id"

# Match the relay's pinned Render service check. Display names and Render
# onrender.com subdomains can change independently of the service ID.
if ! service=$(curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" "$render" 2>/dev/null); then
  echo '::error::Could not read the pinned Alpha Render service.'
  exit 1
fi
if ! jq -e --arg id "$service_id" '
  .id == $id and .type == "web_service" and .branch == "develop"
' <<< "$service" >/dev/null 2>&1; then
  echo '::error::The pinned Render service did not report the expected Alpha identity (ID, branch, and type).'
  exit 1
fi
if ! origin=$(jq -er '.serviceDetails.url | select(type == "string")' <<< "$service" 2>/dev/null) ||
  [[ ! "$origin" =~ ^https://[a-z0-9-]+\.onrender\.com$ ]]; then
  echo '::error::The pinned Alpha Render service did not report a valid HTTPS onrender.com origin.'
  exit 1
fi
readonly origin
# Render List deploys returns [{deploy:{status,commit:{id}},cursor}].
# Restrict to live deployments; refuse ambiguous or mismatched results.
live_is_checkout() {
  local deployments
  deployments=$(curl -fsS --max-time 10 -H "Authorization: Bearer $RENDER_API_KEY" "$render/deploys?status=live&limit=2") || return 1
  jq -e --arg sha "$sha" '
    type == "array" and length == 1 and
    .[0].deploy.status == "live" and .[0].deploy.commit.id == $sha
  ' <<< "$deployments" >/dev/null
}
ready=false
for ((attempt=1; attempt<=30; attempt++)); do
  if live_is_checkout; then
    ready=true
    break
  fi
  if (( attempt < 30 )); then sleep 10; fi
done
if [[ "$ready" != true ]]; then
  echo '::error::Render did not report this exact develop SHA as the unique live Alpha deploy within the poll budget.'
  exit 1
fi
relay_secret=$(curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" \
  "$render/env-vars/ARTICLE_NOTICE_RELAY_SECRET" |
  jq -er '(.envVar.value // .value) | select(type == "string" and test("^[a-f0-9]{64}$"))')
echo "::add-mask::$relay_secret"
revision=$(git ls-remote --exit-code https://github.com/rozariopersonal/Christian-Tube-Releases.git refs/heads/main | cut -f1)
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]

umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
# Protect the POST against a superseded runner or a last-minute rollback.
if ! live_is_checkout; then
  echo '::error::The exact Alpha deploy is no longer live.'
  exit 1
fi
assert_develop_tip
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
