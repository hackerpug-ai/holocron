# SHELL07-001 cycle-1 evidence index

All captures against the built vinext Worker on the real wrangler-local
workerd (127.0.0.1:8788), real Cloudflare D1 binding (holocron-web-auth,
local + remote migrations applied), real BetterAuth scrypt hashing.

## red/
- `ac1-sign-in-404.txt` — TRUNK observable before the route existed:
  POST /api/auth/sign-in/email -> `HTTP/1.1 404 Not Found`, zero set-cookie
  lines (route absent; built with app/api excluded, everything else identical).

## green/
- `bootstrap-signup-headers.txt` — the operator created ONLY through the real
  POST /api/auth/sign-up/email (AUTH_ALLOW_BOOTSTRAP=1): 200 + both cookies.
- `ac1-sign-in-200.txt` — AC-1 / gate step 5, verbatim curl: first line
  `HTTP/1.1 200 OK`; `better-auth.session_token` + `better-auth.session_data`
  set-cookie lines, both `HttpOnly` + `SameSite=Lax`, zero `Domain=`;
  session_data carries `Max-Age=300` (the CAP-AUTH-04 cookieCache pin).
- `ac1-sign-in-200-final-source.txt` — AC-1 re-proven from the final
  (post-lint-format) source after a clean rebuild.
- `ac2-flag-empty-403.txt` — fresh boot with AUTH_ALLOW_BOOTSTRAP empty:
  sign-up probe -> `403 FORBIDDEN` `{"message":"Sign-up is closed."}` (the
  hooks.before APIError), D1 user count unchanged. Note inside: one earlier
  probe (probe1) was created by a stale flag=1 worker process that survived a
  blocked kill command; the refused-probe claim is proven by the count being
  unchanged across the 403 (2 -> 2), and probe rows were cleaned after.
- `ac2-flag-set-signup.txt` — boot with AUTH_ALLOW_BOOTSTRAP=1 (harness
  shape): sign-up -> 200, account row created by the endpoint with a real
  scrypt hash (`salt:hexkey`, length 161, prefix shown, full hash never
  printed).
- `ac3-signout-replay.txt` — AC-3 / gate step 6, verbatim sequence: sign-in
  captures the jar; gate-shape sign-out (no Origin header, no Content-Type)
  -> 200 with both cookies expired `Max-Age=0` + `Expires=Thu, 01 Jan 1970
  00:00:00 GMT`; replay of the captured session_token against get-session
  prints `null` + `200`; D1 session table reaches 0 rows (the sign-out
  deletes the row; the leftover AC-1 session was closed with its own captured
  token to show 0).
- `boundary-foreign-origin-refused.txt` — Origin: http://evil.example ->
  `403 INVALID_ORIGIN` (origin check stays ON).
- `tc1-migrations-list.txt` — `wrangler d1 migrations list DB --local`:
  "No migrations to apply!" (remote also applied this session).
- `tc2-origin-wire.txt` + `tc2-origin-wire.jsonl` — sink on
  127.0.0.1:41222 armed as ORIGIN_BASE_URL before boot: ZERO wire entries
  across the whole boot (sign-up, sign-ins, sign-outs, get-session); the
  single jsonl line is the post-window control probe proving the sink was
  alive and logging.
- `tc3-cpu-ms.json` — CDP CPU profiler (workerd inspector, 100us sampling)
  over one real sign-in against the FINAL build: 474 samples -> **47.4 ms CPU
  on the worker isolate thread**, 112 ms wall. An earlier run on the same
  worker (more warm-up traffic before profiling) measured 294 samples ->
  29.4 ms CPU / 57 ms wall; the spread is cold-vs-warm isolate cost. Note:
  exceeds the Workers FREE-plan 10 ms CPU budget, far inside the paid 30 s;
  the deployed settle is SHELL07-013 gate step 17. Supplementary span
  durations (workerd observability, warm): 39-42 ms wall per sign-in POST.

## Local D1 end state
1 user (the operator, real scrypt hash via the real sign-up endpoint),
0 sessions, 1 account — the task fixture state for SHELL07-005.
