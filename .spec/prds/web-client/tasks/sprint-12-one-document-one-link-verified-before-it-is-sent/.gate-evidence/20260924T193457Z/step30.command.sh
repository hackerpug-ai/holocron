cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron
git diff --quiet -- packages/web || { echo DIRTY_WEB; git diff --stat -- packages/web; exit 2; }
mkdir -p .tmp/EDGE12-001/cycle-1/green .tmp/EDGE12-001/cycle-1/red
cd packages/web && pnpm run deploy | tee /Users/justinrich/Projects/holocron/.tmp/EDGE12-001/cycle-1/green/s30-deploy.txt
python3 - <<'PY'
import json, re
from datetime import datetime, timezone
from pathlib import Path
root = Path("/Users/justinrich/Projects/holocron/.tmp/EDGE12-001")
log = (root / "cycle-1/green/s30-deploy.txt").read_text(errors="replace")
ids = re.findall(r"Current Version ID:\s*([0-9a-f-]{36})", log)
if not ids:
    raise SystemExit("deploy output has no Current Version ID")
worker = ids[-1]
deploy_path = root / "deploy.json"
deploy = json.loads(deploy_path.read_text())
if worker == deploy.get("previousWorkerVersionId"):
    raise SystemExit("new version id equals the rollback target")
deploy["workerVersionId"] = worker
deploy["deployedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
deploy_path.write_text(json.dumps(deploy, indent=2) + "\n")
print("RECORDED_WORKER", worker)
print(deploy_path.read_text())
PY
echo '--- secrets ---'
cd /Users/justinrich/Projects/holocron/packages/web && npx wrangler secret list
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step30.raw
