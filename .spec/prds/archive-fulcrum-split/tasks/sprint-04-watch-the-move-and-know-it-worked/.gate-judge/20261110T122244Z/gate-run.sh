#!/bin/bash
# gate-run.sh <N> <command...>
# Clear the pane, type the command exactly, wait until the shell prompt comes back
# (counted, so a command that buffers typed input cannot fool it), then capture.
set -u
N="$1"; shift
CMD="$*"
SESS=gate
PROMPT_RE='^justinrich@laptop holocron %'
tmux send-keys -t "$SESS" -l "clear"; tmux send-keys -t "$SESS" Enter; sleep 0.5
tmux clear-history -t "$SESS"
before=$(tmux capture-pane -p -t "$SESS" -S - | grep -cE "$PROMPT_RE")
tmux send-keys -t "$SESS" -l "$CMD"; tmux send-keys -t "$SESS" Enter
for i in $(seq 1 20000); do
  now=$(tmux capture-pane -p -t "$SESS" -S - | grep -cE "$PROMPT_RE")
  if [ "$now" -gt "$before" ]; then sleep 1; break; fi
  sleep 1
done
tmux capture-pane -p -t "$SESS" -S - > "step-${N}.pane.txt"
sha=$(shasum -a 256 "step-${N}.pane.txt" | awk '{print $1}')
echo "=== step $N captured: step-${N}.pane.txt sha256=$sha"
