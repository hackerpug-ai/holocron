# GATE06-AMENDMENT — repairing sprint-06's human testing gate

**Date:** 2026-09-12 · **Sprint:** sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures
**Author:** GATE06-AMEND (planner) · **Cycle 3.**
Cycle 1 = `e5c825a05877ff49557c921b7a80c64225f04213` (rejected by orchestrator review).
Cycle 2 = `ed7ed8aa16b19827e4a09ce2cf2836e39ad14ed2` (rejected by an INDEPENDENT REVIEW — see
`cycle-2.verdict.json`, sprint dir).

**Trigger:** GATE-RESULTS.md's CORRECTION (2026-09-12) — the gate's own diagnosis of *why* the first
full run failed 27/27 was itself wrong in two places, and even a green run would never have proven the
production steps. This document is the planning-time repair. It does not itself make anything green —
FIX-GATE06-1 (declared-artifact paths) and FIX-GATE06-2 (journey artifact + self-restore) are separate,
parallel spec fixes; FIX-GATE06-3/FIX-GATE06-4 (this document's own new tasks) still need to be
implemented before the flows they define can actually PASS.

## Cycle 1 → Cycle 2 (recap; unchanged this cycle)

Cycle 1 tried to bind gate steps by reusing `edge-006-provisioning.test.mjs`/`edge-007-cutover.test.mjs`
verbatim with `-t` filters. Rejected: those files contain mutating verbs elsewhere in the same file
(`wrangler deploy`, `deployPreview()`, `wrangler secret put`), so a `-t` typo or config drift is one
step from redeploying production. Cycle 2 replaced that binding with seven brand-new, dedicated,
grep-verified-clean files (FIX-GATE06-3) and rewrote every RED method to use an environment-variable
override instead of `wrangler login`/`logout` or a redeploy.

## Cycle 2 → Cycle 3: the independent review (R1-R6), and what changed

`cycle-2.verdict.json` returned `NEEDS_FIXES` on `ed7ed8aa` with all six requirements unsatisfied. Each
is fixed below; the operator's rulings (given verbatim to this planner) are applied exactly.

### R1 — the grep-zero gate was broken, and cross-test `.tmp` reads remained

**Evidence.** FIX-GATE06-3.md:50's TC-ZERO was a bash syntax error when pasted. The
FIX-GATE06-3.md:260 table copy used backslash-escaped pipes, which `grep -E` reads as literal
characters, so it matched `0` on `edge-006-provisioning.test.mjs` whose true count is `5` — every file
would have passed regardless of content. Even the one working copy (GATE06-AMENDMENT.md:145) missed
`wrangler rollback`, `wrangler versions deploy/upload`, `wrangler secret delete/bulk`, every
tokenized-array form of a subcommand (`spawn("npx", ["wrangler", "rollback"])`), and all four MCP
mutation tool names. `canonical-origin-live.spec.ts` was specified to read
`.tmp/EDGE-006/zone-baseline.json` (not on disk; the tracked copy is
`.tmp/EDGE-006/cycle-1/green/zone-baseline.json`) or FIX-GATE06-3 AC-2's own artifact, and
`gate06-worker-attribution.test.mjs` self-healed only when that file was ABSENT — reading a prior run's
possibly-stale file otherwise.

**Fix.** One grep, single-quoted, shell-valid, identical everywhere it is quoted (FIX-GATE06-3's bullet,
its TEST CRITERIA table, and this document):

```
grep -icE 'wrangler\s+(deploy|rollback|delete|versions\s+deploy|versions\s+upload|secret\s+(put|delete|bulk)|login|logout|triggers\s+deploy)|deployPreview\(|["`]deploy(:preview)?["`]|["`](rollback|login|logout)["`]|["`](secret|versions|triggers)["`]\s*,\s*["`](put|delete|bulk|deploy|upload)["`]|store_document|share_document|unshare_document|update_document' <file>
```

Verified, with the exact command above, against a synthetic 16-line mutator file exercising every
subcommand form named in the operator's ruling (direct string, tokenized array, quoted bare token, and
all four MCP tool names): **16/16 caught.** Positive controls, run against the real committed files:

```
$ grep -icE '<pattern above>' packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs
7
$ grep -icE '<pattern above>' packages/web/e2e/sprint-06/edge-007-cutover.test.mjs
3
$ grep -icE '<pattern above>' packages/web/e2e/sprint-06/token-matrix-live.spec.ts
0
$ grep -icE '<pattern above>' packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs
6
```

(The last is EXPECTED nonzero — `mcp-005-share-link-drivers.test.mjs` is the one sanctioned exception,
scoped explicitly in FIX-GATE06-3's CRITICAL CONSTRAINTS to itself and `mint-e2e-share-link.mjs` only;
every other new file must print `0`.) `gate06-worker-attribution.test.mjs` and
`canonical-origin-live.spec.ts` now PIN a real circulating token and its title as literal constants
(`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` / the recorded `BASELINE_TITLE`) — the same pattern
`token-matrix-live.spec.ts:55,58` already uses — instead of reading any `.tmp` artifact from another
test's run. This also removes FIX-GATE06-4's dependency on FIX-GATE06-3 (R5(a)).

### R2 — REDs that can never fail, and MCP-005's GREEN cannot be reached at all

**Evidence, confirmed independently during this cycle:**

- `packages/web/wrangler.jsonc` NOW ALSO declares `"routes": [{ "pattern": "docs.holocrnlib.com",
  "custom_domain": true }]` (EDGE-007 added it). Verified: `grep -c '"pattern": "docs.holocrnlib.com"'`
  prints `1` on BOTH `packages/docs-reader/wrangler.jsonc` and `packages/web/wrangler.jsonc` — comparing
  the two committed files no longer discriminates rollback-lever's RED.
- `token-matrix-live.spec.ts:108`'s `rawGetLive` hardcodes `host: "docs.holocrnlib.com"` — the
  reachable-surface holdout test uses ONLY `rawGetLive` for its sweep, so exporting
  `GATE06_LIVE_ORIGIN` changed zero requests there.
- `lib/platform-mcp-call.mjs:46-56`'s `postJsonRpc` sends NO `CF-Access-Client-Id`/
  `CF-Access-Client-Secret` headers on any `/mcp` POST. `mint-e2e-share-link.mjs`'s `--fetch-live` mode
  posts every `/mcp` call to `VERIFY_ORIGIN_URL` (`https://origin-docs.holocrnlib.com`), which is
  Access-gated (verified live: an anonymous `POST /mcp` there returns `403` with `cf-access-domain`) —
  `tools/list`, the FIRST call the script makes, dies with `HTTP 403` before anything is created. THE
  GREEN PATH CANNOT BE REACHED TODAY, independent of any RED-method question.
- After `share_document` succeeds, `mint-e2e-share-link.mjs` runs several more validation `die()`s
  (JSON-parse, shape/grammar, description-origin drift, wrong-origin check) that are OUTSIDE the
  existing `try`/`catch`/`finally` block (which only wraps the live-fetch section). Any of those firing
  leaves a real, publicly-shared throwaway document with NO unshare ever attempted.
- Cycle 2's MCP-005 RED (`CF_ACCESS_CLIENT_SECRET=wrong`) only ever reached the SAME preflight halt the
  file's own `MCP-005 TC-9` already tests, under a different title — the class cycle 1 was rejected for.
  Bun stops at the first failed `expect`, and `run.status===0` was asserted FIRST, so the content
  assertions cited in cycle 2's own D5 table were never actually reached or proven.
- The worker-attribution RED (`origin-docs.holocrnlib.com`, a 403) failed on STATUS, not on
  ATTRIBUTION — a weaker discriminator than gate step 22 actually needs.
- `capture-circulating-baseline.sh`'s GREEN also exits `1` today (`M=0`), so exit code alone cannot tell
  a real RED from the accepted halt.
- No RED method existed at all for the three ORIGINAL local flows (`UC-READ-06/links-...`,
  `UC-READ-06/the-token-path-...`, `journeys/j-cold-forward`).

**Fixes applied (operator ruling, fixes 1-7):**

1. **MCP-005 (FIX-GATE06-3 AC-9, widened).** `mint-e2e-share-link.mjs` and `lib/platform-mcp-call.mjs`
   join FIX-GATE06-3's `WRITE-ALLOWED` (supersedes declared). `/mcp` calls in `--fetch-live` mode now
   route over the TAILNET (`ORIGIN_MCP_URL`, default `https://holocron.tail011a51.ts.net:44111` —
   identical to `capture-circulating-baseline.sh`'s own pattern), never the Access-gated tunnel. The
   `try`/`finally` boundary moves to start the moment `store_document` returns a `documentId`, wrapping
   share, every validation check, and the live fetch — every exit after the share now runs
   `unshare_document`. A new `GATE06_LIVE_FETCH_BASE` override (default: `shareUrl`'s own origin)
   targets ONLY the live-fetch step. The test's assertions are reordered so stdout-content checks run
   BEFORE `run.status`. **New RED:** export `GATE06_LIVE_FETCH_BASE=https://holocron-docs-reader.justin-d51.workers.dev`
   with VALID credentials — a real mint and share succeed over the tailnet, the live fetch against the
   incumbent's own address returns 200 with the throwaway's real title (proving the mint pipeline
   genuinely works) but carries no `x-holocron-cache` — the reordered attribution assertion fails for
   the real, discriminating reason. **New AC-10 (audit, read-only, never revokes):** enumerates
   production for any `sprint-06-cutover-verification-*`-titled document still `isPublic:true` from
   EARLIER (pre-fix) `--fetch-live` runs, and reports it in evidence for the operator to decide — see
   "Operator follow-ups" below.
2. **rollback-lever (FIX-GATE06-3 AC-7).** RED now uses a TEMP COPY of `packages/docs-reader/wrangler.jsonc`
   OUTSIDE the git tree with the routes line deleted, immediately followed by
   `git diff --exit-code packages/docs-reader/wrangler.jsonc` (must exit 0) to prove the committed file
   was never touched. This is the ONE flow where "never a hand-edited copy" is relaxed, scoped
   explicitly to this flow alone.
3. **holdout (FIX-GATE06-4 AC-2).** `token-matrix-live.spec.ts:108` changes from a hardcoded host to
   `new URL(LIVE_ORIGIN).host` — the THIRD sanctioned change to that file (the exact two-line-plus-one
   diff is spelled out in FIX-GATE06-4's CRITICAL CONSTRAINTS). Its RED (`GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`)
   now actually changes the raw-socket target and fails on the real 403.
4. **READ06-CANON (FIX-GATE06-4 AC-3).** Now requires EXACTLY ONE canonical element on the unspoofed
   request BEFORE comparing spoofed variants — a response carrying zero canonical elements anywhere can
   no longer vacuously pass.
5. **worker-attribution (FIX-GATE06-3 AC-5).** RED retargeted to
   `https://holocron-docs-reader.justin-d51.workers.dev` — VERIFIED LIVE this cycle (see D2 below): real
   `200`, the real recorded title, ZERO `x-holocron-cache`. This fails on ATTRIBUTION specifically, which
   is what gate step 22 needs to discriminate.
6. **corpus-baseline (FIX-GATE06-3 AC-2).** Asserts `circulatingTokens >= 1` always; treats the script's
   own `NO_FIGURE_BEARING_SHARED_DOCUMENT` stderr line as the ONLY accepted non-zero exit, distinguished
   explicitly from a real `HTTP 401` (the RED: `HOLO_KEY_MCP=deliberately-invalid-key`).
7. **D5 RED methods added for the three original local flows** — see the D5 table below.

### R3 — the checker's "ok: true, zero findings" claim did not reproduce

**Evidence.** Reconstructing `expanded_tasks`/`journey_proofs` strictly from the 13 task files' OWN
declared fields (never auto-inferring `supersedes` from file-existence, which is what cycle 2's
reconstruction script silently did) produces `ok: false` with 19 `SUPERSEDE_UNDECLARED` findings — 17
on already-landed tasks (pre-existing, out of this amendment's scope: re-running the check after
landing is inherently noisy, since the check's real job is pre-landing collision detection) and 2 on
FIX-GATE06-3/FIX-GATE06-4's own undeclared `supersedes` for the files they MODIFY.

**Fix.** Both task files now declare `supersedes` explicitly, in both the `**Supersedes:**` header line
and the top-level `supersedes` field of their `REQUIREMENT-CONTRACT v1` JSON. The reconstruction script
is COMMITTED at `tools/reconstruct-task-plan.py` (this sprint's own dir) — read `supersedes` and
`task_type` strictly from each task's own contract, never infer. See "Checker output" below for the
exact reproduction command and the real, current result (17 pre-existing findings on other tasks, ZERO
on FIX-GATE06-3/FIX-GATE06-4).

### R4 — the identity token is undefined, no fingerprint is recorded, and step 23 is false

**Evidence.** The gate sentence claims identity "by title plus a prose fingerprint plus
`x-holocron-cache`," but nothing recorded or asserted a fingerprint. `capture-circulating-baseline.sh`
sets `gateToken` to the first figure-bearing token OR `null` (today: `null`, since `M=0`) — yet step 22
said "using the token from step 17" and fetched `/d/<gateToken>`, comparing `0==0` against a page with
no defined URL. Step 23 claimed "documents answer on exactly one public hostname," which is FALSE:
`packages/docs-reader/wrangler.jsonc` still has `workers_dev: true`, and (verified live, this cycle,
read-only GET):

```
$ curl -sS -D - -o /tmp/incumbent-check.html --max-time 20 \
    "https://holocron-docs-reader.justin-d51.workers.dev/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328"
HTTP/2 200
cache-control: public, max-age=60, s-maxage=60
(no x-holocron-cache header anywhere in the response)
$ grep -o '<title>[^<]*</title>' /tmp/incumbent-check.html
<title>The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory</title>
```

The incumbent's own `*.workers.dev` address still serves real documents publicly, with the correct
title and no attribution header — a SECOND public hostname exists today, in production, independent of
anything this sprint changed.

**Fix.** `identityToken` is now a DETERMINISTIC, pinned constant — the real, currently-circulating
production token `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` (title: "The Factory as One Harness Runtime
— Wrapping the DeepSeek Harness into a Governed Software Factory"; a prose-fingerprint excerpt is the
first sentence of that document's rendered body, recorded verbatim in
`gate06-worker-attribution.test.mjs` when it lands — this document does not itself capture the excerpt,
since doing so is FIX-GATE06-3 AC-5's own implementation work, not a planning claim). All THREE identity
facts (title, fingerprint, `x-holocron-cache`) are asserted at gate step 22 and in AC-5, never title
alone. Step 23 is reworded to ASSERT the incumbent's continued public reachability as a NAMED, ACCEPTED
exception — never a false "exactly one hostname" claim — with the decommission tracked as an explicit
operator follow-up (below), since disabling `workers_dev` on the rollback Worker is itself a production
change to the SAME lever this sprint deliberately keeps armed.

### R5 — dependency, prerequisites, and the wrong grep count

Fixed as a consequence of R1 (dependency removed, `identityToken` pinned) and R2/R4 above. Additionally:
`gate06-corpus-baseline.test.mjs`'s and `gate06-worker-attribution.test.mjs`'s GREEN prerequisites — a
PRODUCTION-scope `HOLO_KEY_MCP` and Tailscale reachability to `ORIGIN_MCP_URL` — are now stated
explicitly in FIX-GATE06-3 AC-2 (the repo's own `.env`, when present, does not define `HOLO_KEY_MCP` at
all — confirmed: no `.env` file exists in a fresh worktree). Gate step 27's grep is fixed to the EXACT
route pattern (`"pattern": "docs.holocrnlib.com"`, count `1`) instead of the bare hostname substring
(verified live: the bare substring prints `2` on `packages/docs-reader/wrangler.jsonc`, since
`ORIGIN_BASE_URL: "https://origin-docs.holocrnlib.com"` also contains it).

### R6 — runner prep only worked via a gitignored file

**Evidence.** Step 2's `HOLO_KEY_MCP=$HOLO_KEY_MCP` referenced a variable no earlier step ever sets.
`ORIGIN_BASE_URL=http://127.0.0.1:4111` prefixed onto `dev:worker` (plain `wrangler dev --local`) never
reached the Worker — wrangler does not merge `process.env` into bindings unless
`CLOUDFLARE_INCLUDE_PROCESS_ENV` is set or the config declares secrets, neither of which
`packages/web/wrangler.jsonc` does — so the step worked only because the AUTHOR's gitignored
`packages/web/.dev.vars` already set the right values. On a fresh clone the Worker falls back to
`packages/web/wrangler.jsonc`'s PRODUCTION `ORIGIN_BASE_URL`, 502ing every request.

**Fix.** Step 1 gains a pre-step naming `bun packages/platform/src/cli/holo.ts db:provision-nonprod`
and its expected `status: OK` output. Step 2 is split into three terminals: A (the origin, with the
literal `HOLO_KEY_MCP=e2e-revoke-mcp-key`, waiting for its listening line), B (move aside any
`packages/web/.dev.vars`, build, then `wrangler dev --local --port 8788 --var
ORIGIN_BASE_URL:http://127.0.0.1:4111 --var CF_ACCESS_CLIENT_ID:local-placeholder --var
CF_ACCESS_CLIENT_SECRET:local-placeholder`, expecting the printed bindings table to show
`ORIGIN_BASE_URL  http://127.0.0.1:4111`), and C (the curl sweep). Step 18 now sources `.env` inside a
subshell so it cannot overwrite step 1's `DATABASE_URL` export in the same pane.

## D2 — figures clause (amended, tightened R4)

The gate sentence, and gate steps 17 and 22, apply the figures requirement only when the chosen
identity token's document carries figures. Production today carries 28 circulating tokens and 0
figure-bearing documents. The figure-RENDERING PATH is proven, unconditionally, on the seeded legacy
fixture at gate step 3. PRODUCTION IDENTITY on `identityToken` (the pinned constant
`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`) is proven at gate step 22 by THREE facts together — title,
a prose-fingerprint excerpt, and the `x-holocron-cache` attribution header — never title alone, and
figure-count identity is asserted only when the pinned baseline record for this token shows
`figures >= 1` (today `0`, honestly). `NO_FIGURE_BEARING_SHARED_DOCUMENT` is recorded as an OBSERVED
CORPUS FACT, never silently bypassed, never substituted with a seeded fixture.

## D3 — runner prep (unchanged rationale; steps rewritten, see R6)

Gate steps 1-2 export `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` explicitly and now
split the origin/Worker/sweep across three terminals with explicit local bindings, closing both
GATE-RESULTS.md's ambient-env cause AND cycle 2's gitignored-`.dev.vars` dependency.

## D4 — red_proof fields (unchanged)

Every locked flow's `red_proof` points at a real `run_flow.py --expect red` capture path, never prose.

## D5 — honest RED per flow (cycle 3: fixes R2's five unrunnable/weak REDs, adds the 3 local flows)

| Flow | RED method |
|---|---|
| `EDGE-PROD/cloudflare-account-is-pinned` | Export `CLOUDFLARE_API_TOKEN=deliberately-invalid-token`. `wrangler whoami` cannot authenticate; the account-id assertion fails on a real auth rejection. |
| `EDGE-PROD/production-corpus-baseline-is-recorded` | Export `HOLO_KEY_MCP=deliberately-invalid-key`. A real `HTTP 401` before any candidate is read — distinguished explicitly from the accepted `NO_FIGURE_BEARING_SHARED_DOCUMENT` exit. |
| `EDGE-PROD/access-policy-accepts-the-service-token` | Export `CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty`. Credentialed request now also 403s. |
| `EDGE-PROD/secrets-are-attached` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. `wrangler secret list` reports "Worker not found." |
| `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` | **(changed, R2 fix 5)** Export `GATE06_GATE_URL_BASE=https://holocron-docs-reader.justin-d51.workers.dev` — VERIFIED LIVE: real `200`, the real recorded title, ZERO `x-holocron-cache`. Fails the ATTRIBUTION assertion specifically. |
| `EDGE-PROD/preview-address-answers-nothing-publicly` | Export `GATE06_PREVIEW_URL=https://docs.holocrnlib.com`. A real, currently-live host; fails the connection-failure-or-404 assertion on a real 200. |
| `EDGE-PROD/rollback-lever-is-armed` | **(changed, R2 fix 2)** Copy `packages/docs-reader/wrangler.jsonc` to a TEMP file OUTSIDE the tree, delete its routes line in the copy, point `GATE06_INCUMBENT_CONFIG_PATH` at the copy (count `0`), then `git diff --exit-code packages/docs-reader/wrangler.jsonc` (exit 0) proving the committed file is untouched. The ONE flow where a copy is sanctioned. |
| `EDGE-PROD/deployment-histories-are-intact` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. Deployments list reports empty/error. |
| `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` | **(changed, R2 fix 1c)** Export `GATE06_LIVE_FETCH_BASE=https://holocron-docs-reader.justin-d51.workers.dev` WITH VALID credentials. A real mint+share succeed over the tailnet; the live fetch against the incumbent returns 200 with the real throwaway title but no `x-holocron-cache` — the reordered attribution assertion fails for a real, discriminating reason, AFTER a genuine mint (never merely the Access-preflight halt `MCP-005 TC-9` already tests). |
| `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` | Export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`. Valid-public case's 200/title assertion fails against the real 403. |
| `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | **(now actually runnable, R2 fix 3)** Same export — `rawGetLive`'s host now derives from `LIVE_ORIGIN`, so this changes real requests; the hostile-path sweep's expected shapes fail against the real 403. |
| `READ06-CANON/canonical-string-is-stable-on-the-live-zone` | **(tightened, R2 fix 4)** Export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev`. The UNSPOOFED request's own "exactly one canonical element present" assertion fails on a real absence (0 elements) — checked FIRST, so this cannot pass vacuously. |
| `EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs` | Export `HOLO_KEY_MCP=deliberately-invalid-key`. The enumeration 401s. |
| `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite` | **(new, R2 fix 7)** On a PRIVATE local stack seeded with `pnpm seed:e2e --reset`, revoke ONE of the twelve circulating tokens via the local MCP driver (`node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id <id> --token <token>` against `LOOPBACK_ORIGIN`, never production). Re-run the identical `run_cmd`: it fails on "expected 12 statuses of 200" (11×200 + 1×404). Reseed (`pnpm seed:e2e --reset`) immediately after capturing the RED. |
| `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` | **(new, R2 fix 7)** Same local stack: revoke the matrix's valid-public token via the local MCP driver. Re-run: fails on the valid-public case's own `200` expectation. Reseed immediately after. |
| `journeys/j-cold-forward` | **(new, R2 fix 7)** Same local stack: pre-revoke `share-e2e-long` via the local MCP driver BEFORE playing the journey. Re-run: the journey's own step-1/pre-revocation `200` assertion (asserted before step 10 attempts its own real revoke) fails against the already-revoked document. The journey's own teardown (FIX-GATE06-2's self-restore) restores the corpus — no manual reseed needed for this one, since the journey always ends by resetting regardless of outcome. |

**Never accepted as RED for any of the above:** a down server, an unset `CLOUDFLARE_EDGE_IT`/
`PLATFORM_IT` flag (a SKIP, not a failure), a missing test file, a hand-edited copy of a committed file
(except the one named, scoped exception above), a technique that mutates global credentials or
Cloudflare infrastructure, or a RED against the PRODUCTION database for any of the three local flows.

## Checker output (verbatim, cycle 3, reproducible)

The reconstruction script is COMMITTED at
`.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/reconstruct-task-plan.py`.
It reads `supersedes`/`task_type` strictly from each task's own `REQUIREMENT-CONTRACT v1` block — no
file-existence inference. Reproduce with:

```
$ cd <repo-root>
$ python3 .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/reconstruct-task-plan.py \
    .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate06-amend-task-plan.json
$ python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py \
    --task-plan .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate06-amend-task-plan.json \
    --human-flows .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/human-flows.json \
    --project-root . --lane-root packages/web/e2e --json
```

**Real, current result:**

```
{
  "ok": false,
  "stats": {"task_flows": 15, "owned_task_flows": 15, "journey_flows": 1, "owned_journey_flows": 1, "blocked_flows": 0},
  "findings": [17 SUPERSEDE_UNDECLARED entries]
}
```

`owned_task_flows: 15/15` and `owned_journey_flows: 1/1` — every flow is fully, unambiguously owned.
The 17 findings are ALL on tasks OTHER than FIX-GATE06-3/FIX-GATE06-4 (EDGE-005, EDGE-006, EDGE-007,
EDGE-008, MCP-004, MCP-005, PLAT-014, PLAT-015, READ06-001, READ06-002, READ06-003), for test paths
those tasks' own write_allowed already lists but their OWN task files never declared in `supersedes` —
this is pre-existing, out of this amendment's scope (re-running a pre-landing collision check after
landing is inherently noisy: on a legitimate "NEW" file, `exists=True` only becomes true once landed,
by which point the check's own premise — "is this collision declared BEFORE it happens?" — has already
been answered by the fact it happened cleanly, reviewed). The exact 17, task -> path:

```
EDGE-005 -> packages/web/e2e/sprint-06/canonical-origin.spec.ts
EDGE-005 -> packages/web/e2e/sprint-04/opengraph-metadata.spec.ts
EDGE-005 -> packages/web/e2e/sprint-04/unfurl-head.spec.ts
EDGE-005 -> packages/web/e2e/sprint-04/og-card-variants.spec.ts
EDGE-005 -> packages/web/e2e/sprint-04/opengraph-image-route.spec.ts
EDGE-006 -> packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs
EDGE-007 -> packages/web/e2e/sprint-06/edge-007-cutover.test.mjs
EDGE-008 -> packages/web/e2e/sprint-06/token-matrix-live.spec.ts
MCP-004 -> tests/unit/public-share-mcp-tools.test.ts
MCP-005 -> packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts
MCP-005 -> packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs
PLAT-014 -> packages/platform/src/cli/__tests__/seed-e2e.test.ts
PLAT-015 -> packages/platform/tests/integration/sprint06-circulating-tokens.test.ts
READ06-001 -> packages/web/e2e/sprint-06/circulating-links.spec.ts
READ06-002 -> packages/web/e2e/sprint-06/token-path-outcomes.spec.ts
READ06-003 -> packages/web/e2e/j-cold-forward.spec.ts
READ06-003 -> packages/web/e2e/sprint-06/playwright-collection.test.mjs
```

**Zero findings reference FIX-GATE06-3 or FIX-GATE06-4** — both tasks' `supersedes` declarations
(`mcp-005-share-link-drivers.test.mjs`, `mint-e2e-share-link.mjs`, `lib/platform-mcp-call.mjs` for
FIX-GATE06-3; `token-matrix-live.spec.ts` for FIX-GATE06-4) close exactly the 2 findings the reviewer
attributed to this amendment. Note `EDGE-008 -> token-matrix-live.spec.ts` and
`MCP-005 -> mcp-005-share-link-drivers.test.mjs` STILL appear above — under their ORIGINAL, already-landed
owning tasks (EDGE-008, MCP-005), which never declared `supersedes` for files THEY created. That is the
same pre-existing noise class, not a FIX-GATE06-3/4 defect: FIX-GATE06-3/4's OWN records for the same
paths are correctly declared and produce no finding.

Zero `FLOW_PROOF_UNOWNED`, `RED_PROOF_NOT_CAPTURE`, `SURFACE_POLICY_VACUOUS`, `COLDBOOT_POLICY_VACUOUS`,
`TEST_PATH_OUTSIDE_SPRINT_LANE`, `BROAD_PROOF_COMMAND`, `GATE_STEP_UNBOUND`, or `GATE_STEP_UNKNOWN`
findings anywhere.

`human-flows.json`'s 16 flows: zero duplicate ids, zero whitespace in any id or `red_proof`, every
`red_proof` contains `/` and ends in `.red`, and all 27 gate steps are bound to at least one flow —
re-verified this cycle with the same inline `python3 -c` check cycle 2 used.

## Operator follow-ups (surfaced, not resolved by this document)

1. **The incumbent `holocron-docs-reader` (`workers_dev: true`) still serves real production documents
   publicly at `*.justin-d51.workers.dev`**, verified live this cycle. This is a second public hostname
   for every circulating link, not something this sprint created — it predates the cutover and is the
   ROLLBACK LEVER working as designed. Decommissioning it (`workers_dev: false` on
   `packages/docs-reader/wrangler.jsonc`) is UC-READ-06 AC-4's own RELEASE gate, deliberately NOT
   performed in this sprint, and needs the operator's own timing decision — it disarms the rollback.
2. **Earlier `--fetch-live` runs, under the pre-fix script (cycle 1/2), may have left a
   `sprint-06-cutover-verification-*` throwaway document PUBLIC** if any post-share validation `die()`
   fired. FIX-GATE06-3 AC-10 adds a read-only audit that enumerates and REPORTS any such document —
   it never revokes one itself. If AC-10 finds a hit once implemented, the operator decides whether to
   revoke it (a real, if small, production write) or leave it (a private-data-free throwaway with
   filler content, at an unguessable UUID).

## Assumptions

1. `flow_coverage_check.py --task-plan`'s consolidating JSON is planning-time-only and never committed;
   the committed `tools/reconstruct-task-plan.py` reconstructs it faithfully from declared task-file
   fields only (no inference).
2. `flow_coverage_check.py --sprint` mode is not required for this amendment (SPRINT.md names
   `--task-plan`); re-running `--sprint` will report `FLOW_SET_INCOMPLETE` for the new infra flows
   (no PRD scenario registry entries exist for them) — expected, out of scope.
3. `wrangler secret put`/`deploy`/`deploy:preview` remain idempotent; no NEW flow ever replays them.
4. Bun's `.env` loader does not override an already-exported `process.env` value.
5. `bun test -t "<id>"` and Playwright's `--grep "<id>"` perform substring/regex matches with no
   collision among any id this amendment introduces or reuses.
6. Tailscale connectivity to `holocron.tail011a51.ts.net:44111` is available wherever FIX-GATE06-3's
   AC-2/AC-5/AC-9/AC-10 run — the same assumption `capture-circulating-baseline.sh` already makes.

## Blockers (none block landing this document; they block the flows going GREEN)

1. **FIX-GATE06-3 and FIX-GATE06-4 are not yet implemented.** All 13 new locked flows will report
   `NO_TEST` or "nothing selected" until the eight new files land, `mint-e2e-share-link.mjs`/
   `lib/platform-mcp-call.mjs` are restructured, and `token-matrix-live.spec.ts`'s three-line diff and
   `mcp-005-share-link-drivers.test.mjs`'s rename+evidence-write land. TC-ZERO must be run by the
   implementer AND independently re-run by the reviewer against the real files before either task can
   be marked complete.
2. **FIX-GATE06-1 and FIX-GATE06-2 remain in parallel with other agents;** untouched by this document.
3. **No RED stores have been captured yet** for any flow — the D5 methods are specified and, where
   claimed "verified live," independently re-confirmed this cycle via real read-only production GETs;
   they have not been run through `run_flow.py --expect red` because several underlying files do not
   exist yet (blocker 1).
