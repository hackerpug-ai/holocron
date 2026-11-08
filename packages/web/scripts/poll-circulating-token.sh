#!/usr/bin/env bash
# EDGE-007 — no-gap cutover poller. RDR-002 — a 200 alone is not an open.
#
# Samples the LIVE custom hostname on a fixed interval while the holocron-web
# deploy reassigns docs.holocrnlib.com away from the incumbent
# holocron-docs-reader. Each sample prints exactly one line: "<utc-iso> <status>".
# A gap-free cutover log is entirely ` 200`-terminated lines, so EDGE-007's
# AC-1 check is `grep -cv ' 200$' cutover-poll.log` printing 0 — any 502/503/
# 000/empty sample in the log is a failed cutover, never noise to dismiss.
#
# Usage: poll-circulating-token.sh <token> [hostname]
#   token    a real circulating share token (the document path /d/<token>)
#   hostname defaults to docs.holocrnlib.com — the hostname being moved
#
# Environment:
#   POLL_INTERVAL_SECONDS  seconds between samples (default 1)
#   POLL_EXPECT            page text this sample must contain, matched as a FIXED
#                          STRING (page text carries characters a regular
#                          expression would treat as syntax). When it is set, a
#                          200 whose body lacks it prints
#                          "<utc-iso> 200 content-mismatch" — a 200 with the wrong
#                          content is a failed open, not a good one. When it is
#                          unset every line stays "<utc-iso> <status>", the exact
#                          grammar EDGE-007's parser reads.
#   POLL_MAX_SECONDS       orphan guard: total seconds to run (default 900)
#
# Each sample reads the page body and the status in ONE curl call (--max-time 5)
# and throws the body away, so only the one line reaches stdout. `grep -cv ' 200$'`
# on such a log counts failed opens: every line that does not end exactly in ` 200`
# is one, so `502`, `000` and ` 200 content-mismatch` all count.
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
  # One call per sample: the body, then — on its own line — the status code.
  sample="$(curl -s --max-time 5 -w '\n%{http_code}' \
    "https://${host}/d/${token}")"
  code="${sample##*$'\n'}"
  body="${sample%$'\n'*}"
  case "$code" in
    ''|*[!0-9]*) code=000 ;;
  esac
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $code"
  # Fixed-string search of the body only: the expectation is page text, never a
  # pattern, and the status line is not part of what is being matched.
  if [ -n "${POLL_EXPECT:-}" ] && [ "$code" = 200 ] &&
    ! printf '%s' "$body" | grep -qF -- "$POLL_EXPECT"; then
    line="$line content-mismatch"
  fi
  printf '%s\n' "$line"
  sleep "${POLL_INTERVAL_SECONDS:-1}"
done
