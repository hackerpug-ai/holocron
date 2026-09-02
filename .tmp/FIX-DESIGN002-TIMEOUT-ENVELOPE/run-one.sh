#!/usr/bin/env bash
# FIX-DESIGN002-TIMEOUT-ENVELOPE — capture ONE canonical turnkey `pnpm e2e:web` run.
# Usage: bash run-one.sh <n>    (run from anywhere; cd's to the worktree root itself)
#
# Cold boot, private ports (base 24731 / origin 14151 — R4 precedent), explicit
# nonprod DATABASE_URL. Captures started/finished (UTC), full stdout/stderr log,
# exit code, and the seed-gate + summary lines as the per-run gate proof.
set -uo pipefail
N="$1"
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
cd "$ROOT"

# Never overwrite existing evidence for this run number.
for f in run-$N.log run-$N.exit run-$N.started run-$N.finished run-$N-gates.txt; do
  if [[ -e "$DIR/$f" ]]; then echo "refusing to overwrite existing evidence: $f" >&2; exit 1; fi
done

date -u +%Y-%m-%dT%H:%M:%SZ > "$DIR/run-$N.started"

# E2E_BLOB_ROOT: align the specs' blob-root resolution with the harness-
# provisioned root (harness.mjs HOLO_BLOB_ROOT). Needed in worktrees because
# public-asset-route.spec.ts's REPO_ROOT fallback climbs four levels from
# e2e/ and overshoots to the worktrees parent (pre-existing; see
# failed-pair-1/README.md). Env-only — no source change.
DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod \
E2E_BASE_URL=http://127.0.0.1:24731 \
E2E_ORIGIN_URL=http://127.0.0.1:14151 \
E2E_BLOB_ROOT="$ROOT/.tmp/holocron-blobs" \
pnpm e2e:web > "$DIR/run-$N.log" 2>&1
CODE=$?

echo "$CODE" > "$DIR/run-$N.exit"
date -u +%Y-%m-%dT%H:%M:%SZ > "$DIR/run-$N.finished"
grep -E "seed gate passed|playwright summary|suite green|failed" "$DIR/run-$N.log" \
  | grep -vE "^\s*playwright \|\s*$" > "$DIR/run-$N-gates.txt" || true
echo "run-$N exit=$CODE" >&2
exit 0
