# RUN-ONCE — earn gate steps 17 and 19 (sprint-07)

Red-hat F-001 (CRITICAL): steps 17/19 claimed PASS with no captured execution anywhere.
This is the one human session that earns them back. Credential comes from your password
manager — **never** typed into any file, flag default, or commit.

## Pre-step (one-time)

```bash
cd ~/Projects/holocron
mkdir -p .tmp/SHELL07-013/cycle-4
set -a; source .env; set +a   # if your operator credential lives in .env; otherwise export the two vars manually
```

## Step 17 — real edge sign-in CPU via wrangler tail

```bash
HOLO_OPERATOR_EMAIL='<operator email>' \
HOLO_OPERATOR_PASSWORD='<operator password>' \
node packages/web/scripts/verify-auth-deployed.mjs --case sign-in-cpu \
  2>&1 | tee .tmp/SHELL07-013/cycle-4/sign-in-cpu.green.log
```

**Expected (last lines):**
```
sign-in: HTTP 200
cpuMs: <number>
plan: accommodated
sign-in-cpu: PASS
```
The script fail-closes on a missing/empty credential (cycle-1 precedent) — if it prints a
credential error, the env vars didn't reach it; do not work around, re-export.

## Step 19a — deployed cookie contract capture

```bash
curl -s -D - -o /dev/null -X POST https://docs.holocrnlib.com/api/auth/sign-in/email \
  -H 'Content-Type: application/json' -H 'Origin: https://docs.holocrnlib.com' \
  -d '{"email":"<operator email>","password":"<operator password>"}' \
  | tee ".tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/zone-sign-in-cookie-contract.txt"
```

**Expected:** `HTTP/2 200` and two `set-cookie` lines beginning `better-auth.session_token=`
and `better-auth.session_data=`, each carrying `HttpOnly`, `Secure`, `SameSite=Lax`, and no
`Domain=` attribute.

## Step 19b — operator provenance (dictate, don't script)

Append one paragraph to
`.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/bootstrap-provenance.md`
answering: who created the production operator, when (date), under what flag window
(`wrangler secret put AUTH_ALLOW_BOOTSTRAP` → `scripts/auth-bootstrap.mjs` → `wrangler secret
delete`), and whether the flag was verified deleted afterward (`wrangler secret list` shows no
`AUTH_ALLOW_BOOTSTRAP`). Approximate dates are fine; say so if approximate.

## After both

Tell the orchestrator. It flips gate-results.json steps 17/19 to `pass` citing these
artifacts, bumps steps_passed 18 → 20, and re-runs the relabel check. Delete the two exported
shell vars afterwards (`unset HOLO_OPERATOR_EMAIL HOLO_OPERATOR_PASSWORD`).
