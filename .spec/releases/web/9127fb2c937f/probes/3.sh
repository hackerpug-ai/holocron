set -u
mkdir -p "$TMPDIR/home"
for check in promotion-token status-token status-key; do
  case "$check" in
    promotion-token) missing=CANARY_TOKEN; args=(node packages/web/scripts/promote-web-version.mjs) ;;
    status-token) missing=CANARY_TOKEN; args=(HOLO_KEY_MCP=placeholder node packages/web/scripts/canary-page.mjs status) ;;
    status-key) missing=HOLO_KEY_MCP; args=(CANARY_TOKEN=placeholder node packages/web/scripts/canary-page.mjs status) ;;
  esac
  env -i PATH="$PATH" HOME="$TMPDIR/home" TMPDIR="$TMPDIR" "${args[@]}" >"$TMPDIR/out" 2>"$TMPDIR/err"
  rc=$?
  printf '%s missing=%s exit=%s stdout_bytes=%d\n' "$check" "$missing" "$rc" "$(wc -c < "$TMPDIR/out")"
  cat "$TMPDIR/err"
done
