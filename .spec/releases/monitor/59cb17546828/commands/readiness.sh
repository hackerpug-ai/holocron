set -euo pipefail
cd "$JUDGE_WT"
date -u +%FT%TZ
git rev-parse HEAD
git ls-remote origin refs/heads/main refs/tags/kb/{verified,deployed,failed}-monitor
jq '{service,only,at}' "$HOLD"
current=$(git rev-parse origin/main)
verified=$(git rev-parse refs/tags/kb/verified-monitor)
deployed=$(git rev-parse refs/tags/kb/deployed-monitor)
for pair in "$deployed $REV" "$verified $REV" "$REV $current" "$deployed $verified"; do
 read -r base tip <<< "$pair"
 if git merge-base --is-ancestor "$base" "$tip"; then echo "$base $tip ancestor=yes"; else echo "$base $tip ancestor=no"; fi
done
for rev in "$verified" "$REV" "$current"; do
 echo "workflow and service definition at $rev"
 git ls-tree "$rev" -- .github/workflows/{cloudflare-deploy,release-monitor}.yml
 git show "$rev:.spec/services.json" 2>/dev/null | jq -c '..|objects|select(.name?=="monitor")|{name,workflow}' || echo 'no service file'
done
git diff --name-status "$verified" "$current" -- .github/workflows/{cloudflare-deploy,release-monitor}.yml
for rev in "$REV" "$verified"; do
 echo "readiness $rev (no dispatch)"
 rc=0
 python3 "$BRAIN_ROOT/tools/release/pre_deploy.py" --repo "$JUDGE_WT" --service monitor --rev "$rev" --hold "$HOLD" || rc=$?
 echo "readiness exit $rc"
done
date -u +%FT%TZ
