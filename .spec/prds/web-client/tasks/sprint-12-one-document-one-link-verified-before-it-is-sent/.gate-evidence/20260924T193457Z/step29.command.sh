cd /Users/justinrich/Projects/holocron && ( cd /Users/justinrich/Projects/holocron/packages/web && npx wrangler deployments list | tee /Users/justinrich/Projects/holocron/.tmp/EDGE12-001/cycle-1/red/wrangler-deployments-pre-redeploy.txt
python3 - <<'PY'
import json, re
from pathlib import Path
root = Path("/Users/justinrich/Projects/holocron/.tmp/EDGE12-001")
listing = (root / "cycle-1/red/wrangler-deployments-pre-redeploy.txt").read_text()
ids = re.findall(r"Version\(s\):\s+\(100%\)\s+([0-9a-f-]{36})", listing)
if not ids:
    raise SystemExit("no 100% version")
prev = ids[-1]
print("NEWEST_100", prev)
deploy_path = root / "deploy.json"
deploy = json.loads(deploy_path.read_text())
deploy["previousWorkerVersionId"] = prev
deploy_path.write_text(json.dumps(deploy, indent=2) + "\n")
print(deploy_path.read_text())
PY ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step29.raw
