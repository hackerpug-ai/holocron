set -eu -o pipefail
umask 077
rev=$(git rev-parse HEAD)
test "$rev" = "$2"
test -z "$(git status --porcelain)"
cmp pnpm-lock.yaml node_modules/.pnpm/lock.yaml
echo "HEAD=$rev tree=$(git rev-parse HEAD^{tree}) clean installed_lock=matched Linux=$(uname -m) node=$(node -v) bash=$BASH_VERSION"
export CI=1 WRANGLER_SEND_METRICS=false WRANGLER_SEND_ERROR_REPORTS=false CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_WRITE_LOGS=false
cd packages/monitor
pkg=$PWD
driver() { echo "driver $*"; verify/driver "$@" 2>&1; }
root=$(mktemp -d)
names=ALERT_WEBHOOK_URL,CANARY_URL,DOOR_PROBE_KEY
localstatus() {
  echo "relative status --local --persist-to $1 --secret-names $names ${@:2}"
  local code=0
  (cd "$root" && node "$pkg/scripts/status.mjs" --local --persist-to "$1" --secret-names "$names" "${@:2}") 2>&1 || code=$?
  echo "caller=$root state=$1 exit=$code"
}
lifecycle() (
  export MONITOR_VERIFY_ROOT="$root/$1" MONITOR_VERIFY_OWNER="monitor-$root-$1"
  echo "case $1"
  shift
  trap 'driver cleanup' EXIT
  feature=$1
  shift
  driver launch --candidate "$rev" "$@" || { driver doctor --candidate "$rev" || true; driver evidence || true; exit 3; }
  driver doctor --candidate "$rev"
  rc=0
  if [[ "$feature" = startup ]]; then driver observe rows || rc=$?
  else driver drive "$feature" || rc=$?; fi
  if ((rc)); then driver doctor --candidate "$rev" || true; fi
  if [[ "$feature" = heartbeat ]]; then driver observe rows; driver observe receiver; fi
  if [[ "$feature" = status-command ]]; then
    state=$(node -p "require('$MONITOR_VERIFY_ROOT/instance.json').work")
    names=$(node - "$MONITOR_VERIFY_ROOT" "$state/monitor" <<'NAMES'
const instance = require(process.argv[2]+'/instance.json')
const {actions} = require(instance.dir+'/evidence/index.json')
const restart = actions.findLastIndex(a=>a.sent?.restart==='monitor')
const installed = actions[restart]?.read_back
if (JSON.stringify(installed)!=='["ALERT_WEBHOOK_URL","DOOR_PROBE_KEY"]') throw Error("Check installed names at monitor restart")
const calls=actions.slice(restart+1).map(a=>a.sent).filter(s=>Array.isArray(s)&&s.includes('--secret-names'))
if (!calls.length || !calls.every(s=>s[s.indexOf('--persist-to')+1]===process.argv[3] && s[s.indexOf('--secret-names')+1]===installed.join(','))) throw Error("Status settings or state differ from the restart")
console.log(calls[0][calls[0].indexOf('--secret-names')+1])
NAMES
)
    echo "driver status --local --persist-to $state/monitor --secret-names $names"
    localstatus "${state#"$root"/}/monitor" --since 30m
  fi
  driver evidence || true
  driver cleanup
  trap - EXIT
  driver evidence
  node - "$MONITOR_VERIFY_ROOT" <<'NODE'
const fs=require('fs'),z=require('zlib')
const file=require(process.argv[2]+'/instance.json'), index=fs.readFileSync(file.dir+'/evidence/index.json')
console.log("index.gz",z.gzipSync(index).toString("base64"))
console.log('work_exists',fs.existsSync(file.work),'processes',JSON.stringify(file.processes))
NODE
  exit "$rc"
)
case $1 in
1) driver describe; driver launch --candidate "$rev" --dry-run ;;
2) lifecycle startup startup ;;
3) lifecycle standard page-alerts; lifecycle fault page-alerts --fault refused-alert-is-forgotten ;;
4) lifecycle door door-alerts ;;
5) lifecycle daily heartbeat ;;
6) lifecycle status status-command ;;
7)
  export HOME="$root" WRANGLER_REGISTRY_PATH="$root/registry"
  wrangler="$pkg/../../node_modules/.bin/wrangler"
  "$wrangler" d1 migrations apply DB --local --persist-to "$root/db" >/dev/null
  for age in 172740000 172800000 259200000; do
    now=$(node -p 'Date.now()')
    sql="DELETE FROM probe_results; INSERT INTO probe_results(at,target,class) VALUES ($now-$age,'pages','ok'),($now,'pages','ok'),($now,'door','ok');"
    if (( age > 172800000 )); then sql+=" INSERT INTO heartbeats(at,expected_every_s,probes_24h,failed_24h) VALUES ($now-$age,86400,2,0);"; fi
    echo "probe age ms at insert $age"
    "$wrangler" d1 execute DB --local --persist-to "$root/db" --command "$sql" >/dev/null
    "$wrangler" d1 execute DB --local --persist-to "$root/db" --command 'SELECT * FROM probe_results; SELECT * FROM heartbeats;' --json
    localstatus db --since 30m
  done
  node --input-type=module <<'NODE'
import {verdictOf} from './scripts/status.mjs';
for (const age of [172799999,172800000]) {const now=Date.now();console.log({age,...verdictOf({now,firstProbeAt:now-age,lastProbeAt:now,lastHeartbeat:null,unconfigured:false})})}
NODE
  localstatus no-schema ;;
esac
git status --porcelain
git rev-parse HEAD
