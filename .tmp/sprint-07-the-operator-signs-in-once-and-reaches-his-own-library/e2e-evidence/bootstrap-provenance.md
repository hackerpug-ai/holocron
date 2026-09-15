# Production operator provenance — sprint-07 (step 19)

> Template created 2026-09-15 by the red-hat remediation (CHG-001). A production operator
> account exists on docs.holocrnlib.com (proven: credentialed sign-in HTTP 200 in
> `.tmp/SHELL07-013/cycle-3`), but no artifact records how it was created. Fill the paragraph
> below and leave this file in place — it is the step-19 provenance artifact.

**Provenance paragraph (fill in):**

The production operator account for docs.holocrnlib.com was created by <who> on <date>,
through the real sign-up entrypoint (`packages/web/scripts/auth-bootstrap.mjs` POSTing
`/api/auth/sign-up/email`) during a one-time bootstrap window opened with
`npx wrangler secret put AUTH_ALLOW_BOOTSTRAP` and closed with `npx wrangler secret delete
AUTH_ALLOW_BOOTSTRAP`. After closure, `npx wrangler secret list` showed
<exactly the four expected secrets / list what it showed> and stranger sign-up returned 403
(proven in `.tmp/SHELL07-013/cycle-3/signup-closed.green.log`). Approximations are marked
as such: <none / list>.

**Verification hooks (already captured, for the record):**
- End state: `sign-up → 403` — `.tmp/SHELL07-013/cycle-3/signup-closed.green.log`
- Secret list: `BETTER_AUTH_SECRET, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET,
  HOLO_KEY_WEB` — no `AUTH_ALLOW_BOOTSTRAP` (re-verified live 2026-09-15 by
  rh-cloudflare and rh-betterauth during the red-hat review)
- Cookie contract: `<fill after RUN-ONCE.md Step 19a — point at zone-sign-in-cookie-contract.txt>`
