set -euo pipefail
cd "$D"
for n in 1 2 3 4 5 6 7; do
 bash "$GATE_REFS/verify-gate-evidence.sh" --capture-identity "$JUDGE_WT" "$SPRINT_ID" "$n" before > "$EVIDENCE_DIR/step$n.acceptance.before.json"
 jq -e --slurpfile frozen "$EVIDENCE_DIR/acceptance-identity.json" '.identity==$frozen[0]' "$EVIDENCE_DIR/step$n.acceptance.before.json" >/dev/null
 rc=0
 ssh -o BatchMode=yes holocron "~/.cache/$LINUX/linux bash -s -- $n $REV" < "$BUNDLE/commands/linux.sh" 2>&1 | python3 "$BUNDLE/commands/readback.py" "$n" "$BUNDLE" > "$BUNDLE/S$n.log" || rc=$?
 bash "$GATE_REFS/verify-gate-evidence.sh" --capture-identity "$JUDGE_WT" "$SPRINT_ID" "$n" after > "$EVIDENCE_DIR/step$n.acceptance.after.json"
 echo "$(date -u +%FT%TZ) S$n exit $rc" | tee -a "$D/linux-progress.log"
 if ((rc)); then tail -c 600 "$BUNDLE/S$n.log"; exit "$rc"; fi
done
