#!/usr/bin/env bash
# =============================================================================
# omlx-bind.sh — FUL-FIX-021
# Arbitrate the :8003 --model-dir bind so a normal operator fleet start
# (`~/start-omlx-node.sh`) keeps serving the provisioned Fulcrum set.
#
#   bash packages/platform/deploy/fleet/omlx-bind.sh seed --node inference2
#   bash packages/platform/deploy/fleet/omlx-bind.sh install-launcher --node inference1
#   bash packages/platform/deploy/fleet/omlx-bind.sh restore --node inference2
#   bash packages/platform/deploy/fleet/omlx-bind.sh print-model-dir --node inference1
#   bash packages/platform/deploy/fleet/omlx-bind.sh stop --node inference2
#
# Pointer: $HOME/models/.omlx-model-dir (one line: the --model-dir path).
# When the file is absent or empty, the launcher defaults to $HOME/models.
# NEVER touches Wi-Fi, Tailscale, or any network interface.
# NEVER operates on a node other than the one named by --node.
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CMD=""
NODE=""

usage() {
  sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
}

while [ $# -gt 0 ]; do
  case "$1" in
    --help|-h) usage ;;
    --node)
      if [ $# -lt 2 ]; then
        echo "ERROR: --node requires a value" >&2
        exit 2
      fi
      NODE="$2"
      shift
      ;;
    --node=*) NODE="${1#--node=}" ;;
    seed|restore|install-launcher|print-model-dir|stop)
      if [ -n "$CMD" ]; then
        echo "ERROR: extra command: $1" >&2
        exit 2
      fi
      CMD="$1"
      ;;
    *)
      echo "ERROR: unknown argument: $1" >&2
      exit 2
      ;;
  esac
  shift
done

if [ -z "$CMD" ]; then
  echo "ERROR: command required (seed|restore|install-launcher|print-model-dir|stop)" >&2
  exit 2
fi
if [ -z "$NODE" ]; then
  echo "ERROR: --node <inference1|inference2> is required" >&2
  exit 2
fi
case "$NODE" in
  inference1|inference2) ;;
  *)
    echo "ERROR: --node must be inference1 or inference2 (got $NODE)" >&2
    exit 2
    ;;
esac

if ! ssh -o BatchMode=yes -o ConnectTimeout=10 "$NODE" 'true' 2>/dev/null; then
  echo "ERROR: ssh $NODE unreachable (use the documented SSH aliases)" >&2
  exit 1
fi

ssh_node() {
  ssh -o BatchMode=yes -o ConnectTimeout=10 "$NODE" "$@"
}

# Pointer-aware operator launcher. Installed over ~/start-omlx-node.sh after
# backing up the pre-edit file as ~/start-omlx-node.sh.pre-FUL-FIX-021.
launcher_body() {
  cat <<'LAUNCHER'
#!/bin/bash
# Mini oMLX server launcher (M4 Pro 64 GB, tight memory).
# Additive backend on :8003 — production :8000 (llama.cpp) untouched.
# Bind 0.0.0.0 so the laptop router can reach via <host>.tail011a51.ts.net:8003.
# FUL-FIX-021: --model-dir from $HOME/models/.omlx-model-dir when present,
# else $HOME/models. --print-model-dir resolves and prints, starts nothing.
set -u

. ~/.zprofile 2>/dev/null
. ~/.profile 2>/dev/null
export PATH=/opt/homebrew/bin:$PATH

PORT=8003
LOG_DIR="$HOME/local-llm/logs"
LOG="$LOG_DIR/omlx-mini-${PORT}.log"
PIDF="$HOME/models/.claude/pids/omlx-mini-${PORT}.pid"
POINTER="$HOME/models/.omlx-model-dir"
DEFAULT_MODEL_DIR="$HOME/models"

POINTER_PRESENT=false
POINTER_VALUE=""
MODEL_DIR="$DEFAULT_MODEL_DIR"
if [ -s "$POINTER" ]; then
  POINTER_VALUE="$(tr -d '\r' < "$POINTER" | sed -n '1p' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  if [ -n "$POINTER_VALUE" ]; then
    POINTER_PRESENT=true
    MODEL_DIR="$POINTER_VALUE"
  fi
fi

print_resolution() {
  echo "pointer_present=$POINTER_PRESENT"
  echo "pointer_file=$POINTER"
  echo "pointer_value=$POINTER_VALUE"
  echo "model_dir_resolved=$MODEL_DIR"
  echo "model_dir_used=$MODEL_DIR"
  echo "launcher=~/start-omlx-node.sh model_dir_used=$MODEL_DIR"
}

if [ "${1:-}" = "--print-model-dir" ]; then
  print_resolution
  exit 0
fi

mkdir -p "$LOG_DIR" "$(dirname "$PIDF")" "$HOME/.omlx/cache"

if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then
  echo "oMLX already running on :${PORT} (PID $(cat "$PIDF"))"
  print_resolution
  exit 0
fi

if lsof -ti :"$PORT" >/dev/null 2>&1; then
  echo "Port ${PORT} in use."
  print_resolution
  exit 1
fi

echo "Starting oMLX on :${PORT} (mini, M4 Pro 64GB)..."
print_resolution
nohup omlx serve \
  --model-dir "$MODEL_DIR" \
  --host 0.0.0.0 \
  --port "$PORT" \
  --paged-ssd-cache-dir "$HOME/.omlx/cache" \
  --hot-cache-max-size 8GB \
  --memory-guard aggressive \
  --max-concurrent-requests 4 \
  > "$LOG" 2>&1 &
echo $! > "$PIDF"
echo "  PID $(cat "$PIDF") → $LOG"
disown

for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${PORT}/v1/models" >/dev/null 2>&1; then
    echo "  :${PORT} READY"
    curl -s "http://127.0.0.1:${PORT}/v1/models" | jq -r '.data[].id' | head -10
    exit 0
  fi
  sleep 2
done

echo "  :${PORT} FAILED to become ready in 120s — check $LOG"
exit 1
LAUNCHER
}

install_launcher() {
  local b64
  b64="$(launcher_body | base64 | tr -d '\n')"
  ssh_node LAUNCHER_B64="$b64" bash -s <<'REMOTE'
set -eu
if [ ! -f "$HOME/start-omlx-node.sh.pre-FUL-FIX-021" ] && [ -f "$HOME/start-omlx-node.sh" ]; then
  cp "$HOME/start-omlx-node.sh" "$HOME/start-omlx-node.sh.pre-FUL-FIX-021"
fi
printf '%s' "$LAUNCHER_B64" | base64 -d > "$HOME/start-omlx-node.sh"
chmod +x "$HOME/start-omlx-node.sh"
echo "launcher_installed=$HOME/start-omlx-node.sh"
if [ -f "$HOME/start-omlx-node.sh.pre-FUL-FIX-021" ]; then
  echo "launcher_backup=$HOME/start-omlx-node.sh.pre-FUL-FIX-021"
fi
REMOTE
}

write_pointer() {
  ssh_node bash -s <<'REMOTE'
set -eu
mkdir -p "$HOME/models"
printf '%s\n' "$HOME/models/fulcrum" > "$HOME/models/.omlx-model-dir"
echo "pointer_file=$HOME/models/.omlx-model-dir"
echo "pointer_value=$(sed -n '1p' "$HOME/models/.omlx-model-dir")"
REMOTE
}

stop_omlx() {
  ssh_node bash -s <<'REMOTE'
set -u
pkill -x omlx-server 2>/dev/null || true
pkill -f "omlx serve" 2>/dev/null || true
for i in $(seq 1 15); do
  lsof -ti :8003 >/dev/null 2>&1 || break
  sleep 1
done
if lsof -ti :8003 >/dev/null 2>&1; then
  lsof -ti :8003 | xargs kill -9 2>/dev/null || true
  sleep 2
fi
if lsof -ti :8003 >/dev/null 2>&1; then
  echo "ERROR: :8003 still listening after stop" >&2
  exit 1
fi
echo "stopped=:8003"
REMOTE
}

start_operator() {
  ssh_node 'bash "$HOME/start-omlx-node.sh"'
}

print_model_dir() {
  ssh_node 'bash "$HOME/start-omlx-node.sh" --print-model-dir'
}

restore_node() {
  echo "restore_helper=packages/platform/deploy/fleet/omlx-bind.sh"
  stop_omlx
  install_launcher
  start_operator
  local resolved
  resolved="$(print_model_dir | sed -n 's/^model_dir_resolved=//p' | tail -n 1)"
  echo "post_restore_model_dir=${resolved}"
}

case "$CMD" in
  install-launcher)
    install_launcher
    ;;
  seed)
    install_launcher
    write_pointer
    echo "seed_ok=$NODE"
    ;;
  stop)
    stop_omlx
    ;;
  print-model-dir)
    print_model_dir
    ;;
  restore)
    restore_node
    ;;
esac
