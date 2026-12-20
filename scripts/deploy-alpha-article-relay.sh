#!/usr/bin/env bash
set -euo pipefail
: "${CLOUDFLARE_ACCOUNT_ID:?missing Cloudflare account ID}"
: "${CLOUDFLARE_API_TOKEN:?missing Cloudflare Alpha environment secret}"
: "${RENDER_API_KEY:?missing Render API secret}"
: "${ARTICLE_PUBLISH_SECRET:?missing Alpha publisher secret}"
[[ $ARTICLE_PUBLISH_SECRET =~ ^[a-f0-9]{64}$ ]] || {
  echo "::error::Alpha publisher secret must be a 32-byte lowercase hex value."
  exit 1
}

root=$(git rev-parse --show-toplevel)
sha=$(git rev-parse HEAD)
[[ $(git ls-remote --heads origin refs/heads/develop | cut -f1) == "$sha" ]] || {
  echo "::error::Refusing to deploy anything other than the current develop tip."
  exit 1
}
node --test "$root/services/article-relay/worker.test.mjs"
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

readonly service_id=srv-dcgcn3mc6qcc73egf7s0
render="https://api.render.com/v1/services/$service_id"
service=$(curl -fsS --max-time 30 -H "Authorization: Bearer $RENDER_API_KEY" "$render")
jq -e --arg id "$service_id" '.id == $id and .type == "web_service" and .branch == "develop"' <<< "$service" >/dev/null
origin=$(jq -er '.serviceDetails.url' <<< "$service")
[[ "$origin" =~ ^https://[a-z0-9-]+\.onrender\.com$ ]]

cf="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
cf_api() { curl -fsS --max-time 30 -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "$@"; }
subdomain=$(cf_api "$cf/workers/subdomain" | jq -er '.result.subdomain')
[[ $subdomain =~ ^[a-z0-9-]+$ ]]
for queue in christianapp-alpha-articles christianapp-alpha-articles-failed; do
  queues=$(cf_api "$cf/queues?name=$queue")
  jq -e '.success == true' <<< "$queues" >/dev/null
  if ! jq -e --arg name "$queue" '.result | any(.queue_name == $name)' <<< "$queues" >/dev/null; then
    jq -cn --arg name "$queue" '{queue_name:$name}' |
      cf_api -X POST -H 'Content-Type: application/json' --data-binary @- "$cf/queues" |
      jq -e '.success == true' >/dev/null
  fi
done

# Use a separate, stable Worker-to-Render credential. Only the protected
# provisioning workflow sees the Render API token; the sync job never does.
key_url="$render/env-vars/ARTICLE_NOTICE_RELAY_SECRET"
key_status=$(curl -sS --max-time 30 -o "$scratch/render-key" -w '%{http_code}' \
  -H "Authorization: Bearer $RENDER_API_KEY" "$key_url")
case "$key_status" in
  200) relay_secret=$(jq -er '(.envVar.value // .value) | select(type == "string" and test("^[a-f0-9]{64}$"))' "$scratch/render-key");;
  404)
    relay_secret=$(openssl rand -hex 32)
    echo "::add-mask::$relay_secret"
    printf '%s' "$relay_secret" | jq -Rs '{value:.}' |
      curl -fsS --max-time 30 -X PUT -H "Authorization: Bearer $RENDER_API_KEY" \
        -H 'Content-Type: application/json' --data-binary @- "$key_url" >/dev/null
    ;;
  *) echo "::error::Could not load the Alpha article relay credential."; exit 1;;
esac
echo "::add-mask::$relay_secret"
[[ "$relay_secret" != "$ARTICLE_PUBLISH_SECRET" ]] || exit 1

printf '%s\n%s\n' "$ARTICLE_PUBLISH_SECRET" "$relay_secret" |
  jq -Rs '{ARTICLE_PUBLISH_SECRET:(split("\n")[0]), CONTENT_RELAY_SECRET:(split("\n")[1])}' > "$scratch/worker-secrets.json"
cd "$root/services/article-relay"
npx --yes wrangler@4.175.0 deploy --secrets-file "$scratch/worker-secrets.json" --var "RENDER_ARTICLE_ORIGIN:$origin"
echo "Alpha Worker deployed: https://christianapp-alpha-article-relay.$subdomain.workers.dev"
