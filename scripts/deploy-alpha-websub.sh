#!/usr/bin/env bash
set -euo pipefail
: "${RELAY_DEPLOY_MODE:?missing action mode}"
: "${CLOUDFLARE_ACCOUNT_ID:?missing Cloudflare account ID}"
: "${CLOUDFLARE_API_TOKEN:?missing Cloudflare Alpha environment secret}"
: "${RENDER_API_KEY:?missing Render API secret}"
# Pin the owner-confirmed Alpha service; neither a rename nor a GitHub
# environment secret can redirect this workflow to another service.
readonly alpha_service_id=srv-dcgcn3mc6qcc73egf7s0

mode=$RELAY_DEPLOY_MODE
[[ "$mode" == verify || "$mode" == deploy ]] || exit 1
root=$(git rev-parse --show-toplevel)
sha=$(git rev-parse HEAD)
check_tip() {
  head_sha=$(git ls-remote --heads origin refs/heads/develop | cut -f1)
  [[ -n "$head_sha" && "$head_sha" == "$sha" ]] || { echo "::error::Develop moved; refusing to redeploy an older commit."; exit 1; }
}
check_tip
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

cf="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
render="https://api.render.com/v1/services/$alpha_service_id"
cf_api() { curl -fsS --max-time 30 -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "$@"; }
render_api() { curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" "$@"; }

# Use credentials only for the intended account and service. Never print either
# API response; the Render environment endpoint can include secret values.
service=$(render_api "$render")
jq -e --arg id "$alpha_service_id" \
  '.id == $id and .type == "web_service" and .branch == "develop"' <<< "$service" >/dev/null ||
  { echo "::error::The pinned Render service is not a develop web service."; exit 1; }
render_url=$(jq -er '.serviceDetails.url' <<< "$service")
[[ "$render_url" =~ ^https://[a-z0-9-]+\.onrender\.com$ ]] ||
  { echo "::error::Invalid Alpha Render origin"; exit 1; }
subdomain=$(cf_api "$cf/workers/subdomain" | jq -er '.result.subdomain')
[[ "$subdomain" =~ ^[a-z0-9-]+$ ]] ||
  { echo "::error::Set up a workers.dev subdomain for this Cloudflare account first."; exit 1; }
origin="https://christianapp-alpha-websub-relay.$subdomain.workers.dev"
cf_api "$cf/queues?per_page=1" | jq -e '.success == true' >/dev/null
if [ "$mode" = verify ]; then
  echo "Verified Cloudflare account read access and the Alpha Render service. No changes made."
  exit 0
fi
[[ "$YOUTUBE_CHANNEL_IDS" == UCSaJppP4zb2vivjxYfTqOKw ]] ||
  { echo "::error::The Alpha trial is limited to Braces."; exit 1; }

node --test "$root/services/websub-relay/worker.test.mjs"
channel_ready=false
for attempt in 1 2 3; do
  if channel=$(curl -fsS --max-time 30 "$render_url/channels/$YOUTUBE_CHANNEL_IDS") &&
     jq -e --arg id "$YOUTUBE_CHANNEL_IDS" '.id == $id and .isActive == true' <<< "$channel" >/dev/null 2>&1; then
    channel_ready=true
    break
  fi
  sleep 10
done
[ "$channel_ready" = true ] || { echo "::error::Braces must be an active channel in Alpha."; exit 1; }
check_tip
key_url="$render/env-vars/WEB_SUB_RELAY_SECRET"
key_http=$(curl -sS --max-time 30 -o "$scratch/render-key" -w '%{http_code}' \
  -H "Authorization: Bearer $RENDER_API_KEY" "$key_url")
case "$key_http" in
  200) relay_secret=$(jq -er '(.envVar.value // .value) | select(type == "string" and length >= 32)' "$scratch/render-key");;
  404) relay_secret=$(openssl rand -hex 32);;
  *) echo "::error::Could not read the Alpha relay secret (HTTP $key_http)."; exit 1;;
esac
[[ "$relay_secret" =~ ^[A-Za-z0-9_-]{32,128}$ ]] || { echo "::error::Invalid Alpha relay secret format"; exit 1; }
echo "::add-mask::$relay_secret"
# Derive a separate stable callback credential without storing a second
# plaintext secret in Render or passing a secret on a subprocess command line.
callback_secret=$(printf '%s' "$relay_secret" | node -e '
  const { createHmac } = require("node:crypto");
  const { readFileSync } = require("node:fs");
  console.log(createHmac("sha256", readFileSync(0)).update("ct-alpha-websub-callback-v1").digest("hex"));
')
echo "::add-mask::$callback_secret"
callback="$origin/youtube/websub/$callback_secret"
echo "::add-mask::$callback"

# The unauthenticated probe plus the authenticated empty Atom probe cannot
# enqueue a push. Distinguish application JSON from Render startup HTML.
relay_url="$render_url/sync/webhook/relay"
empty_feed='<feed xmlns="http://www.w3.org/2005/Atom"/>'
probe_backend() {
  local code
  code=$(curl -sS --max-time 80 -o "$scratch/probe" -w '%{http_code}' \
    -H 'Content-Type: application/atom+xml' -H "x-websub-relay-secret: $relay_secret" \
    --data-binary "$empty_feed" "$relay_url") || return 1
  [[ "$code" == 400 ]] && jq -e '.statusCode == 400 and .message == "Invalid Atom event"' "$scratch/probe" >/dev/null 2>&1
}
if [ "$key_http" = 404 ]; then
  printf '%s' "$relay_secret" | jq -Rs '{value:.}' |
    render_api -X PUT -H 'Content-Type: application/json' --data-binary @- "$key_url" >/dev/null
fi
if ! probe_backend; then
  check_tip
  bash "$root/scripts/deploy-render-commit.sh" alpha "$alpha_service_id" "$sha"
  probe_backend || { echo "::error::Alpha app did not acknowledge the authenticated readiness probe."; exit 1; }
fi
code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' \
  -H 'Content-Type: application/atom+xml' --data-binary "$empty_feed" "$relay_url")
[ "$code" = 401 ] || { echo "::error::Unexpected result for unauthenticated Alpha probe (HTTP $code)."; exit 1; }

for q in christianapp-alpha-websub christianapp-alpha-websub-failed; do
  queues=$(cf_api "$cf/queues?name=$q")
  jq -e '.success == true' <<< "$queues" >/dev/null
  if ! jq -e --arg name "$q" '.result | any(.queue_name == $name)' <<< "$queues" >/dev/null; then
    jq -cn --arg name "$q" '{queue_name:$name}' |
      cf_api -X POST -H 'Content-Type: application/json' --data-binary @- "$cf/queues" |
      jq -e '.success == true' >/dev/null
  fi
done

cd "$root/services/websub-relay"
# Values are read from stdin and never persisted beyond this isolated job.
printf '%s\n%s\n' "$relay_secret" "$callback_secret" | jq -Rs \
  '{WEB_SUB_RELAY_SECRET:(split("\n")[0]),WEB_SUB_CALLBACK_SECRET:(split("\n")[1])}' > "$scratch/worker-secrets.json"
npx --yes wrangler@4.175.0 deploy --secrets-file "$scratch/worker-secrets.json" \
  --var "RENDER_RELAY_URL:$relay_url" --var "WEB_SUB_CALLBACK_ORIGIN:$origin" \
  --var "YOUTUBE_CHANNEL_IDS:$YOUTUBE_CHANNEL_IDS"
curl -fsS --retry 3 --max-time 20 "$origin/healthz" | jq -e '.ok == true' >/dev/null

test_challenge=$(openssl rand -hex 16)
topic="https://www.youtube.com/xml/feeds/videos.xml?channel_id=$YOUTUBE_CHANNEL_IDS"
actual=$(curl -fsS --max-time 20 -G \
  --data-urlencode "hub.mode=subscribe" --data-urlencode "hub.topic=$topic" \
  --data-urlencode "hub.challenge=$test_challenge" "$callback")
[[ "$actual" == "$test_challenge" ]] || { echo "::error::Worker did not return the exact YouTube challenge."; exit 1; }

# Submit for Braces only. HTTP 202 is request acceptance, not proof of a real
# upload or a tray delivery. Keep all existing direct subscriptions in place.
hub_code=$(curl -sS --max-time 20 -o "$scratch/hub" -w '%{http_code}' \
  --data-urlencode "hub.mode=subscribe" --data-urlencode "hub.topic=$topic" \
  --data-urlencode "hub.callback=$callback" --data-urlencode 'hub.lease_seconds=864000' \
  https://pubsubhubbub.appspot.com/subscribe)
[[ "$hub_code" =~ ^2[0-9]{2}$ ]] || { echo "::error::YouTube hub returned HTTP $hub_code."; exit 1; }
echo "Worker and queues deployed to Alpha; Braces subscription request accepted by the hub."
echo "A new upload and one Android tray alert are still required for live end-to-end verification."
