# Production operator provenance — sprint-07 (step 19)

> Template created 2026-09-15 by the red-hat remediation (CHG-001). A production operator
> account exists on docs.holocrnlib.com (proven: credentialed sign-in HTTP 200 in
> `.tmp/SHELL07-013/cycle-3`), but no artifact records how it was created. Fill the paragraph
> below and leave this file in place — it is the step-19 provenance artifact.

**Provenance paragraph (filled 2026-09-15; dates approximate where marked):**

The production operator account for docs.holocrnlib.com (justin@hackerpug.com) was created
by the operator (Justin Rich) through the real sign-up entrypoint
(`packages/web/scripts/auth-bootstrap.mjs` POSTing `/api/auth/sign-up/email`) during the
SHELL07-013 deployed-zone cutover work on approximately 2026-09-14/15, inside a one-time
bootstrap window opened with `npx wrangler secret put AUTH_ALLOW_BOOTSTRAP` and closed with
`npx wrangler secret delete AUTH_ALLOW_BOOTSTRAP`. The put/bootstrap/delete sequence itself
was not captured at the time (the red-hat review's step-19 finding — the only recorded
bootstraps were local-harness ones); the end state is proven instead: `wrangler secret
list` shows exactly `BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET,
HOLO_KEY_WEB` — no `AUTH_ALLOW_BOOTSTRAP` (re-verified live 2026-09-15 by two red-hat
reviewers), stranger sign-up returns 403 (`.tmp/SHELL07-013/cycle-3/signup-closed.green.log`),
and the operator credential signs in with HTTP 200 (`.tmp/SHELL07-013/cycle-4/sign-in-cpu.green.log`,
2026-09-15). Date approximation is the operator's best recollection of the cutover window.

**Verification hooks (already captured, for the record):**
- End state: `sign-up → 403` — `.tmp/SHELL07-013/cycle-3/signup-closed.green.log`
- Secret list: `BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET,
  HOLO_KEY_WEB` — no `AUTH_ALLOW_BOOTSTRAP` (re-verified live 2026-09-15 by
  rh-cloudflare and rh-betterauth during the red-hat review)
- Cookie contract: `zone-sign-in-cookie-contract.txt` (this directory; values redacted) —
  `__Secure-better-auth.session_token` + `__Secure-better-auth.session_data`, each
  `HttpOnly; Secure; SameSite=Lax`, no `Domain=` — captured 2026-09-15 AFTER the
  BETTER_AUTH_URL binding + Secure-cookie fix (deploy `4a5182cf`)
