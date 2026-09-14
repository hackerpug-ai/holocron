# SHELL07-001 cycle-2 evidence index (remediation)

Both reviewer blockers fixed for real; every cycle-1 green AC re-proven live
after the changes (real wrangler-local workerd on 127.0.0.1:8788 + real D1 +
real scrypt).

## red/
- `originless-post-with-body-400.txt` — the blocker-2 defect reproduced live
  on the cycle-1 build before this cycle's fix: POST /api/auth/sign-in/email
  with Content-Type + JSON body but no Origin/Referer ->
  `400 {"message":"[body] Invalid input: expected object, received
  undefined","code":"VALIDATION_ERROR"}` (the silent body drop).

## green/
### Blocker 2 (route.ts body drop)
- `originless-post-with-body-200.txt` — same request shape on the fixed
  build: `HTTP/1.1 200 OK` + both better-auth cookies (HttpOnly,
  SameSite=Lax, no Domain). The fix buffers the tiny auth payload and
  re-attaches it as a string on the origin-stamp path — stream forwarding
  into a rebuilt Request broke downstream body reads under vinext's proxied
  handler request (observed live: locked-stream TypeError with stream
  forwarding; empty parse with a fresh stream). The reviewer's suggested
  `body: request.body` + `duplex:"half"` shape was tried first and failed on
  the real worker; the buffered form is the fix that actually holds.
- `foreign-origin-403.txt` — `Origin: http://evil.example` still refused:
  `403 {"message":"Invalid origin","code":"INVALID_ORIGIN"}` (origin check
  stays ON).

### Blocker 1 (lockfile drift)
- `lockfile-frozen-install.txt` — `pnpm install --frozen-lockfile` true
  exit 0 with the drift reverted to trunk resolutions:
  @storybook/addon-mcp 0.7.0 (not 10.6.0), @types/bun and bun-types 1.4.0
  (not 1.4.2), `@storybook/mcp@0.8.0` and `picoquery@2.5.0` restored,
  better-auth@1.7.4 closure kept. The addon-mcp@0.7.0 / mcp@0.8.0 snapshot
  deps carry valibot@1.5.0 peer suffixes — the version pnpm itself resolved
  for this graph once better-auth landed (trunk's 1.2.0 suffix variant no
  longer exists in this graph).

### AC re-proofs (no regression from cycle 1)
- `ac1-sign-in-200.txt` — verbatim gate-step-5 curl: 200 OK + both cookies,
  HttpOnly + SameSite=Lax, zero Domain, session_data Max-Age=300.
- `ac3-signout-replay.txt` — verbatim gate-step-6 sequence: gate-shape
  sign-out (no Origin, no Content-Type) -> 200 with both cookies expired
  Max-Age=0 + Expires=Thu, 01 Jan 1970 00:00:00 GMT; replay prints null +
  200; D1 session table 0 rows after closing both evidence sessions.
- `ac2-flag-empty-403.txt` — fresh boot with AUTH_ALLOW_BOOTSTRAP empty:
  sign-up probe -> 403 `{"message":"Sign-up is closed."}`, D1 user count
  unchanged at 1 (the AC's verbatim "unchanged at 1" — no stale-worker
  mishap this cycle).
- `ac2-flag-set-signup.txt` — boot with the flag set (harness shape):
  sign-up -> 200, endpoint-created account with a real 161-char scrypt
  salt:hexkey (prefix shown only).

## End state
Local D1 back to the task fixture: 1 user (operator, real scrypt hash), 0
sessions, 1 account. tsc --noEmit exit 0; biome clean on both task files.
