set -euo pipefail
test "$(git -C "$JUDGE_WT" rev-parse HEAD)" = "$REV"
test "$(git -C "$WT" rev-parse HEAD)" = "$REV"
test "$(git rev-parse origin/main)" = "$REV"
test ! -e "$BUNDLE/inventory.json"
for k in archive monitor; do
 for file in src migrations scripts package.json; do
  diff -qr "$JUDGE_WT/packages/$k/$file" "$D/stack/packages/$k/$file"
 done
done
for n in 9 10; do
 bash "$GATE_REFS/verify-gate-evidence.sh" --capture-identity "$JUDGE_WT" "$SPRINT_ID" "$n" before > "$EVIDENCE_DIR/step$n.acceptance.before.json"
 jq -e --slurpfile frozen "$EVIDENCE_DIR/acceptance-identity.json" '.identity==$frozen[0]' "$EVIDENCE_DIR/step$n.acceptance.before.json" >/dev/null
done
function capture_after(){
 for n in 10 9; do
 bash "$GATE_REFS/verify-gate-evidence.sh" --capture-identity "$JUDGE_WT" "$SPRINT_ID" "$n" after > "$EVIDENCE_DIR/step$n.acceptance.after.json"
 done
}
trap capture_after EXIT
doppler run -p holocron -c dev -- python3 "$D/drive.py"
