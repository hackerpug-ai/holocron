#!/usr/bin/env bash
# EDGE-007 — no-gap cutover poller.
#
# Samples the LIVE custom hostname once per second while the holocron-web
# deploy reassigns docs.holocrnlib.com away from the incumbent
# holocron-docs-reader. Each sample prints one line: "<utc-iso> <status>".
# A gap-free cutover log is entirely ` 200`-terminated lines, so the AC-1
# check is `grep -cv ' 200$' cutover-poll.log` printing 0 — any 502/503/
# 000/empty sample in the log is a failed cutover, never noise to dismiss.
#
# Usage: poll-circulating-token.sh <token> [hostname]
#   token    a real circulating share token (the document path /d/<token>)
#   hostname defaults to docs.holocrnlib.com — the hostname being moved
#
# Runs until SIGTERM/SIGINT, or POLL_MAX_SECONDS (default 900) as an orphan
# guard. A failed curl (connect error, timeout) prints 000, never a silent
# skip — the observer failing is itself an observable sample.
set -u

token="${1:?usage: poll-circulating-token.sh <token> [hostname]}"
host="${2:-docs.holocrnlib.com}"
deadline=$(( $(date +%s) + ${POLL_MAX_SECONDS:-900} ))

trap 'exit 0' INT TERM

while [ "$(date +%s)" -lt "$deadline" ]; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
    "https://${host}/d/${token}")"
  case "$code" in
    ''|*[!0-9]*) code=000 ;;
  esac
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code"
  sleep 1
done
