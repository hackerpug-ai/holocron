# TASK: FIX-GATE06-3 — Dedicated read-only production-state proofs for the pre-cutover and cutover-state gate steps

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 8 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **Supersedes:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`, `packages/web/scripts/mint-e2e-share-link.mjs`, `packages/web/scripts/lib/platform-mcp-call.mjs`

## What this does (cycle 3 — fixes the independent reviewer's NEEDS_FIXES on ed7ed8aa)

The reviewer (cloudflare-workers-reviewer) verdict on cycle 2 is `cycle-2.verdict.json` in the sprint
dir. R1-R6 were all unsatisfied. This cycle fixes every one, with the operator's rulings applied
exactly. Read `GATE06-AMENDMENT.md`'s "Cycle 2 → Cycle 3" section for the full rationale; this file
only restates what changed in its own scope.

**The single biggest finding: MCP-005's `--fetch-live` cannot go GREEN today at all.**
`packages/web/scripts/lib/platform-mcp-call.mjs:46-56`'s `postJsonRpc` sends no `CF-Access-Client-Id`/
`CF-Access-Client-Secret` headers, and `mint-e2e-share-link.mjs`'s `--fetch-live` mode POSTs every
`/mcp` call (via `mcpToolsList`/`mcpCallTool`) to `ORIGIN_URL = VERIFY_ORIGIN_URL`
(`https://origin-docs.holocrnlib.com`), which is Access-gated (verified live: an anonymous `POST /mcp`
there returns `403` with `cf-access-domain`). `tools/list` — the FIRST MCP call the script makes —
therefore dies with `HTTP 403` before anything is created. This is a real, pre-existing functional gap
in already-shipped code, not a RED-method design problem, and this task now owns fixing it (per the
operator's ruling, R2 fix 1).

**The second: six of the script's own `die()` exits leave a shared throwaway document PUBLIC.**
After `share_document` succeeds (~line 284), section 3 runs several more validation steps — JSON-parse,
shape/grammar checks, description-origin drift, wrong-origin check — each with its own `die()`. The
existing `try { … } catch { … } finally { … unshare … }` block only wraps the LIVE-FETCH portion
(~405-474); none of the validation `die()`s between the share and that block are inside it. Any of them
firing leaves a real, publicly-shared throwaway document with no revoke ever attempted.

## How to verify

- **AC-1:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"` — exit 0
- **AC-2:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"` — exit 0 OR exit 1 with stdout/stderr containing exactly `NO_FIGURE_BEARING_SHARED_DOCUMENT` (the one accepted non-zero exit; see AC-2 below)
- **AC-3:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"` — exit 0
- **AC-4:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"` — exit 0
- **AC-5:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"` — exit 0
- **AC-6:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"` — exit 0
- **AC-7:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"` — exit 0
- **AC-8:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"` — exit 0
- **AC-9:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"` — exit 0, `.tmp/MCP-005/mcp-005-fetch-live.json` exists and is fresh, and stdout contains `tools/call unshare_document via POST /mcp -> {"documentId"` and contains no `CLEANUP FAILED`
- **AC-10:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"` — exit 0 (the AC never fails on finding an orphan; it only fails if the audit call itself cannot run)
- **TC-ZERO (every AC above except AC-9, plus every script AC-9's file spawns other than `mint-e2e-share-link.mjs` itself, which is exempt for the reason below):** see the exact grep in CRITICAL CONSTRAINTS.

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
- `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs (MODIFY — supersedes; see AC-9)`
- `packages/web/scripts/mint-e2e-share-link.mjs (MODIFY — supersedes; see AC-9's script-restructuring spec)`
- `packages/web/scripts/lib/platform-mcp-call.mjs (MODIFY — supersedes; see AC-9)`

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`, `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` — untouched. Nothing in this task reuses, imports, or invokes these files.
- `packages/docs-reader/wrangler.jsonc`, `packages/web/wrangler.jsonc` — read-only reference only; the rollback-lever RED (AC-7) uses a TEMP copy OUTSIDE this tree, never a committed file edit.
- Any file not explicitly listed in WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- **TC-ZERO, the one grep, everywhere it is quoted (this file's bullet above, its table below, and GATE06-AMENDMENT.md) — byte-identical, single-quoted, shell-valid:**

  ```
  grep -icE 'wrangler\s+(deploy|rollback|delete|versions\s+deploy|versions\s+upload|secret\s+(put|delete|bulk)|login|logout|triggers\s+deploy)|deployPreview\(|["`]deploy(:preview)?["`]|["`](rollback|login|logout)["`]|["`](secret|versions|triggers)["`]\s*,\s*["`](put|delete|bulk|deploy|upload)["`]|store_document|share_document|unshare_document|update_document' <file>
  ```

  MUST print `0` on every file this task writes EXCEPT `mcp-005-share-link-drivers.test.mjs` and
  `mint-e2e-share-link.mjs`, which are the ONE sanctioned exception (step 25's designed, self-cleaning
  MCP mutation of a purpose-made throwaway — never a Cloudflare-infrastructure mutation, and never
  reachable by any OTHER flow's `-t`/`--grep` selector). Run it on the seven `gate06-*.test.mjs` files,
  `gate06-throwaway-audit.test.mjs`, and `lib/platform-mcp-call.mjs` (the last must ALSO print `0` —
  it is a shared library, never itself a mutation site; only the two named exception files call the
  mutating tool names).

  **Positive controls, required BEFORE trusting a `0`:** the identical grep MUST print `>= 5` on
  `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs` and `>= 1` on
  `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` (both untouched, both known to contain real
  mutating calls). If either control fails, the grep itself is broken — fix the grep, not the files.
  Verified during this cycle's own design: `7` and `3` respectively (a `git stash`-free direct run
  against the committed files, pasted in GATE06-AMENDMENT.md).

  This pattern replaces cycle 2's broken TC-ZERO (a bash syntax error in one copy; the other missed
  `wrangler rollback`, `wrangler versions deploy/upload`, `wrangler secret delete/bulk`, and every
  tokenized-array form of a subcommand, e.g. `spawn("npx", ["wrangler", "rollback"])`, plus all four
  MCP mutation tool names).

- **No test in this task may read a pre-existing `.tmp` file written by a DIFFERENT test's prior run.**
  `gate06-worker-attribution.test.mjs` and `packages/web/e2e/sprint-06/canonical-origin-live.spec.ts`
  (FIX-GATE06-4) each PIN a real, currently-circulating production token and its known title as literal
  constants in their own source — the same pattern `token-matrix-live.spec.ts:51-58` already uses
  (`LIVE_TOKEN = "mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328"`, `BASELINE_TITLE = "The Factory as One
  Harness Runtime — …"`) — rather than reading `zone-baseline.json` from `gate06-corpus-baseline.test.mjs`'s
  own prior run. `gate06-corpus-baseline.test.mjs` still WRITES that file fresh every run (gate step 17's
  own literal instruction), but nothing else in this task or FIX-GATE06-4 depends on reading it.
  **This removes FIX-GATE06-4's dependency on FIX-GATE06-3 entirely** — both tasks now run in the
  parallel wave G SPRINT.md already declares.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — gate step 16

Unchanged from cycle 2: `wrangler whoami` (read-only), `GATE06_EXPECTED_ACCOUNT_ID` env override
(default `d5110b1895ee190e145c0c8756f49879`).

- **FLOW_REF:** `EDGE-PROD/cloudflare-account-is-pinned` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-account-scope.test.mjs`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"`
- **RED:** export `CLOUDFLARE_API_TOKEN=deliberately-invalid-token`. Since this is a process-scoped
  credential override with no independent oracle, the RED's discriminator is the principal's own
  validity claim: `wrangler whoami` cannot authenticate and prints no account id at all, which the
  test's own `expect(accountId).toBeTruthy()` (before the equality check) catches.

### AC-2 — gate step 17

GIVEN the production corpus WHEN `capture-circulating-baseline.sh` is spawned FRESH THEN it writes
`zone-baseline.json` reporting the real corpus. **Amended (R2 fix 6, R5(c)/(d)):**

- **GREEN prerequisites, now stated explicitly** (this task does NOT provide these; the operator does):
  `HOLO_KEY_MCP` set to the PRODUCTION mcp-scope key (the repo's `.env`, when present, does not define
  it — confirmed: `.env` does not exist in a fresh worktree at all), `CF_ACCESS_CLIENT_ID`/
  `CF_ACCESS_CLIENT_SECRET` set, and Tailscale reachability to `ORIGIN_MCP_URL`'s default
  (`https://holocron.tail011a51.ts.net:44111`).
- **The ONLY accepted non-zero exit** is the script's own `NO_FIGURE_BEARING_SHARED_DOCUMENT` line
  (`capture-circulating-baseline.sh:216-219`, exit 1) — the test MUST distinguish this from every OTHER
  non-zero exit (a real `HTTP 401`, a disconnected tunnel, a missing key) by checking stderr for that
  EXACT string, never by exit code alone. Assert `circulatingTokens >= 1` in the written artifact
  regardless of which branch is taken (a corpus reporting `0` circulating tokens at all is a REAL
  failure, distinct from `0` figure-bearing ones).
- **FLOW_REF:** `EDGE-PROD/production-corpus-baseline-is-recorded` · **TEST_TIER:** `integration`
- **RED:** export `HOLO_KEY_MCP=deliberately-invalid-key`. The MCP call 401s (a real, named HTTP
  failure) BEFORE any candidate is enumerated — the test's own "distinguish 401 from
  NO_FIGURE_BEARING_SHARED_DOCUMENT" logic must classify this as a genuine RED, not the accepted halt.

### AC-3, AC-4, AC-6 — gate steps 18, 19, 20/23 (hostname half)

Unchanged from cycle 2 — the reviewer classified all three as safe, runnable and discriminating as
written. Retain byte-identical to the cycle-2 versions of `gate06-access-policy.test.mjs`,
`gate06-secrets-state.test.mjs`, `gate06-preview-and-hostname-state.test.mjs` and their D5 RED methods
(`CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty`; `GATE06_WORKER_NAME=holocron-web-does-not-exist`;
`GATE06_PREVIEW_URL=https://docs.holocrnlib.com`).

### AC-5 — gate step 22 (THE SPRINT GATE)

GIVEN the cutover landed WHEN the pinned identity token (`LIVE_TOKEN`, the same real, currently-shared
production token `token-matrix-live.spec.ts` already pins:
`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`) is fetched at `GATE06_GATE_URL_BASE`
(default `https://docs.holocrnlib.com`) THEN the response is 200, carries `x-holocron-cache`, the
pinned title (`BASELINE_TITLE`), and a fixed prose-fingerprint substring of the rendered body
(GATE06-AMENDMENT.md D2 defines the exact excerpt). **Amended (R4):**

- No `.tmp/zone-baseline.json` read (constants above are pinned; no cross-test dependency).
- Assert ALL THREE identity facts the gate sentence claims: title, prose fingerprint, and
  `x-holocron-cache` — never title alone. Figure-count identity is asserted ONLY when the pinned
  token's own baseline record (captured once, during this task's authoring, and pinned alongside
  `LIVE_TOKEN`/`BASELINE_TITLE`) shows `figures >= 1`; today it is `0`, recorded honestly.
- **FLOW_REF:** `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` · **TEST_TIER:** `e2e`
- **RED (R2 fix 5 — changed target, stronger discriminator):** export
  `GATE06_GATE_URL_BASE=https://holocron-docs-reader.justin-d51.workers.dev` (the incumbent's OWN
  workers.dev address — VERIFIED live during this cycle: `200`, the identical `BASELINE_TITLE`, ZERO
  `x-holocron-cache` header). This fails the ATTRIBUTION assertion specifically (content matches, header
  does not), which is what gate step 22 actually needs to discriminate — cycle 2's RED
  (`origin-docs.holocrnlib.com`, a 403) only failed on status, never touching the attribution claim.

### AC-7 — gate steps 21, 27 (rollback config half)

GIVEN the incumbent config is never edited WHEN `GATE06_INCUMBENT_CONFIG_PATH` (default
`packages/docs-reader/wrangler.jsonc`) is grepped for the EXACT route pattern
`"pattern": "docs.holocrnlib.com"` THEN the count is exactly `1`. **Amended (R2 fix 2):**

- **RED (changed — both committed configs now declare the same route, so comparing files no longer
  discriminates):** copy `packages/docs-reader/wrangler.jsonc` to a file OUTSIDE this git tree (for
  example `$TMPDIR/gate06-red-wrangler.jsonc`), delete its `routes` line in the COPY only, point
  `GATE06_INCUMBENT_CONFIG_PATH` at the copy, and confirm the count is `0`. Immediately after capturing
  the RED, run `git diff --exit-code packages/docs-reader/wrangler.jsonc` (exit 0 required) and record
  it in the RED evidence — proving the committed file was never touched. This is the ONE flow in this
  document where "never a hand-edited copy" is relaxed, and ONLY because the copy lives outside the
  repository and the committed file's untouched state is independently re-verified every time.
- **FLOW_REF:** `EDGE-PROD/rollback-lever-is-armed` · **TEST_TIER:** `integration`

### AC-8 — gate steps 21, 27 (deployment-history half)

Unchanged from cycle 2 — `wrangler deployments list` for both Worker names, standalone, no cross-test
read. RED: `GATE06_WORKER_NAME=holocron-web-does-not-exist`.

### AC-9 — gate step 25 (widened per R2 fix 1 and R5(b))

**Restructures `mint-e2e-share-link.mjs` and `lib/platform-mcp-call.mjs` so `--fetch-live` can reach
GREEN at all, and so no exit path after the share leaves the throwaway public.**

1. **MCP calls go over the tailnet, not the Access-gated tunnel.** Add a distinct
   `MCP_ORIGIN_URL = (process.env.ORIGIN_MCP_URL ?? "https://holocron.tail011a51.ts.net:44111")`
   (identical default to `capture-circulating-baseline.sh:31,69`) and pass it as `originUrl` to every
   `mcpToolsList`/`mcpCallTool` call in `--fetch-live` mode. `VERIFY_ORIGIN_URL`
   (`https://origin-docs.holocrnlib.com`) remains the target of the read-only Access-probe (section 2,
   unchanged) and becomes the DEFAULT for the new `GATE06_LIVE_FETCH_BASE` override below — it is never
   used for an `/mcp` POST again. `lib/platform-mcp-call.mjs` needs NO header changes under this design
   (the tailnet endpoint is not Access-gated); leave it byte-identical except for whatever minor
   refactor is needed to accept an explicit `originUrl` per call (it already does — confirm, don't
   rename the parameter).
2. **The `try`/`finally` boundary moves earlier.** It must start the moment `store_document` returns a
   valid `documentId` (today: right after the `if (!/^[0-9a-f-]{36}$/i.test(throwawayId))` check) and
   wrap EVERY subsequent step through the live fetch: `share_document`, the JSON-parse of its result,
   the shape/grammar checks, the description-origin-drift check, the `shareUrlOrigin` check, and the
   live-fetch block. Every `die()` in that span becomes a `throw` caught by the SAME `catch`/`finally`
   the live-fetch already uses, so `unshare_document` always runs once a document is public.
3. **`GATE06_LIVE_FETCH_BASE`** (env, default: `shareUrl`'s own origin, i.e. `https://docs.holocrnlib.com`)
   replaces the hardcoded `shareUrl` as the live-fetch target's ORIGIN ONLY — the path
   (`/d/<throwaway-token>`) stays derived from the real `shareUrl`. Nothing else changes.
4. **Reorder the test's assertions** (`mcp-005-share-link-drivers.test.mjs`'s renamed AC-7/AC-9 test) so
   the stdout-content checks (`-> 200`, `x-holocron-cache: `, `live body carries the throwaway title`,
   the `unshare_document` line, `PASS`) are asserted BEFORE `expect(run.status).toBe(0)`. Bun stops at
   the first failed `expect`; asserting status first (as cycle 2 did) meant the RED never reached the
   content checks it claimed to prove, and the same ordering bug would hide any REAL production
   regression in exactly the same way.
5. **Rename** the test title from `"MCP-005 AC-7: a throwaway minted after the cutover resolves on the
   real hostname and is revoked on both exit paths"` to
   `"MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"`. Add ONE evidence write
   (`.tmp/MCP-005/mcp-005-fetch-live.json`) after the `finally` block completes (success or failure),
   recording `{status, cacheHeader, throwawayId, unshareConfirmed, cleanupFailed}`.
6. **New TC:** the captured evidence (or RED log) MUST contain the literal
   `tools/call unshare_document via POST /mcp -> {"documentId"` and MUST NOT contain `CLEANUP FAILED`.

- **FLOW_REF:** `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` · **TEST_TIER:** `e2e`
- **RED:** export `GATE06_LIVE_FETCH_BASE=https://holocron-docs-reader.justin-d51.workers.dev` with
  VALID CF Access credentials still set. A real mint and share succeed over the tailnet; the live
  fetch against the incumbent's own address returns `200` with the throwaway's real title (proving the
  mint pipeline genuinely worked) but carries NO `x-holocron-cache` header — the reordered attribution
  assertion fails for the real, discriminating reason this flow exists to prove. The `finally` block
  still runs and unshares the throwaway on this RED exactly as on GREEN.

### AC-10 — NEW, read-only audit (no numbered gate step; shares gate step 25's evidence lineage)

GIVEN earlier `--fetch-live` runs may have left a throwaway PUBLIC (the exact defect AC-9 fixes, but
historical runs under cycle 1/2's broken script could have) WHEN production is enumerated for documents
whose title matches `THROWAWAY_TITLE_PREFIX` (`sprint-06-cutover-verification-`) THEN every match still
`isPublic: true` is REPORTED in evidence — id, title, `createdAt` if available — and NEVER revoked by
this AC. The operator decides what to do with any hit.

- **FLOW_REF:** `EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs` · **TEST_TIER:** `integration`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs` (NEW)
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"`
- **GATE STEPS:** 25
- Uses `list_documents`/`search_fts` over the tailnet `ORIGIN_MCP_URL`, exactly like
  `capture-circulating-baseline.sh`'s own enumerator — read-only, no `share_document`/`unshare_document`
  call anywhere in this file (confirmed by TC-ZERO).
- **RED:** export `HOLO_KEY_MCP=deliberately-invalid-key` — the enumeration 401s, a real auth failure.

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-ZERO | AC-1..AC-8, AC-10, and `lib/platform-mcp-call.mjs` | The single grep in CRITICAL CONSTRAINTS returns `0`. Positive controls (`edge-006-provisioning.test.mjs` >= 5, `edge-007-cutover.test.mjs` >= 1) are run FIRST, every time, to prove the grep itself still works. | (see CRITICAL CONSTRAINTS) |
| TC-9a | AC-9 | The RED/GREEN evidence contains the unshare confirmation line and zero `CLEANUP FAILED`. | manual read of `.tmp/MCP-005/mcp-005-fetch-live.json` or the RED log |
| TC-9b | AC-9 | `git diff --stat packages/web/scripts/mint-e2e-share-link.mjs packages/web/scripts/lib/platform-mcp-call.mjs` shows only the changes named in AC-9's five points — no unrelated refactor. | `git diff --stat` |
| TC-7 | AC-7 | `git diff --exit-code packages/docs-reader/wrangler.jsonc` exits 0 after the RED capture. | `git diff --exit-code packages/docs-reader/wrangler.jsonc` |

## READING LIST

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — D1, D2, D5, and the full R1-R6 rationale.
- `cycle-2.verdict.json` (sprint dir) — the independent review this task exists to satisfy.
- `packages/web/scripts/mint-e2e-share-link.mjs` — read fully before editing; the restructuring in AC-9 touches sections 3 and 4 (lines ~249-474) and leaves sections 0-2 untouched.
- `packages/web/scripts/capture-circulating-baseline.sh` — the tailnet-MCP pattern AC-9 point 1 copies.

## DEPENDENCIES

- **Depends on:** EDGE-006, EDGE-007, MCP-005 (all landed; this task supersedes MCP-005's two files)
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
      "description": "GIVEN the live wrangler session WHEN wrangler whoami is run (read-only) THEN the account id matches the pinned default.",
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
      "description": "GIVEN the production corpus WHEN capture-circulating-baseline.sh is spawned fresh THEN it writes zone-baseline.json; the only accepted non-zero exit is the named NO_FIGURE_BEARING_SHARED_DOCUMENT halt, distinguished from a real HTTP 401.",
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
      "description": "GIVEN the cutover landed WHEN the pinned identity token is fetched at the gate URL base THEN 200, x-holocron-cache, pinned title, and a prose fingerprint, with figure-count identity asserted only when the pinned baseline record shows figures>=1.",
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
      "description": "GIVEN workers_dev:false is permanent WHEN the preview URL is fetched THEN connection failure or 404, never 200.",
      "flow_ref": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "test_file": "packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs",
      "test_function": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t \"EDGE-PROD/preview-address-answers-nothing-publicly\"",
      "test_tier": "integration", "verification_service": "the *.workers.dev preview address, real Cloudflare edge",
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
      "description": "GIVEN MCP-005's --fetch-live driver cannot reach the Access-gated /mcp origin and leaves the throwaway public on 6 exit paths WHEN it is restructured to use the tailnet MCP origin and a try/finally spanning share-through-live-fetch THEN it reaches GREEN and always revokes.",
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
