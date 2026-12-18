#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
workflow="$root/.github/workflows/alpha-article-relay.yml"
grep -Fq "branches: [develop]" "$workflow"
grep -Fq "paths: ['.github/workflows/alpha-article-relay.yml']" "$workflow"
grep -Fq "github.repository == 'rozariopersonal/Christian-Tube' &&" "$workflow"
grep -Fq "github.ref == 'refs/heads/develop' &&" "$workflow"
grep -Fq "environment: Alpha" "$workflow"
grep -Fq "success() && vars.ARTICLE_ALPHA_AUTO_SIGNAL != 'true' &&" "$workflow"
grep -Fq "(github.event_name == 'push' || (github.event_name == 'workflow_dispatch' && inputs.baseline_only))" "$workflow"
test "$(grep -nF 'run: bash scripts/deploy-alpha-article-relay.sh' "$workflow" | cut -d: -f1)" -lt \
  "$(grep -nF 'run: bash scripts/baseline-alpha-articles.sh' "$workflow" | cut -d: -f1)"

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export MOCK_MAIN=1111111111111111111111111111111111111111
export MOCK_RELEASE=2222222222222222222222222222222222222222
export MOCK_OLD=3333333333333333333333333333333333333333
export MOCK_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export MOCK_LOG="$tmp/calls"
export RENDER_API_KEY=fixture-render-key
cat > "$tmp/git" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  "rev-parse HEAD") echo "$MOCK_MAIN";;
  ls-remote*Christian-Tube-Releases*) printf '%s\trefs/heads/main\n' "$MOCK_RELEASE";;
  ls-remote*origin*)
    if [[ "$MOCK_CASE" == superseded ]] && grep -qx secret "$MOCK_LOG"; then echo "$MOCK_OLD";
    else printf '%s\trefs/heads/develop\n' "$MOCK_MAIN"; fi;;
  *) exit 99;;
esac
EOF
cat > "$tmp/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
file=
url=
while (( $# )); do
  case "$1" in
    -o) file=$2; shift;;
    https:*) url=$1;;
  esac
  shift
done
case "$url" in
  https://api.render.com/v1/services/srv-dcgcn3mc6qcc73egf7s0)
    echo service >> "$MOCK_LOG"
    origin=christianapp-alpha
    if [[ "$MOCK_CASE" == wrong_origin ]]; then origin=christianapp-beta; fi
    printf '{"id":"srv-dcgcn3mc6qcc73egf7s0","name":"christianapp-alpha","type":"web_service","branch":"develop","serviceDetails":{"url":"https://%s.onrender.com"}}' "$origin";;
  'https://api.render.com/v1/services/srv-dcgcn3mc6qcc73egf7s0/deploys?status=live&limit=2')
    echo deploy >> "$MOCK_LOG"
    count=$(grep -xc deploy "$MOCK_LOG")
    status=live
    commit="$MOCK_MAIN"
    case "$MOCK_CASE" in
      wrong_sha) commit="$MOCK_OLD";;
      not_live) status=update_in_progress;;
      rollback) if (( count > 1 )); then commit="$MOCK_OLD"; fi;;
      poll) if (( count == 1 )); then commit="$MOCK_OLD"; elif (( count == 2 )); then status=queued; fi;;
    esac
    if [[ "$MOCK_CASE" == ambiguous ]]; then
      printf '[{"deploy":{"status":"live","commit":{"id":"%s"}}},{"deploy":{"status":"live","commit":{"id":"%s"}}}]' "$MOCK_MAIN" "$MOCK_OLD"
    else
      printf '[{"deploy":{"status":"%s","commit":{"id":"%s"}}}]' "$status" "$commit"
    fi;;
  https://api.render.com/v1/services/srv-dcgcn3mc6qcc73egf7s0/env-vars/ARTICLE_NOTICE_RELAY_SECRET)
    echo secret >> "$MOCK_LOG"; printf '{"value":"%s"}' "$MOCK_SECRET";;
  https://christianapp-alpha.onrender.com/notifications/ingest/articles/baseline)
    echo post >> "$MOCK_LOG"
    jq -e --arg r "$MOCK_RELEASE" '. == {revision:$r}' >/dev/null
    case "$MOCK_CASE" in
      queue) echo '{"accepted":true}' > "$file"; printf 202;;
      wrong_result) printf '{"accepted":true,"mode":"baseline","status":"initialized","revision":"%s"}' "$MOCK_OLD" > "$file"; printf 200;;
      already) printf '{"accepted":true,"mode":"baseline","status":"already_initialized","revision":"%s"}' "$MOCK_OLD" > "$file"; printf 200;;
      *) printf '{"accepted":true,"mode":"baseline","status":"initialized","revision":"%s"}' "$MOCK_RELEASE" > "$file"; printf 200;;
    esac;;
  *) exit 99;;
esac
EOF
printf '#!/bin/sh\nexit 0\n' > "$tmp/sleep"
chmod +x "$tmp/"{git,curl,sleep}

run() {
  local mode=$1 want=$2 posts=$3
  : > "$MOCK_LOG"
  local status=0
  PATH="$tmp:$PATH" MOCK_CASE="$mode" bash "$root/scripts/baseline-alpha-articles.sh" >"$tmp/result" 2>&1 || status=$?
  if [[ "$want" == ok && "$status" != 0 || "$want" == fail && "$status" == 0 ]] ||
     [[ $(grep -xc post "$MOCK_LOG" || true) != "$posts" ]]; then
    echo "Unexpected baseline behavior in fixture: $mode" >&2
    exit 1
  fi
}
run poll ok 1
[[ $(grep -xc deploy "$MOCK_LOG") == 4 ]]
run already ok 1
for mode in wrong_sha not_live ambiguous; do
  run "$mode" fail 0
  [[ $(grep -xc deploy "$MOCK_LOG") == 30 ]]
  if grep -qx secret "$MOCK_LOG"; then exit 1; fi
done
run wrong_origin fail 0
if grep -qx secret "$MOCK_LOG"; then exit 1; fi
run rollback fail 0
run superseded fail 0
run queue fail 1
run wrong_result fail 1
echo 'Passed 10 mocked Alpha baseline scenarios and protected workflow guard assertions.'
