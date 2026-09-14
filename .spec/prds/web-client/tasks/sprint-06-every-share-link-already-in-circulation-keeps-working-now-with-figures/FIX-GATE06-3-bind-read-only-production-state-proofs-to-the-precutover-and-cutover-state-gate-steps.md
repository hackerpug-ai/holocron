# TASK: FIX-GATE06-3 — Dedicated read-only production-state proofs for the pre-cutover and cutover-state gate steps

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 8 · **Wave:** G
> **Status:** ✅ Completed
> **Commit:** `842dd64c7da44bdd16983a66e3ca9cc3e19ea43d` (reviewer `cloudflare-workers-reviewer` APPROVED cycle 1; merged as `da65b8b67`)
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **Supersedes:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`, `packages/web/scripts/mint-e2e-share-link.mjs`, `packages/web/scripts/lib/platform-mcp-call.mjs`

## What this does

This task creates EIGHT brand-new, dedicated, mutation-free test files (each grepped clean of every
mutating verb — see TC-ZERO) that prove gate steps 16-23, 25 and 27 against the real production
Cloudflare account and the real `docs.holocrnlib.com` hostname, and restructures MCP-005's
`--fetch-live` mint driver so it can reach GREEN at all and so no failure after a document is shared
ever leaves it public.

**Why not reuse `edge-006-provisioning.test.mjs`/`edge-007-cutover.test.mjs`?** Those files are
EDGE-006's and EDGE-007's own historical, one-time provisioning/cutover record — they legitimately
contain mutating verbs (`wrangler deploy`, `deployPreview()`, `wrangler secret put`; that IS their job).
A locked human-testing-gate flow selects a test by `-t <substring>`; nothing prevents a future `-t`
typo, an empty selector, or a config regression from running the WHOLE file, mutating verbs included.
The only static guarantee against that is a file that contains NONE — verified by grep, in review, and
re-verifiable forever after.

**Why MCP-005's `--fetch-live` needed restructuring, not just a new RED method.**
`packages/web/scripts/lib/platform-mcp-call.mjs`'s `postJsonRpc` sends no `CF-Access-Client-Id`/
`CF-Access-Client-Secret` headers, and `mint-e2e-share-link.mjs`'s `--fetch-live` mode POSTs every
`/mcp` call to the Access-gated tunnel `https://origin-docs.holocrnlib.com` (verified live: an
anonymous `POST /mcp` there returns `403` with `cf-access-domain`). `tools/list` — the FIRST call the
script makes — dies before anything is created; GREEN is unreachable today, independent of any RED
question. Separately, `platform-mcp-call.mjs`'s `die()` calls `process.exit(1)`
(`platform-mcp-call.mjs:22-25`) — a process exit SKIPS any enclosing `finally` block. So even after the
tailnet fix (below), any MCP failure between the throwaway's `share_document` and its `unshare_document`
(a timeout, a non-2xx, an SSE-envelope failure, an `isError` result) exits the process with the
throwaway PUBLIC and the `finally`'s cleanup never runs. AC-9 below fixes both defects.

## How to verify

- **AC-1:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"` — exit 0
- **AC-2:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"` — exit 0 ALWAYS (see AC-2: the test itself absorbs the accepted `NO_FIGURE_BEARING_SHARED_DOCUMENT` halt and reports it in evidence rather than propagating a non-zero exit code, since `run_flow.py` only ever grades `exit_code==0` as a candidate PASS)
- **AC-3:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"` — exit 0
- **AC-4:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"` — exit 0
- **AC-5:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"` — exit 0
- **AC-6:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"` — exit 0
- **AC-7:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"` — exit 0
- **AC-8:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"` — exit 0
- **AC-9:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"` — exit 0, `.tmp/MCP-005/mcp-005-fetch-live.json` exists and is fresh, stdout contains `tools/call unshare_document via POST /mcp -> {"documentId"` and contains no `CLEANUP FAILED`
- **AC-10:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"` — exit 0 (never fails on finding an orphan; only fails if the audit call itself cannot run)
- **TC-ZERO:** see the exact command in CRITICAL CONSTRAINTS.

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/gate06-account-scope.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-access-policy.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs (MODIFY — supersedes)`
- `packages/web/scripts/mint-e2e-share-link.mjs (MODIFY — supersedes; see AC-9)`
- `packages/web/scripts/lib/platform-mcp-call.mjs (MODIFY — supersedes; see AC-9)`

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`, `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` — untouched.
- `packages/docs-reader/wrangler.jsonc`, `packages/web/wrangler.jsonc` — read-only reference only; AC-7's RED uses a TEMP copy OUTSIDE this tree, never a committed edit.
- Any file not explicitly listed in WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- **TC-ZERO.** The mutating-verb pattern is committed ONCE, as an ERE pattern file, at
  `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`
  (one alternative per line; `grep -E -f` ORs them). Invoke it identically everywhere it is used —
  this file, FIX-GATE06-4, and GATE06-AMENDMENT.md all reference the SAME file, never a copy-pasted
  string:

  ```
  grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere <file>
  ```

  (run from the repo root — **fixed cycle 6, R1 non-blocking: the path above is already
  repo-root-relative; the stale parenthetical suggesting it also works from the sprint's own directory
  is removed**).

  **Must print `0`** on: all eight `gate06-*.test.mjs` files above, and
  `packages/web/scripts/lib/platform-mcp-call.mjs`, and `packages/web/scripts/capture-circulating-baseline.sh`
  (spawned by `gate06-corpus-baseline.test.mjs`; `gate06-worker-attribution.test.mjs` PINS its identity
  constants and does NOT spawn it — **fixed cycle 5, R1/R5(e): the earlier claim that it did was
  stale**. It is READ-ONLY and must never gain a mutating call).

  **The named exception set — stated ONCE here, and referenced by name (never re-derived) everywhere
  else this document needs it:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs` (the
  TEST FILE, which spawns each of the other three below as a real subprocess for its different ACs),
  `packages/web/scripts/mint-e2e-share-link.mjs`,
  `packages/web/scripts/revoke-e2e-shared-document.mjs` (loopback-only; its own `DEFAULT_ORIGIN_URL` is
  `http://127.0.0.1:4111`, and `mcp-005-share-link-drivers.test.mjs` always pins `VERIFY_ORIGIN_URL` to
  that loopback for every local case that spawns it), and
  `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` (a SEPARATE test file that ALSO
  spawns the same revoke driver — **fixed cycle 5, R1: neither of these two is spawned BY
  `mint-e2e-share-link.mjs`, which never invokes the revoke driver at all**). These four are the
  ONLY files this task's TC-ZERO does not require to print `0` — their MCP mutations are either the
  designed, self-cleaning throwaway lifecycle (`mcp-005-share-link-drivers.test.mjs`,
  `mint-e2e-share-link.mjs`) or a pre-existing, loopback-pinned, already-shipped local driver this task
  does not touch (`revoke-e2e-shared-document.mjs` and its sprint-05 test).

  **Positive controls, run BEFORE trusting any `0`:**
  - `grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs` must print
    `>= 6`.
  - `grep -nEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` must show a match
    AT LINE 89 SPECIFICALLY (`grep -n`, checked by line number, not merely a nonzero count — line 89 is
    `const INCUMBENT_ROLLBACK = "pnpm --filter holocron-docs-reader run deploy";`, a single-string
    `run deploy` form earlier count-only controls could pass on comment lines alone without ever
    matching).
  - If either control fails, the pattern file itself is broken — fix `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`, never the
    target files. Verified this cycle (re-run against the cycle-5 pattern file, counts corrected
    from cycle 4's swapped draft): `edge-006-provisioning.test.mjs` → `6`;
    `edge-007-cutover.test.mjs` line 89 → matched (full file count `7`); `token-matrix-live.spec.ts`,
    `lib/platform-mcp-call.mjs`, `capture-circulating-baseline.sh` → `0`; the four named exception files
    (`mcp-005-share-link-drivers.test.mjs`, `mint-e2e-share-link.mjs`,
    `revoke-e2e-shared-document.mjs`, `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs`)
    → `6`, `21`, `6`, `2` respectively (all nonzero, all expected).

- **No test in this task may read a pre-existing `.tmp` file written by a DIFFERENT test's prior run.**
  `gate06-worker-attribution.test.mjs` pins a real, currently-circulating production token
  (`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`) and its title as literal constants — the same pattern
  `token-matrix-live.spec.ts:51-58` already uses — rather than reading `zone-baseline.json` from another
  test's run. `gate06-corpus-baseline.test.mjs` still WRITES that file fresh every run (gate step 17's
  own literal instruction), but nothing else in this task depends on reading it.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — gate step 16

GIVEN the live wrangler session WHEN `npx wrangler whoami` is run (read-only) THEN the account id
matches `GATE06_EXPECTED_ACCOUNT_ID` (env, default `d5110b1895ee190e145c0c8756f49879`) and the scope
list shows `workers (write)`, `workers_scripts (write)`, `workers_routes (write)`.

- **FLOW_REF:** `EDGE-PROD/cloudflare-account-is-pinned` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-account-scope.test.mjs`
- **VERIFICATION_SERVICE:** live wrangler session against the real Cloudflare account
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"`
- **ENV (production default):** `GATE06_EXPECTED_ACCOUNT_ID` default `d5110b1895ee190e145c0c8756f49879`. No other prerequisite beyond an authenticated `wrangler` session.
- **RED:** export `CLOUDFLARE_API_TOKEN=deliberately-invalid-token` in the calling shell (never in the locked `run_cmd` itself, so `cmd_sha` never changes). `wrangler whoami` cannot authenticate and prints no account id; the test's own `expect(accountId).toBeTruthy()` (checked BEFORE the equality-to-default check) catches this — a real auth rejection, not a crash.
- **GOVERNED CHECK:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs --policy .spec/e2e-policy/production-infra-surface.json --governed` — exit 0. Same command with `coldboot_check.py` and `.spec/e2e-policy/production-infra-coldboot.json` — exit 0.
- **RUN_FLOW GATE:** `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --step 16 --expect green` reports `PASS` (run from the repo root — **fixed cycle 5, R5: `--sprint-dir .` only works from inside the sprint's own directory, and every other command in this document is repo-root-relative**).

### AC-2 — gate step 17

GIVEN the production corpus WHEN `capture-circulating-baseline.sh` is spawned FRESH from inside this
test THEN it writes `zone-baseline.json` and reports the real corpus counts.

- **The test ALWAYS exits 0.** It spawns the script, reads its real exit code and stderr, and CLASSIFIES
  the result itself rather than propagating the script's own exit code — `run_flow.py` grades a flow
  PASS only on `exit_code==0`, so a locked flow whose underlying script legitimately exits `1` on its
  one accepted halt can never be graded green unless the TEST absorbs that classification. The test's
  own assertions are:
  - IF the script's stderr contains the exact string `NO_FIGURE_BEARING_SHARED_DOCUMENT`: assert
    `circulatingTokens >= 1` in the written `zone-baseline.json` (a corpus with SOME circulating tokens
    but none figure-bearing is the accepted state), record `haltReason: "NO_FIGURE_BEARING_SHARED_DOCUMENT"`
    in this test's OWN evidence artifact, and PASS.
  - IF the script exits non-zero WITHOUT that exact string in stderr (a real `HTTP 401`, a disconnected
    tunnel, a missing key): FAIL the test, quoting the real stderr.
  - IF the script exits `0`: assert `circulatingTokens >= 1` and PASS normally.
- **GREEN prerequisites** (this task does NOT provide these; the operator does): `HOLO_KEY_MCP` set to
  the PRODUCTION mcp-scope key (the repo's `.env`, when present, does not define it — confirmed absent
  in a fresh worktree), `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` set, and Tailscale reachability
  to `ORIGIN_MCP_URL`'s default (`https://holocron.tail011a51.ts.net:44111` — verified reachable this
  cycle with a real read-only GET, which answered `404`, proving the tailnet path is live).
- **FLOW_REF:** `EDGE-PROD/production-corpus-baseline-is-recorded` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs`
- **VERIFICATION_SERVICE:** production tunnel origin at https://origin-docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"`
- **RED:** export `HOLO_KEY_MCP=deliberately-invalid-key`. The MCP call 401s (a real, NAMED HTTP failure,
  with no `NO_FIGURE_BEARING_SHARED_DOCUMENT` string anywhere in stderr) before any candidate is
  enumerated — the test's own classification logic above must route this to the FAIL branch, proving it
  actually discriminates a real auth failure from the accepted halt rather than treating any non-zero
  exit as acceptable.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern as AC-1, against this file and gate step 17.

### AC-3 — gate step 18

GIVEN the CF Access service-token pair (read from `process.env`, never printed) WHEN a credentialed and
an anonymous request are issued to `GATE06_ACCESS_PROBE_URL` (env, default
`https://origin-docs.holocrnlib.com/article/share-e2e-figures`) THEN the credentialed request returns
`404` and the anonymous control returns `403`.

- **FLOW_REF:** `EDGE-PROD/access-policy-accepts-the-service-token` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-access-policy.test.mjs`
- **VERIFICATION_SERVICE:** Access-protected production tunnel origin
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"`
- **ENV (production default):** `GATE06_ACCESS_PROBE_URL` default `https://origin-docs.holocrnlib.com/article/share-e2e-figures`.
- **RED:** export `CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty`. The credentialed request now
  also returns `403` (identical to the anonymous control), failing the 404-vs-403 split for a real
  policy rejection.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate step 18.

### AC-4 — gate step 19

GIVEN holocron-web's origin-access secrets were attached once (EDGE-006, historical) WHEN
`wrangler secret list --name GATE06_WORKER_NAME` (env, default `holocron-web`) is run THEN both
`CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` are still present.

- **FLOW_REF:** `EDGE-PROD/secrets-are-attached` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs`
- **VERIFICATION_SERVICE:** real Cloudflare Workers control plane, read-only `wrangler secret list`
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"`
- **ENV (production default):** `GATE06_WORKER_NAME` default `holocron-web`.
- **RED:** export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. `wrangler secret list` reports
  "Worker not found," failing the both-names-present assertion for a real absence.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate step 19.

### AC-5 — gate step 22 (THE SPRINT GATE)

GIVEN the cutover landed WHEN the pinned `identityToken`
(`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` — a real, currently-circulating production token) is
fetched at `GATE06_GATE_URL_BASE` (env, default `https://docs.holocrnlib.com`) THEN the response is
`200`, carries `x-holocron-cache`, the pinned title
("The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software
Factory"), AND contains the pinned prose-fingerprint excerpt (verified this cycle by one read-only GET
of the real production hostname):

```
Ship Commander is a software factory: a machine that turns intent into landed code
```

Assert ALL THREE identity facts together — title, fingerprint, `x-holocron-cache` — never title alone.
Figure-count identity is asserted ONLY when the pinned token's own recorded baseline (captured this
cycle: `0` figures) shows `figures >= 1`; today it does not, recorded honestly. **This pinned count is a
CONSTANT captured once, alongside the token and title — it does NOT automatically become a
figure-loaded proof if production later shares a figure-bearing document; re-capturing it (a new GET, a
new pinned excerpt) is itself a small, explicit code change, whenever the operator decides this
identity token should be refreshed.**

- **FLOW_REF:** `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` · **TEST_TIER:** `e2e`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs`
- **VERIFICATION_SERVICE:** the live production hostname docs.holocrnlib.com, served by holocron-web
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"`
- **ENV (production default):** `GATE06_GATE_URL_BASE` default `https://docs.holocrnlib.com`.
- **RED:** export `GATE06_GATE_URL_BASE=https://holocron-docs-reader.justin-d51.workers.dev` (the
  incumbent's OWN workers.dev address — VERIFIED live this cycle: `200`, the identical pinned title,
  ZERO `x-holocron-cache` header). This fails the ATTRIBUTION assertion specifically (content matches,
  header does not) — the real discriminator gate step 22 needs.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate step 22.

### AC-6 — gate steps 20, 23 (hostname half)

GIVEN `workers_dev:false` is permanent post-cutover WHEN `GATE06_PREVIEW_URL` (env, default
`https://holocron-web.justin-d51.workers.dev`) is fetched at `/d/<identityToken>` THEN the result is a
connection failure or `404` — NEVER `200`. **Second assertion, added this cycle (R4):** WHEN
`GATE06_INCUMBENT_PREVIEW_URL` (env, default `https://holocron-docs-reader.justin-d51.workers.dev`) is
fetched at the SAME path THEN the result is `200` with NO `x-holocron-cache` header (VERIFIED live this
cycle) — asserted and reported as an ACCEPTED, NAMED exception, never a failure: the incumbent's own
preview address is the rollback lever, deliberately left live.

- **FLOW_REF:** `EDGE-PROD/preview-address-answers-nothing-publicly` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs`
- **VERIFICATION_SERVICE:** the *.workers.dev preview addresses, real Cloudflare edge
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"`
- **ENV (production default):** `GATE06_PREVIEW_URL` default `https://holocron-web.justin-d51.workers.dev`; `GATE06_INCUMBENT_PREVIEW_URL` default `https://holocron-docs-reader.justin-d51.workers.dev`.
- **RED:** export `GATE06_PREVIEW_URL=https://docs.holocrnlib.com` — a real, currently-live host; the
  connection-failure-or-404 assertion fails on a real `200`.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate steps 20 and 23.

### AC-7 — gate steps 21, 27 (rollback config half)

GIVEN the incumbent config is never edited WHEN `GATE06_INCUMBENT_CONFIG_PATH` (env, default
`packages/docs-reader/wrangler.jsonc`) is grepped for the EXACT route pattern
`"pattern": "docs.holocrnlib.com"` THEN the count is exactly `1`.

- **FLOW_REF:** `EDGE-PROD/rollback-lever-is-armed` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs`
- **VERIFICATION_SERVICE:** the repository's own config file (read-only)
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"`
- **ENV (production default):** `GATE06_INCUMBENT_CONFIG_PATH` default `packages/docs-reader/wrangler.jsonc`.
- **RED (both committed wrangler configs now declare the same route, so comparing them no longer
  discriminates):** copy `packages/docs-reader/wrangler.jsonc` to a file OUTSIDE this git tree (e.g.
  `$TMPDIR/gate06-red-wrangler.jsonc`), delete its `routes` line in the COPY only, point
  `GATE06_INCUMBENT_CONFIG_PATH` at the copy (count `0`). Immediately after, run
  `git diff --exit-code packages/docs-reader/wrangler.jsonc` (exit 0 required) and record it in the RED
  evidence, proving the committed file was never touched. This is the ONE flow where "never a
  hand-edited copy" is relaxed, scoped explicitly to this flow alone.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate steps 21 and 27.

### AC-8 — gate steps 21, 27 (deployment-history half)

GIVEN both Workers' deployment histories WHEN `wrangler deployments list --name GATE06_WORKER_NAME`
(default `holocron-web`) and `--name GATE06_INCUMBENT_WORKER_NAME` (default `holocron-docs-reader`) are
run (read-only, standalone — NEVER reading a version id from another test's evidence file) THEN
`holocron-web` reports at least one version and `holocron-docs-reader` reports at least one version with
a `Created:` date predating this sprint (`2026-08-`).

- **FLOW_REF:** `EDGE-PROD/deployment-histories-are-intact` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs`
- **VERIFICATION_SERVICE:** real Cloudflare deployments-list API (read-only)
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"`
- **ENV (production default):** `GATE06_WORKER_NAME` default `holocron-web`; `GATE06_INCUMBENT_WORKER_NAME` default `holocron-docs-reader`.
- **RED:** export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. Deployments list reports empty/error, failing the "at least one version" assertion for a real absence.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate steps 21 and 27.

### AC-9 — gate step 25

**Restructures `mint-e2e-share-link.mjs` and `lib/platform-mcp-call.mjs` so `--fetch-live` reaches
GREEN at all, and so no exit path after the share leaves the throwaway public.**

1. **`platform-mcp-call.mjs` gets a throwing mode.** Add a `{ throwOnError = false }` option to
   `postJsonRpc`/`mcpCallTool`/`mcpToolsList`. When `true`, every internal failure path THROWS a real
   `Error(message)` instead of calling `die()` (`die()` is `process.exit(1)` — a process exit skips any
   enclosing `finally`, verified with a minimal `node` reproduction this cycle: the `finally` never ran,
   process exited `1`). Section 0-2 of `mint-e2e-share-link.mjs` (key resolution, origin resolution) and
   every LOCAL (non-`--fetch-live`) call keep `throwOnError: false` (byte-identical `die()` behavior).
2. **MCP calls in `--fetch-live` mode go over the tailnet, throwing on error.** Add
   `MCP_ORIGIN_URL = (process.env.ORIGIN_MCP_URL ?? "https://holocron.tail011a51.ts.net:44111")`
   (identical default to `capture-circulating-baseline.sh:31,69`) and pass it as `originUrl`, with
   `throwOnError: true`, to every `mcpToolsList`/`mcpCallTool` call inside the `--fetch-live` branch.
   `VERIFY_ORIGIN_URL` (`https://origin-docs.holocrnlib.com`) remains the target of ONLY the read-only
   Access-probe in section 2 (unchanged) — it is NEVER used for an `/mcp` POST, and it is NEVER a
   fallback default for anything introduced by this task (see point 3).
3. **The `try`/`finally` boundary moves earlier.** It starts the moment `store_document` returns a valid
   `documentId` and wraps EVERY subsequent step through the live fetch — `share_document`, the
   JSON-parse of its result, the shape/grammar checks, the description-origin-drift check, the
   `shareUrlOrigin` check, and the live-fetch block. Every one of those now THROWS (via point 1) instead
   of calling `die()`, so the SAME `catch`/`finally` the live-fetch already uses catches all of them and
   `unshare_document` (also `throwOnError: true`) always runs once a document is public.
   **The `finally` itself must never let a cleanup failure become a silent success (fixed cycle 6,
   R2).** Wrap the `finally`'s own `mcpCallTool` call AND its confirmation-shape check
   (`unshared.documentId === throwawayId && unshared.isPublic === false`) in their own `try`/`catch`
   local to the `finally` block, setting a `cleanupFailed` boolean — NEVER calling `die()` directly
   inside the `finally` (a `die()` there would `process.exit(1)` mid-`finally`, which can itself
   suppress whatever the `finally` still needs to run, and would make the ALREADY-shipped hard-exit
   behavior indistinguishable from an ordinary print). AFTER the `try`/`finally` completes: `if
   (liveError) die(liveError)` (unchanged — the pre-existing failure still wins and still exits
   non-zero); THEN, regardless of `liveError`, `if (cleanupFailed) { process.exitCode = 1; console.error(...); }`
   and the driver does NOT print `mint-e2e-share-link --fetch-live: PASS` in that branch. This is the
   fix for the real production-safety hole the cycle-5 review found: previously, a run where the live
   fetch succeeded but the unshare failed had no `liveError`, nothing else set a non-zero exit, and the
   driver printed `PASS` and exited `0` while a throwaway document stayed PUBLIC.
4. **`GATE06_LIVE_FETCH_BASE`** — env override, and its ONLY default is `shareUrl`'s own origin
   (`https://docs.holocrnlib.com`, derived from the real `shareUrl` the mint returned — NEVER
   `VERIFY_ORIGIN_URL`, NEVER any other fallback). It replaces the hardcoded `shareUrl` ORIGIN ONLY for
   the live-fetch step; the path (`/d/<throwaway-token>`) always comes from the real `shareUrl`. The
   driver prints the ACTUAL fetched URL (`${GATE06_LIVE_FETCH_BASE default}${new
   URL(shareUrl).pathname}`), not the original `shareUrl`, as `live GET <actual-url> -> <status>`.
5. **The attribution print and its test assertion both change, the assertion order is pinned exactly,
   and the test parses its expected values from the driver's OWN stdout rather than asserting on
   literal placeholder text (fixed cycle 5 R2; assertion 4 and the parsing contract corrected cycle 6,
   R2 — cycle 5's version of assertion 4 was invertible: it matched the literal word `throwawayId`,
   which the driver's real success line never contains, so it PASSED on a cleanup failure and FAILED
   on a real success).** The test parses two values from the child process's stdout BEFORE asserting
   anything else — never from literal placeholder text:
   - `shareUrl`, from the driver's own `shareUrl: <url>` line (`mint-e2e-share-link.mjs:342`), via
     e.g. `/^shareUrl: (\S+)$/m`.
   - `throwawayId`, from the driver's `store_document` confirmation line
     (`mint-e2e-share-link.mjs:278-280`, format `tools/call store_document via POST /mcp ->
     {"documentId":"<id>","title":"<title>"}`), via e.g.
     `/tools\/call store_document via POST \/mcp -> \{"documentId":"([0-9a-f-]{36})"/i`.

   Let `expectedBase = process.env.GATE06_LIVE_FETCH_BASE ?? "https://docs.holocrnlib.com"` (the SAME
   default point 4 gives the driver — the test computes it independently rather than trusting the
   driver's own printed value, so a driver regression that silently reverted to the wrong origin would
   still be caught). Assert, in this EXACT order, with `expect(run.status).toBe(0)` LAST (Bun stops at
   the first failed `expect`; asserting status first hid every one of these checks in cycle 3):
   1. `expect(out).toContain(\`live GET ${expectedBase}${new URL(shareUrl).pathname} -> 200\`)` — pinned
      to `expectedBase` and the PARSED `shareUrl`'s pathname, never to a hardcoded
      `docs.holocrnlib.com` literal, so a `GATE06_LIVE_FETCH_BASE` override changes what this line must
      say, not just what the driver happens to print.
   2. `expect(out).toContain('live body carries the throwaway title -> yes')` — the driver's own literal
      print (`mint-e2e-share-link.mjs:441`), emitted ONLY after the live GET's body is confirmed to
      carry the throwaway's own title. Cycle 5's `toContain(throwawayTitle)` is REJECTED: the driver
      ALSO prints `throwawayTitle` in the earlier `store_document` confirmation line regardless of
      whether the live fetch ever ran, so it never actually proved the live GET resolved the throwaway.
   3. `expect(out).toMatch(/x-holocron-cache: (HIT|MISS)/)`.
   4. TWO checks, replacing cycle 5's single invertible regex:
      - `expect(out).toMatch(new RegExp(\`tools/call unshare_document via POST /mcp -> \\{.*"documentId":"${throwawayId}".*"isPublic":false\`))`
        — built from the PARSED `throwawayId`, never from literal text, and requires the driver's REAL
        confirmation line (`mint-e2e-share-link.mjs:471-473`).
      - `expect(out).not.toContain('CLEANUP FAILED')`.
      This either/or-free pair is the GREEN-only contract: a successful run must show the real unshare
      confirmation and must NOT show `CLEANUP FAILED`. The either/or form (unshare-confirmation OR
      `CLEANUP FAILED`) survives ONLY in TC-9c's forced-share-failure run (point 7), where either outcome is genuinely
      possible; TC-9d (point 8) corrupts the unshare itself and asserts the plain `CLEANUP FAILED` line
      — never here in the GREEN path.
   5. `expect(run.status).toBe(0)`.
6. **Rename** the test title to `"MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"`.
   Add ONE evidence write (`.tmp/MCP-005/mcp-005-fetch-live.json`) after the `finally` block completes
   (success or failure), recording `{status, cacheHeader, throwawayId, unshareConfirmed, cleanupFailed}`.
7. **TC-9c (forces a failure AFTER the share, proving the `finally` is truly unconditional):** add a
   debug-only override `GATE06_FORCE_SHARE_FAILURE=1` that, when set, corrupts the `documentId` argument
   passed to `share_document` (e.g. appends `"-forced-failure"` to the REAL `throwawayId` returned by
   `store_document`, so the real id is still known for cleanup but the share call itself fails against
   the tailnet origin). With this set, confirm the run's stdout/stderr contains EITHER the unshare
   confirmation line for the REAL `throwawayId` OR the `CLEANUP FAILED` remedy naming it — never
   silence — and confirm `run.status` is non-zero (this run has a real `liveError`; `die(liveError)`
   already exits non-zero, independent of the cleanup outcome). This is the TC that proves the
   `finally` boundary genuinely covers a post-share failure, not just the already-covered live-fetch
   failures.
8. **New TC-9d (added cycle 6, R2 — closes the production-safety hole): forces the CLEANUP itself to
   fail AFTER a fully successful live fetch, proving a leaked-public throwaway can never grade GREEN.**
   Add a second debug-only override, `GATE06_FORCE_UNSHARE_FAILURE=1`, that, when set, corrupts ONLY
   the `documentId` argument passed to the `finally` block's `unshare_document` call (e.g. appends
   `"-forced-unshare-failure"` to the real `throwawayId`, mirroring point 7's technique but applied to
   the LAST call instead of an earlier one) — the live fetch and every assertion up through
   `x-holocron-cache: (HIT|MISS)` succeed normally on the REAL throwaway; only the cleanup call itself
   is corrupted. With this set, confirm: (a) stdout contains `CLEANUP FAILED` naming the REAL
   `throwawayId` (parsed the same way as GREEN); (b) `run.status` is NON-ZERO (the point-3 fix:
   `cleanupFailed` sets `process.exitCode = 1` even though `liveError` is null); (c) stdout does NOT
   contain `mint-e2e-share-link --fetch-live: PASS`. This is the TC that makes the exact regression the
   cycle-5 review found — live fetch succeeds, unshare fails, driver exits 0 — impossible to reintroduce
   silently: any future change that drops the point-3 exit-code fix fails this TC, not just a manual
   read of the evidence file.

- **FLOW_REF:** `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` · **TEST_TIER:** `e2e`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **VERIFICATION_SERVICE:** the real production platform over the real MCP wire (tailnet), the real hostname docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"`
- **ENV/GREEN prerequisites (same class as AC-2, stated explicitly here too):** production-scope
  `HOLO_KEY_MCP`, `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` (for the section-2 Access probe only),
  and Tailscale reachability to `ORIGIN_MCP_URL`'s default. NOTE: `VERIFY_ORIGIN_URL` is REQUIRED for
  this AC (it gates the `--fetch-live` production lock in section 2, unchanged from MCP-005's own
  shipped preflight) — set it to `https://origin-docs.holocrnlib.com`. It has NO default and NO role in
  the `/mcp` wire calls after this task's restructuring (point 2 above).
- **RED:** export `GATE06_LIVE_FETCH_BASE=https://holocron-docs-reader.justin-d51.workers.dev` WITH
  VALID CF Access credentials still set. A real mint and share succeed over the tailnet; the live fetch
  against the incumbent's own address returns `200` with the real throwaway title (proving the mint
  pipeline genuinely worked — the `live GET <url> -> 200` assertion PASSES) but the cache-status regex
  fails (`x-holocron-cache: ABSENT`, matching neither `HIT` nor `MISS`) — the real, discriminating
  reason this flow exists to prove. The `finally` block still runs and unshares the throwaway exactly as
  on GREEN.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate step 25.

### AC-10 — read-only audit (no numbered gate step of its own; shares gate step 25's evidence lineage)

GIVEN earlier `--fetch-live` runs, under the pre-restructure script, may have left a throwaway PUBLIC
WHEN production is enumerated for documents whose title matches `THROWAWAY_TITLE_PREFIX`
(`sprint-06-cutover-verification-`) THEN every match still `isPublic: true` is REPORTED in evidence — id,
title, `createdAt` if available — and NEVER revoked by this AC. The operator decides what to do with any
hit.

- **FLOW_REF:** `EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs` (NEW)
- **VERIFICATION_SERVICE:** production tailnet MCP origin, read-only enumeration
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"`
- **ENV/GREEN prerequisites (same as AC-2):** production-scope `HOLO_KEY_MCP` and Tailscale reachability
  to `ORIGIN_MCP_URL`'s default.
- Uses `list_documents`/`search_fts` over the tailnet `ORIGIN_MCP_URL`, exactly like
  `capture-circulating-baseline.sh`'s own enumerator — read-only, no `share_document`/`unshare_document`
  call anywhere in this file (confirmed by TC-ZERO).
- **RED:** export `HOLO_KEY_MCP=deliberately-invalid-key` — the enumeration 401s, a real auth failure.
- **GOVERNED CHECK / RUN_FLOW GATE:** same pattern, gate step 25 (shared with AC-9).

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-ZERO | AC-1..AC-8, AC-10 | `grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere <file>` returns `0` on all 8 new files, `platform-mcp-call.mjs`, and `capture-circulating-baseline.sh`; positive controls (`edge-006-provisioning.test.mjs` >= 6; `edge-007-cutover.test.mjs` line 89 by `grep -n`) checked FIRST every time. | (see CRITICAL CONSTRAINTS) |
| TC-1..TC-8, TC-10 | AC-1..AC-8, AC-10 | Each AC's own VERIFY exits 0. | (per AC) |
| TC-Gov | AC-1..AC-8, AC-10 | Governed surface + coldboot checks pass on every file (`.spec/e2e-policy/production-infra-surface.json` / `production-infra-coldboot.json`). | `e2e_surface_check.py` / `coldboot_check.py --governed` |
| TC-9a | AC-9 | The RED/GREEN evidence contains the unshare confirmation line and zero `CLEANUP FAILED`. | manual read of `.tmp/MCP-005/mcp-005-fetch-live.json` or the RED log |
| TC-9b | AC-9 | `git diff --stat` on the two restructured scripts shows only the changes named in AC-9's eight points — no unrelated refactor. | `git diff --stat packages/web/scripts/mint-e2e-share-link.mjs packages/web/scripts/lib/platform-mcp-call.mjs` |
| TC-9c | AC-9 point 7 | With `GATE06_FORCE_SHARE_FAILURE=1`, the run's output contains the unshare confirmation OR `CLEANUP FAILED`, naming the real throwawayId either way. | manual read of the forced-failure run's stdout/stderr |
| TC-9d | AC-9 point 8 | With `GATE06_FORCE_UNSHARE_FAILURE=1`, after a fully successful live fetch the run prints `CLEANUP FAILED` naming the real throwawayId, exits NON-zero, and never prints `mint-e2e-share-link --fetch-live: PASS`. | manual read of the forced-unshare-failure run's stdout/stderr and exit code |
| TC-7 | AC-7 | `git diff --exit-code packages/docs-reader/wrangler.jsonc` exits 0 after the RED capture. | `git diff --exit-code packages/docs-reader/wrangler.jsonc` |

## READING LIST

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — D1, D2, D5, and the full R1-R6 rationale (cycles 2-4).
- `cycle-3.verdict.json` (sprint dir) — the independent review this task exists to satisfy.
- `packages/web/scripts/mint-e2e-share-link.mjs` — read fully before editing; the restructuring touches sections 3-4 (roughly lines 249-474) and leaves sections 0-2 untouched.
- `packages/web/scripts/lib/platform-mcp-call.mjs` — read fully; `die()` at lines 22-25 is the process-exit defect AC-9 point 1 fixes.
- `packages/web/scripts/capture-circulating-baseline.sh` — the tailnet-MCP pattern AC-9 point 2 copies.

## DEPENDENCIES

- **Depends on:** EDGE-006, EDGE-007, MCP-005 (all landed; this task supersedes MCP-005's two script files and its own test file)
- **Blocks:** the sprint's human testing gate reporting an honest, mutation-safe, GREEN-reachable pass for steps 16-23, 25, 27

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FIX-GATE06-3",
  "tdd_mode": "red_first",
  "supersedes": [
    "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
    "packages/web/scripts/mint-e2e-share-link.mjs",
    "packages/web/scripts/lib/platform-mcp-call.mjs"
  ],
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the live wrangler session WHEN wrangler whoami is run (read-only) THEN the account id matches the pinned default and the scope list shows write on workers/workers_scripts/workers_routes.",
      "flow_ref": "EDGE-PROD/cloudflare-account-is-pinned",
      "test_file": "packages/web/e2e/sprint-06/gate06-account-scope.test.mjs",
      "test_function": "EDGE-PROD/cloudflare-account-is-pinned",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t \"EDGE-PROD/cloudflare-account-is-pinned\"",
      "test_tier": "integration", "verification_service": "live wrangler session against the real Cloudflare account",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/cloudflare-account-is-pinned", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-2", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the production corpus WHEN capture-circulating-baseline.sh is spawned fresh THEN the test always exits 0, classifying the script's own NO_FIGURE_BEARING_SHARED_DOCUMENT halt as accepted and any other non-zero exit as a real failure.",
      "flow_ref": "EDGE-PROD/production-corpus-baseline-is-recorded",
      "test_file": "packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs",
      "test_function": "EDGE-PROD/production-corpus-baseline-is-recorded",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t \"EDGE-PROD/production-corpus-baseline-is-recorded\"",
      "test_tier": "integration", "verification_service": "production tunnel origin at https://origin-docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/production-corpus-baseline-is-recorded", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-3", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the CF Access pair WHEN a credentialed and anonymous request hit the access probe URL THEN 404 vs 403.",
      "flow_ref": "EDGE-PROD/access-policy-accepts-the-service-token",
      "test_file": "packages/web/e2e/sprint-06/gate06-access-policy.test.mjs",
      "test_function": "EDGE-PROD/access-policy-accepts-the-service-token",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t \"EDGE-PROD/access-policy-accepts-the-service-token\"",
      "test_tier": "integration", "verification_service": "Access-protected production tunnel origin",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/access-policy-accepts-the-service-token", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-4", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN holocron-web's secrets were attached once WHEN wrangler secret list is run THEN both names are still present.",
      "flow_ref": "EDGE-PROD/secrets-are-attached",
      "test_file": "packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs",
      "test_function": "EDGE-PROD/secrets-are-attached",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t \"EDGE-PROD/secrets-are-attached\"",
      "test_tier": "integration", "verification_service": "real Cloudflare Workers control plane, read-only wrangler secret list",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/secrets-are-attached", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-5", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the cutover landed WHEN the pinned identity token is fetched at the gate URL base THEN 200, x-holocron-cache, pinned title, and the pinned prose fingerprint, with figure-count identity asserted only when the pinned baseline record shows figures>=1.",
      "flow_ref": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname",
      "test_file": "packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs",
      "test_function": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t \"EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname\"",
      "test_tier": "e2e", "verification_service": "the live production hostname docs.holocrnlib.com, served by holocron-web",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname", "primary": true, "test_tier": "e2e"}, "maps_to_ac": null
    },
    {
      "id": "AC-6", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN workers_dev:false is permanent WHEN the preview URL is fetched THEN connection failure or 404, never 200; WHEN the incumbent's preview URL is fetched at the same path THEN 200 with no x-holocron-cache, asserted as a named accepted exception.",
      "flow_ref": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "test_file": "packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs",
      "test_function": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t \"EDGE-PROD/preview-address-answers-nothing-publicly\"",
      "test_tier": "integration", "verification_service": "the *.workers.dev preview addresses, real Cloudflare edge",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/preview-address-answers-nothing-publicly", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-7", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the incumbent config is never edited WHEN grepped for the exact routes pattern THEN count is exactly 1; RED uses a temp copy outside the tree, verified against the committed file via git diff --exit-code.",
      "flow_ref": "EDGE-PROD/rollback-lever-is-armed",
      "test_file": "packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs",
      "test_function": "EDGE-PROD/rollback-lever-is-armed",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t \"EDGE-PROD/rollback-lever-is-armed\"",
      "test_tier": "integration", "verification_service": "the repository's own config file (read-only)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/rollback-lever-is-armed", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-8", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN both Workers' histories WHEN wrangler deployments list is run for both, standalone THEN each reports at least one version.",
      "flow_ref": "EDGE-PROD/deployment-histories-are-intact",
      "test_file": "packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs",
      "test_function": "EDGE-PROD/deployment-histories-are-intact",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t \"EDGE-PROD/deployment-histories-are-intact\"",
      "test_tier": "integration", "verification_service": "real Cloudflare deployments-list API (read-only)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/deployment-histories-are-intact", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-9", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN MCP-005's --fetch-live driver cannot reach the Access-gated /mcp origin and a process.exit in the shared helper skips the finally that revokes the throwaway WHEN the helper gets a throwing mode, /mcp calls move to the tailnet, and the try/finally spans store-through-live-fetch THEN it reaches GREEN and always revokes, even on a forced post-share failure.",
      "flow_ref": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked",
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked\"",
      "test_tier": "e2e", "verification_service": "the real production platform over the real MCP wire (tailnet), the real hostname docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked", "primary": true, "test_tier": "e2e"}, "maps_to_ac": null
    },
    {
      "id": "AC-10", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN earlier --fetch-live runs may have left a throwaway public WHEN production is enumerated for matching titles THEN every still-public match is reported, never revoked.",
      "flow_ref": "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs",
      "test_file": "packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs",
      "test_function": "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t \"EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs\"",
      "test_tier": "integration", "verification_service": "production tailnet MCP origin, read-only enumeration",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    }
  ]
}
-->

## Handoff

```json
{
  "task": "FIX-GATE06-3",
  "commit_sha": "842dd64c7da44bdd16983a66e3ca9cc3e19ea43d",
  "done": "Landed on the task branch at 842dd64c7 and merged to main as da65b8b67: eight new dedicated read-only gate06-*.test.mjs files binding gate steps 16-23/25/27 to real production state, the AC-9 restructure of mint-e2e-share-link.mjs and scripts/lib/platform-mcp-call.mjs (throwing mode at platform-mcp-call.mjs:45, tailnet MCP_ORIGIN_URL at mint-e2e-share-link.mjs:243, cleanup-failure exit at :491-493), the renamed locked MCP-005 test with stdout-parsed assertions and the .tmp/MCP-005/mcp-005-fetch-live.json evidence write, TC-9c/TC-9d forced-failure cases, and 10 committed run_flow RED stores plus GREEN evidence — all ten flows PASS, TC-ZERO clean on all ten required files with both positive controls, governed surface+coldboot lints exit 0, pnpm typecheck clean, pre-commit hooks ran.",
  "deviations": [
    "The task's AC-9 point 3 text says the post-boundary cleanup-failure branch prints with console.error; it prints with console.log (mint-e2e-share-link.mjs:493 area) because TC-9d's contract '(a) stdout contains CLEANUP FAILED' reads run.stdout, and stderr would make that assertion unreadable.",
    "GREEN gates were captured with run_flow.py --flow <id> --expect green per owned flow instead of --step N, because steps 21/23/25/27 select flows owned by other tasks (e.g. READ06-CANON on step 23); every owned flow still reports PASS.",
    "TC-9d's leak cleanup calls mcpCallTool directly from the test instead of spawning revoke-e2e-shared-document.mjs, which cannot run against production (its health probe requires the loopback share-e2e fixture and its /mcp POST would hit the Access-gated tunnel); the cleanup is a real tailnet unshare and the standalone audit re-verified 0 still-public throwaways."
  ],
  "concerns": [
    "The LOCAL mcp-005 lane (AC-4/TC-5/AC-5/AC-6, which run pnpm seed:e2e --reset on the SHARED holocron_nonprod database) was not re-run — that reset wipes other PRDs' data on the shared cluster; the local driver branch moved verbatim, its no-seed preflight test passed (11 expects) and the local die-path was smoked, but the full local lane should be exercised only against a private cluster.",
    "Seven of the ten GREEN evidence artifacts were written just before the commit, so gate_evidence_check's freshness rule (artifact mtime vs HEAD commit time) will call them STALE until the orchestrator's gate re-run refreshes them; three representative flows (account-scope, deployment-histories, MCP-005 live) were re-run post-commit and PASS at HEAD.",
    "gate06-account-scope parses wrangler whoami's human-readable table (`- workers (write)` lines), so a future wrangler output-format change breaks it — fail-closed, which is the correct direction for a gate.",
    "gate06-preview accepts only literal 404 (or connection refusal); Cloudflare answers 404 on the disabled workers.dev address today, but any other non-200 edge status (e.g. 530) will fail the test — spec-conformant, just noting the observed live behavior it is pinned to."
  ],
  "findings": [
    "During the local die-path smoke, 127.0.0.1:4111 was LISTENING but answered 500 on GET /article/share-e2e-figures — something (a stale dev origin) is bound to the loopback origin port on this device, so local-lane failures naming 'origin: unhealthy' may be environmental, not code.",
    "bun:test has no fail() function (Playwright-only API) — a bun test that must fail with a message must throw new Error; gate06-corpus-baseline.test.mjs originally used fail() and crashed with ReferenceError instead of failing on the real HTTP 401.",
    "path.join does not reset on an absolute second segment, so gate06-rollback-and-deployments.test.mjs:66 resolves GATE06_INCUMBENT_CONFIG_PATH with an explicit path.isAbsolute branch — the AC-7 RED technique (a temp copy OUTSIDE the git tree) requires absolute-path acceptance.",
    "biome's config ignores packages/web/scripts and packages/web/e2e entirely and the lefthook web-lint glob does not include .mjs, so NO linter covers any of the eleven files this task touched; syntax (node --check), tsgo, and the governed lints are the only static gates on them.",
    "Production facts re-verified live this cycle: holocron-docs-reader.justin-d51.workers.dev serves 200 with the identical pinned title and ZERO x-holocron-cache, holocron-web.justin-d51.workers.dev answers 404, docs.holocrnlib.com serves x-holocron-cache (MISS on first fetch), and the throwaway audit enumerated 892 corpus candidates with 0 still-public sprint-06-cutover-verification-* documents.",
    "The tc-zero.ere grep exits 1 (not 0) when the count is the required 0, so `grep -icEf tc-zero.ere <file> && next-command` chains silently abort after the first clean file — count into a variable or tolerate the exit code when scripting the gate."
  ],
  "scope_impact": [
    {"target": "GATE:MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked", "found": "The flow is now GREEN-reachable for real: RED at cmd_sha b3d51b4f… (cache-regex failure on the workers.dev override) and GREEN PASS are committed, and .tmp/MCP-005/mcp-005-fetch-live.json is written fresh on every playback before assertions", "change": "No plan change — the orchestrator's gate re-run should replay it to refresh artifact freshness at verdict time"},
    {"target": "GATE:EDGE-PROD/cloudflare-account-is-pinned and the seven other EDGE-PROD flows (steps 16-21, 23, 27)", "found": "Each now has a committed run_flow RED store (.tmp/sprint-06-every-share-link-…/e2e-evidence/<flow>.red, cmd_sha-bound) and a GREEN PASS from the dedicated read-only files", "change": "No plan change — future edits to these test files must re-capture the matching RED store or the cmd_sha binding fails closed"},
    {"target": "ROADMAP", "found": "Gate steps 16-23, 25 and 27 are now bound to mutation-free, green-reachable proofs, closing the GATE06-AMEND blocker 1 for FIX-GATE06-3 (FIX-GATE06-4/FIX-GATE06-5 remain)", "change": "The orchestrator can schedule the gate verdict re-run (run_flow --all / gate_evidence_check) once FIX-GATE06-4 lands; no re-plan needed"}
  ],
  "feedback": [
    "The cycle-6 reviewer's probe-the-spec-against-real-output guidance paid off again: parsing the driver's actual stdout during the RED run exposed both the bun fail() ReferenceError and the path.join absolute-path trap before they could grade a wrong-reason RED as proof.",
    "pnpm install is required in each fresh kb-run-sprint worktree before committing — the shared hooks dir runs lefthook for worktree commits and the always-on repo-typecheck job needs tsgo from local node_modules; budget a few minutes of setup per worktree."
  ]
}
```
