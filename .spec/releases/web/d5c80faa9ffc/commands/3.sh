unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CF_API_TOKEN CF_API_KEY HOLO_KEY_MCP CANARY_DOCUMENT_ID CANARY_TOKEN
for cmd in 'promote-web-version.mjs' 'canary-page.mjs status'; do
  echo "$cmd"
  node packages/web/scripts/$cmd >"$TMPDIR/out" 2>"$TMPDIR/err"
  rc=$?
  printf 'exit=%s stdout_bytes=%s\n' "$rc" "$(wc -c < "$TMPDIR/out")"
  cat "$TMPDIR/err"
done
