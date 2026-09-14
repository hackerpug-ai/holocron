# GATE06-AMENDMENT — repairing sprint-06's human testing gate

**Date:** 2026-09-12 · **Sprint:** sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures
**Author:** GATE06-AMEND (planner) · **Status: ✅ Completed** (cycle 6, reviewer `cloudflare-workers-reviewer` APPROVED at `3c18a1edfa24fe8a5136009904505b3420837bd6`, merged as `898c0cc4ec90d77a52c1da6bed882f29ba8b89fa`).
Cycle 1 = `e5c825a05877ff49557c921b7a80c64225f04213` (rejected by orchestrator review).
Cycle 2 = `ed7ed8aa16b19827e4a09ce2cf2836e39ad14ed2` (rejected by independent review, `cycle-2.verdict.json`).
Cycle 3 = `62f3f9a3e254a69281ac4052e8c8d5b5598f57b4` (rejected by independent review, `cycle-3.verdict.json`).
Cycle 4 = `5fa21440c` / Cycle 5 = `5ae1055a4` (independent review NEEDS_FIXES; see cycle verdicts).
Cycle 6 = `3c18a1edf` — APPROVED (R1–R7 satisfied, 0 stubs; three LOW non-blocking wording items recorded in `## Handoff`).

**Trigger:** GATE-RESULTS.md's CORRECTION (2026-09-12) — the gate's own diagnosis of *why* the first
full run failed 27/27 was itself wrong in two places, and even a green run would never have proven the
production steps. This document is the planning-time repair. It does not itself make anything green —
FIX-GATE06-1 (declared-artifact paths) and FIX-GATE06-2 (journey artifact + self-restore) have both
LANDED on main since cycle 3; FIX-GATE06-3/FIX-GATE06-4 (this document's own tasks) still need to be
implemented before the flows they define can actually PASS.

## Cycle 1 → Cycle 2 (recap; unchanged this cycle)

Cycle 1 tried to bind gate steps by reusing `edge-006-provisioning.test.mjs`/`edge-007-cutover.test.mjs`
verbatim with `-t` filters. Rejected: those files contain mutating verbs elsewhere in the same file
(`wrangler deploy`, `deployPreview()`, `wrangler secret put`), so a `-t` typo or config drift is one
step from redeploying production. Cycle 2 replaced that binding with seven brand-new, dedicated,
grep-verified-clean files (FIX-GATE06-3) and rewrote every RED method to use an environment-variable
override instead of `wrangler login`/`logout` or a redeploy.

## Cycle 2 → Cycle 3: the independent review (R1-R6), and what changed

> **SUPERSEDED (cycle 5, R1): the inline grep pattern quoted in this section (the single-quoted
> `grep -icE '...'` form) is historical record only — it is NOT the pattern in force.** Cycle 4
> replaced it with a committed pattern file,
> `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`,
> invoked via `grep -icEf <that file> <target>` (avoids all shell-quoting escaping entirely). Cycle 5
> then fixed a false-positive in that file's line 1 (added an end boundary so `wrangler deployments
> list`/`wrangler secret list`/`wrangler whoami`/`wrangler versions list` correctly print `0`) and
> added a new alternative for a bare `pnpm ... deploy(:preview)?` string with no `run` keyword. The
> counts below (`7`/`3`/etc., against the cycle-3 pattern) are likewise superseded — see the
> "Checker output" section further down for the current, cycle-5-verified counts. The `<pattern
> above>` placeholder in the transcript below was never a real, standalone re-runnable command; do
> not attempt to reconstruct or re-run it.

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

## Cycle 3 → Cycle 4: the second independent review (R1-R6), and what changed

`cycle-3.verdict.json` returned `NEEDS_FIXES` on `62f3f9a3e` — smaller than cycle 2's review, but real.

- **R1 (TC-ZERO):** the ERE was byte-identical and shell-valid, but (a) FIX-GATE06-4's own copy pasted a
  literal `<pattern>` placeholder — printed `0` on every file, vacuously; (b) the pattern still missed a
  tokenized `wrangler delete`, single-quoted tokens, and a bare `run deploy`/`run deploy:preview` STRING
  form — the exact form `edge-007-cutover.test.mjs:89`'s `INCUMBENT_ROLLBACK` constant uses, so a
  count-only positive control could pass on comment lines alone without ever matching the one real call
  that matters; (c) the exception set was stated inconsistently in two places, missing
  `revoke-e2e-shared-document.mjs` and its sprint-05 test, and never required `capture-circulating-baseline.sh`
  to print `0`; (d) step 16 kept a stale `INSUFFICIENT_ZONE_SCOPE` remedy for an attach step 21 no longer
  performs, and steps 21/27 still carried literal, runnable production deploy commands inside numbered
  gate steps. **Fixed:** the ERE is now committed ONCE as a pattern file
  (`.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`, one alternative per line — `grep -icEf` ORs them, which also means the file can
  freely contain literal single quotes with no shell-escaping limit), invoked identically everywhere via
  `-f`; alternatives added for a quoted `delete` token, a two-token tokenized `delete`, and a bare
  `\brun\s+deploy(:preview)?\b`; the exception set is named ONCE in FIX-GATE06-3 and includes all four
  files; `capture-circulating-baseline.sh` must print `0`; the positive control for `edge-007-cutover.test.mjs`
  is now checked by `grep -n` AT LINE 89 SPECIFICALLY; step 16's stale remedy is deleted; steps 21 and 27
  no longer contain a runnable deploy command, only historical prose.
- **R2 (REDs, 4 fixes):** (1) `platform-mcp-call.mjs`'s `die()` is `process.exit(1)`, which skips any
  enclosing `finally` — a REAL defect, not a RED-method gap: any MCP failure between share and unshare
  in `--fetch-live` mode leaves the throwaway PUBLIC regardless of RED/GREEN. **Fixed:** AC-9 now
  specifies a `throwOnError` mode for the shared helper, used throughout `--fetch-live`, with a new
  forced-failure TC. (2) The attribution assertion `toContain('x-holocron-cache: ')` also matches the
  driver's own `x-holocron-cache: ABSENT` line — never discriminating. **Fixed:** the assertion is now a
  regex matching ONLY `HIT`/`MISS`, checked (along with the actual fetched URL) before `run.status`. (3)
  `GATE06_LIVE_FETCH_BASE`'s default was stated two contradictory ways. **Fixed:** its ONLY default is
  `shareUrl`'s own origin; `VERIFY_ORIGIN_URL` keeps its pre-existing, separate role (the section-2
  Access-probe gate MCP-005 already shipped) and is never a fallback for the new variable. (4) The local
  D5 REDs (below) now explicitly prefix `VERIFY_ORIGIN_URL=http://127.0.0.1:4111 HOLO_KEY_MCP=e2e-revoke-mcp-key`.
- **R3 (checker reproducibility):** the reviewer corrected their OWN cycle-2 framing: 7 of the 17
  `SUPERSEDE_UNDECLARED` findings are real — files that already existed at SPRINT.md's own
  `planned_from_source_sha` and were modified without declaring `supersedes`. **Fixed:** the
  reconstruction script now implements the PLANNING-COMMIT RULE — it auto-infers `supersedes` only for
  paths ABSENT at `planned_from_source_sha` (nothing to have declared a collision with); paths PRESENT
  there must be declared explicitly, or the finding correctly fires. The 7 real ones are now declared in
  their owning tasks (EDGE-005 ×4, MCP-004, PLAT-014, READ06-003) — see "Checker output" below for the
  real `ok: true` result.
- **R4 (identity):** the prose fingerprint was referenced but never recorded; the "automatic, no code
  change" figure claim contradicted a pinned constant; step 17 pointed at the wrong (`null`) token; step
  23's incumbent-reachability claim had no runnable command or assertion. **Fixed:** the exact excerpt
  is captured below (D2) from a real read-only GET this cycle; the SPRINT.md gate sentence and step 22
  now say plainly that re-pinning is a deliberate follow-up, not automatic; step 17 now cross-references
  `identityToken` by name; step 23 gained a runnable `curl` line and AC-6 gained a second assertion.
- **R5 (self-containedness):** FIX-GATE06-3 had replaced five ACs' full specifications with "unchanged
  from cycle 2," for files that had never existed under any cycle — an implementer would have had to dig
  through a rejected historical commit. AC-2's verify line accepted an exit code `run_flow.py` can never
  grade green. **Fixed:** every AC (1, 3, 4, 5, 6, 7, 8, 9, 10) now carries its own full GIVEN/WHEN/THEN,
  env defaults, RED method, governed-check command, and `run_flow.py` gate, restated in full — no
  "unchanged" cross-references to a prior cycle anywhere. AC-2's test now ALWAYS exits 0, classifying the
  accepted halt itself. AC-9/AC-10 now state their own `HOLO_KEY_MCP`/tailnet prerequisites explicitly
  rather than only under AC-2.
- **R6 (runner prep):** step 1's `DATABASE_URL` export came AFTER the provisioning pre-step, so the
  pre-step itself ran through the ambient value D3 exists to defeat; step 2's expected wrangler output
  line did not match real wrangler 4.127.1 output; step 18's subshell read as if the curls ran after it
  closed. **Fixed:** `DATABASE_URL` is now inline on the SAME command as the provisioning pre-step; step
  2 expects the REAL row `env.ORIGIN_BASE_URL ("http://127.0.0.1:4111")` and names Terminal A's exact
  listening line (`Listening on :4111`); step 18's two curls are now literally inside the subshell's
  parens.
- **One more item (operator directive, not from the review):** steps 1-2 seed the SHARED
  `holocron_nonprod` database, which `pnpm seed:e2e --reset` currently truncates almost entirely —
  wiping other PRDs' tables (this happened for real on 2026-09-12 to a concurrent Fulcrum gate).
  FIX-GATE06-5 (a separate task in this same sprint) scopes the reset; until its own guard test lands on
  `main`, a gate replay must not run `seed:e2e --reset` against the shared database. A new PRE-REQUISITE
  paragraph, before step 1, states this check explicitly.

## Cycle 4 → Cycle 5: four small blockers, plus recommended fixes

`cycle-4.verdict.json` closed R3 and R6 outright. R1, R2, R4, and R5 each left one small blocker; the
reviewer had already verified the fix direction for each.

- **R1 (TC-ZERO false positive + stale counts):** line 1 of `tools/tc-zero.ere` had no end boundary, so
  it ALSO matched the legitimate read-only `wrangler deployments list` (needed by AC-8's
  `gate06-rollback-and-deployments.test.mjs`) — a correct implementation would have failed its own
  TC-ZERO check. **Fixed:** added `([^[:alnum:]_-]|$)` after the alternation; added a new alternative for
  a bare `pnpm ... deploy(:preview)?` string with no `run` keyword. **Correction (cycle 6):** cycle 5's
  own draft mischaracterized this as fixing a "transposed" cycle-4 count. The cycle-4 counts (edge-006
  `7`, edge-007 full-file `6`) were correct FOR THE CYCLE-4 PATTERN — nothing was ever swapped. The
  counts changed BECAUSE the pattern changed: the new end boundary removed edge-006's one false-positive
  match on `wrangler deployments list` (7 → 6), and the new pnpm-without-`run` alternative added one new
  match inside edge-007 (6 → 7). The counts recorded now (`6`/`7`) are correct for the CURRENT pattern;
  see "Checker output" below for the re-verified values. The cycle-3 inline-`grep -E` block above
  is now explicitly marked SUPERSEDED rather than silently left to look current. Two stale "spawned by"
  claims in FIX-GATE06-3.md were also corrected: `gate06-worker-attribution.test.mjs` PINS its identity
  constants and does not spawn `capture-circulating-baseline.sh`; `mint-e2e-share-link.mjs` never invokes
  the revoke driver (`mcp-005-share-link-drivers.test.mjs` is the actual spawner of both drivers, for
  different ACs). One literal `run_flow.py --sprint-dir .` example was corrected to the real
  repo-root-relative sprint path.
- **R2 (MCP-005 assertion still under-specified):** AC-9 point 5 named the cache-status regex but never
  pinned the live-GET assertion to anything other than "the actual fetched URL," and never stated the
  full assertion order or what happens if the `finally`'s own unshare call fails. **Fixed:** the live-GET
  assertion is now pinned to `expectedBase = GATE06_LIVE_FETCH_BASE ?? "https://docs.holocrnlib.com"`
  (computed independently by the test, not trusted from the driver's own print), the assertion order is
  now stated exactly (live GET line, throwaway title, HIT|MISS regex, unshare-or-CLEANUP-FAILED line,
  `run.status` last), and the `finally` is now specified to catch a THROWN unshare failure and print
  `CLEANUP FAILED: throwawayId=<id> ...` naming the real id, without masking the original failure's exit
  code.
- **R4 (SPRINT.md placeholders):** gate steps 20 and 24 still carried undefined `<gateToken>`/
  `<subdomain>` placeholders left over from an earlier draft. **Fixed:** replaced with the real pinned
  constants (`identityToken` = `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, subdomain = `justin-d51`);
  step 24 now names `/d/..%2f..%2fetc` as the zone-edge-blocked `400` shape and lists
  `<identityToken>%2f%2e%2e%2f` among the Worker-answered `404`s, matching `token-matrix-live.spec.ts`'s
  real behavior.
- **R5 (relative-path drift):** a handful of TC-ZERO/`run_flow.py` command examples across
  FIX-GATE06-3.md, FIX-GATE06-4.md, and this document used a bare `tools/tc-zero.ere` (correct only when
  already inside the sprint directory) instead of the full repo-root-relative path. **Fixed:** every
  occurrence now reads
  `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere`.
- **Recommended (all taken, per operator instruction to avoid a cycle 6):** FIX-GATE06-4's AC-1 and AC-2
  gained their own GIVEN/WHEN/THEN and RED-capture TC (previously loose cross-references to cycle-2
  prose); AC-3's expected canonical href is now pinned to the literal `https://docs.holocrnlib.com/d/<token>`
  public origin string rather than built from `${LIVE_ORIGIN}`, so a non-default `LIVE_ORIGIN` override
  cannot make a reflected host look canonically correct; a remaining stale "spawned by
  gate06-worker-attribution" clause was checked for and removed in FIX-GATE06-4.md as well.

## Cycle 5 → Cycle 6: a real production-safety hole in AC-9's own test design

`cycle-5.verdict.json` passed R1, R3, R4, R5, and R6 outright (R1 and R5 each left a tiny non-blocking
wording issue, both fixed below). R2 failed on a genuine bug the reviewer caught by testing the regex
against real driver output with `node`, not by inspection alone.

**The hole.** Cycle 5's assertion 4 was `/unshare(d|_document)? .*throwawayId|CLEANUP FAILED.*throwawayId/i`
— written to match "the unshare confirmation OR the CLEANUP FAILED remedy, naming the real
`throwawayId`." But it matches the LITERAL WORD `throwawayId`, and the driver's real success line
(`tools/call unshare_document via POST /mcp -> {"documentId":"<uuid>","isPublic":false}`,
`mint-e2e-share-link.mjs:471-473`) never contains that word — only the `CLEANUP FAILED` remedy line
cycle 5's own spec prescribed does: its planned print (`CLEANUP FAILED: throwawayId=<id> — manually
unshare via ...`) carries the label `throwawayId` literally. Verified with `node`: the regex is FALSE
on a real successful unshare line and TRUE on the reviewer's probe string
`CLEANUP FAILED: throwawayId=<id>`. As written, a successful GREEN run FAILS assertion 4, and only a
cleanup failure satisfies it.

**Why that is a safety hole, not just a broken test.** AC-9 point 3 (cycle 5) said the `finally`'s
unshare failure "re-throws nothing further (the driver still exits non-zero from the ORIGINAL
failure)." On a run where the live fetch SUCCEEDED but the unshare FAILED, there is no original
failure — nothing else in the driver set a non-zero exit code. So that run: prints the live-GET success
lines, prints `CLEANUP FAILED`, and exits `0`. `run_flow.py` would grade the locked step-25 flow PASS
while a throwaway document stays PUBLIC in production. This directly contradicts the task's own AC-9
verify line ("stdout contains no `CLEANUP FAILED`") and TC-9a.

**Fixed, exactly per the reviewer's four-part remedy:**
1. **Driver exit code (AC-9 point 3):** the `finally`'s own cleanup call and confirmation-shape check are
   now wrapped in a LOCAL `try`/`catch` that never calls `die()` directly (a `die()` mid-`finally` would
   itself skip whatever else the `finally` still needs to do) — it sets a `cleanupFailed` boolean
   instead. After the `try`/`finally` completes, `if (liveError) die(liveError)` still runs first
   (unchanged), but THEN, regardless of `liveError`, `if (cleanupFailed) { process.exitCode = 1; ... }`
   — and the driver never prints `mint-e2e-share-link --fetch-live: PASS` in that branch. This is the
   actual fix for the hole: cleanup failure now ALWAYS exits non-zero, live-fetch outcome notwithstanding.
2. **GREEN assertions (AC-9 point 5):** assertion 4 is now TWO checks — the driver's REAL unshare
   confirmation line (built from a PARSED `throwawayId`, matched with `.toMatch(...)`) AND
   `expect(out).not.toContain('CLEANUP FAILED')`. The either/or form survives only in TC-9c's
   forced-share-failure run, where either outcome is genuinely possible; the new TC-9d asserts the plain
   `CLEANUP FAILED` line outright (its unshare call is corrupted, so the confirmation line cannot
   appear) — neither form ever appears in the GREEN path.
3. **Parsed, not literal, values:** the test now parses `shareUrl` from the driver's `shareUrl: ` line
   and `throwawayId` from the `store_document` confirmation line, and builds every id-matching regex
   from those PARSED values — never from the literal text `throwawayId`, which was cycle 5's actual bug.
4. **Assertion 2 (title):** changed to `toContain('live body carries the throwaway title -> yes')` — the
   driver's own literal print, emitted ONLY once the live GET's body is confirmed. Cycle 5's
   `toContain(throwawayTitle)` was also wrong for a second reason the reviewer named: the driver prints
   `throwawayTitle` in the EARLIER `store_document` line regardless of whether the live fetch ever ran,
   so it never actually proved the live GET resolved the throwaway.

**New TC-9d** forces ONLY the cleanup call to fail, after a fully successful live fetch, and asserts the
driver exits non-zero, prints `CLEANUP FAILED` naming the real id, and never prints `--fetch-live: PASS`
— this is the regression test that makes the exact hole the reviewer found impossible to reintroduce
silently.

- **R1 (non-blocking, taken anyway):** removed a stale parenthetical in FIX-GATE06-3.md (:86) that
  suggested the TC-ZERO command also works "from the sprint's own directory" directly under a
  repo-root-relative path. Corrected this document's own framing: cycle 4's counts (edge-006 `7`,
  edge-007 full-file `6`) were never "transposed" — they were correct FOR CYCLE 4's PATTERN. The counts
  changed to `6`/`7` because the PATTERN changed between cycles (the new end boundary removed one of
  edge-006's matches; the new pnpm alternative added one to edge-007), not because anything was swapped.
- **R5 (non-blocking, taken anyway):** aligned the EDGE-008 two-outcome RED recorded in this document's
  D5 table with FIX-GATE06-4 AC-1's own RED (`GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev`,
  not `https://origin-docs.holocrnlib.com` — one locked flow should carry one documented RED); reworded
  FIX-GATE06-4 AC-1's GIVEN from "the fifth, valid-revoked" to "the scenario's valid-revoked row" (the
  live matrix has four reachable rows out of the scenario's six, not five).

## D2 — figures clause (amended, tightened R4, fingerprint captured cycle 4)

The gate sentence, and gate steps 17 and 22, apply the figures requirement only when the chosen
identity token's document carries figures. Production today carries 28 circulating tokens and 0
figure-bearing documents. The figure-RENDERING PATH is proven, unconditionally, on the seeded legacy
fixture at gate step 3. PRODUCTION IDENTITY on `identityToken` (the pinned constant
`mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, title "The Factory as One Harness Runtime — Wrapping the
DeepSeek Harness into a Governed Software Factory") is proven at gate step 22 by THREE facts together —
title, a prose-fingerprint excerpt, and the `x-holocron-cache` attribution header — never title alone.

**The prose fingerprint, captured this cycle by ONE real read-only GET** of
`https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` (verified present, twice, in
the raw served HTML — `grep -c` returned `2`):

```
Ship Commander is a software factory: a machine that turns intent into landed code
```

Figure-count identity is asserted only when the pinned baseline record for this token shows
`figures >= 1` (today `0`, honestly). `NO_FIGURE_BEARING_SHARED_DOCUMENT` is recorded as an OBSERVED
CORPUS FACT, never silently bypassed, never substituted with a seeded fixture. **This is a pinned
CONSTANT, not an automatic proof** — it will not become figure-loaded the moment some unrelated
production document gains a figure; re-pinning `identityToken` (a new GET, a new recorded title and
fingerprint) is a deliberate, explicit follow-up whenever that is worth doing, never a side effect of
this gate.

## D3 — runner prep (unchanged rationale; steps rewritten, see R6)

Gate steps 1-2 export `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` explicitly and now
split the origin/Worker/sweep across three terminals with explicit local bindings, closing both
GATE-RESULTS.md's ambient-env cause AND cycle 2's gitignored-`.dev.vars` dependency.

## D4 — red_proof fields (unchanged)

Every locked flow's `red_proof` points at a real `run_flow.py --expect red` capture path, never prose.

## D5 — honest RED per flow (cycle 4: fixes R2's remaining gaps, prefixes the 3 local REDs)

| Flow | RED method |
|---|---|
| `EDGE-PROD/cloudflare-account-is-pinned` | Export `CLOUDFLARE_API_TOKEN=deliberately-invalid-token`. `wrangler whoami` cannot authenticate; the account-id assertion fails on a real auth rejection. |
| `EDGE-PROD/production-corpus-baseline-is-recorded` | Export `HOLO_KEY_MCP=deliberately-invalid-key`. A real `HTTP 401` before any candidate is read — distinguished explicitly from the accepted `NO_FIGURE_BEARING_SHARED_DOCUMENT` exit. |
| `EDGE-PROD/access-policy-accepts-the-service-token` | Export `CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty`. Credentialed request now also 403s. |
| `EDGE-PROD/secrets-are-attached` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. `wrangler secret list` reports "Worker not found." |
| `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` | Export `GATE06_GATE_URL_BASE=https://holocron-docs-reader.justin-d51.workers.dev` — VERIFIED LIVE: real `200`, the real recorded title, ZERO `x-holocron-cache`. Fails the ATTRIBUTION assertion specifically. |
| `EDGE-PROD/preview-address-answers-nothing-publicly` | Export `GATE06_PREVIEW_URL=https://docs.holocrnlib.com`. A real, currently-live host; fails the connection-failure-or-404 assertion on a real 200. |
| `EDGE-PROD/rollback-lever-is-armed` | Copy `packages/docs-reader/wrangler.jsonc` to a TEMP file OUTSIDE the tree, delete its routes line in the copy, point `GATE06_INCUMBENT_CONFIG_PATH` at the copy (count `0`), then `git diff --exit-code packages/docs-reader/wrangler.jsonc` (exit 0) proving the committed file is untouched. The ONE flow where a copy is sanctioned. |
| `EDGE-PROD/deployment-histories-are-intact` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. Deployments list reports empty/error. |
| `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` | **(cycle 4, R2 fixes 1-3)** Export `GATE06_LIVE_FETCH_BASE=https://holocron-docs-reader.justin-d51.workers.dev` WITH VALID credentials. A real mint+share succeed over the tailnet; the live fetch against the incumbent returns real `200` with the throwaway title (the `live GET <url> -> 200` assertion PASSES, proving the mint genuinely worked) but the cache-status regex `/x-holocron-cache: (HIT|MISS)/` FAILS against the real `x-holocron-cache: ABSENT` — the reordered, now-discriminating attribution check. Cycle 3's version of this RED only ever reached MCP-005's own pre-existing Access-preflight halt (`TC-9`), never the attribution claim it named. |
| `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` | Export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` (the real, permanently-404 preview address — **aligned cycle 6, R5 non-blocking, to match FIX-GATE06-4 AC-1's own documented RED; one locked flow, one RED**). Every reachable case's body carries neither `BASELINE_TITLE` nor the withdrawn-copy pattern, so every case classifies `neither` and diverges from its `expectedOutcome`. |
| `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | Export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com` (spelled out at the cycle-6 handoff, FIX-GATE06-AMEND-1, to match FIX-GATE06-4 AC-2's own documented RED — this row previously inherited the two-outcome row's export, whose value cycle 6's R5 edit changed to workers.dev). `rawGetLive`'s host now derives from `LIVE_ORIGIN`, so this changes real requests; the hostile-path sweep's expected shapes fail against the real 403. |
| `READ06-CANON/canonical-string-is-stable-on-the-live-zone` | Export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev`. The UNSPOOFED request's own "exactly one canonical element present" assertion fails on a real absence (0 elements) — checked FIRST, so this cannot pass vacuously. |
| `EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs` | Export `HOLO_KEY_MCP=deliberately-invalid-key`. The enumeration 401s. |
| `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite` | On a PRIVATE local stack seeded with `pnpm seed:e2e --reset`, revoke ONE of the twelve circulating tokens via the local MCP driver: `VERIFY_ORIGIN_URL=http://127.0.0.1:4111 HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id <id> --token <token>` (**cycle 4: env prefix added — the driver's own `VERIFY_ORIGIN_URL` fallback has no loopback guard, so pinning it explicitly is required, not merely safe-by-luck**). Re-run the identical `run_cmd`: it fails on "expected 12 statuses of 200" (11×200 + 1×404). Reseed (`pnpm seed:e2e --reset`) immediately after capturing the RED. |
| `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` | Same local stack and env prefix: revoke the matrix's valid-public token via the local MCP driver. Re-run: fails on the valid-public case's own `200` expectation. Reseed immediately after. |
| `journeys/j-cold-forward` | Same local stack and env prefix: pre-revoke `share-e2e-long` via the local MCP driver BEFORE playing the journey. Re-run: the journey's own step-1/pre-revocation `200` assertion (asserted before step 10 attempts its own real revoke) fails against the already-revoked document — verified against the real spec source, `j-cold-forward.spec.ts:899-900`. The journey's own teardown (FIX-GATE06-2's self-restore, `j-cold-forward.spec.ts:1019`, landed) restores the corpus — no manual reseed needed for this one. |

> **Cycle-6 handoff note (FIX-GATE06-AMEND-1):** the holdout row's export is spelled out above (`GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`) to resolve the anaphora the cycle-6 R5 edit created, per the GATE06-AMEND cycle-6 handoff's scope_impact item 1 (reviewer LOW item 1); the Handoff JSON's two quotations of the removed wording were likewise reworded to descriptive prose so AC-1's file-wide grep reads zero.

**Never accepted as RED for any of the above:** a down server, an unset `CLOUDFLARE_EDGE_IT`/
`PLATFORM_IT` flag (a SKIP, not a failure), a missing test file, a hand-edited copy of a committed file
(except the one named, scoped exception above), a technique that mutates global credentials or
Cloudflare infrastructure, or a RED against the PRODUCTION database for any of the three local flows.

## Checker output (verbatim, cycle 4, reproducible, ok: true)

The reconstruction script is COMMITTED at
`.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/reconstruct-task-plan.py`
and now implements the PLANNING-COMMIT RULE (R3): it auto-infers `supersedes` ONLY for a write_allowed
path ABSENT at SPRINT.md's own `planned_from_source_sha` (`7a2437d745c143f918a3af5b4b266abfe22fa130`,
checked via `git cat-file -e <sha>:<path>`, printing every inferred path to stderr); a path PRESENT
there must be declared explicitly in the task's own `REQUIREMENT-CONTRACT`, or the finding correctly
fires. Reproduce with:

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
  "ok": true,
  "stats": {"task_flows": 15, "owned_task_flows": 15, "journey_flows": 1, "owned_journey_flows": 1, "blocked_flows": 0},
  "findings": []
}
```

**Cycle 3's own re-review confirmed 7 of the 17 findings were REAL** (SPRINT.md's own
`planned_from_source_sha` predates ALL of sprint 06's own landings, so most of the 17 were legitimately
new-file noise — but 4 EDGE-005 sprint-04 spec files, `tests/unit/public-share-mcp-tools.test.ts`
(MCP-004), `packages/platform/src/cli/__tests__/seed-e2e.test.ts` (PLAT-014), and
`packages/web/e2e/j-cold-forward.spec.ts` (READ06-003) all PRE-EXISTED at that sha and were modified by
their owning tasks without a `supersedes` declaration). Verified independently, per-path, via
`git cat-file -e` against the pinned sha:

```
PRE-EXISTED (7, now declared): packages/web/e2e/sprint-04/{opengraph-metadata,unfurl-head,og-card-variants,opengraph-image-route}.spec.ts (EDGE-005)
                                tests/unit/public-share-mcp-tools.test.ts (MCP-004)
                                packages/platform/src/cli/__tests__/seed-e2e.test.ts (PLAT-014)
                                packages/web/e2e/j-cold-forward.spec.ts (READ06-003)
created-by-landing (10, auto-inferred): every other write_allowed path across EDGE-006/007/008, MCP-005,
                                PLAT-015, READ06-001/002/003, plus every FIX-GATE06-3/4 file
```

All 7 are now declared in their owning task's own `REQUIREMENT-CONTRACT` `supersedes` field (a
one-line, no-behavior-change addition; each file also gained a short "Correction (GATE06-AMEND cycle
4)" note at the end recording why, matching this project's own convention for post-hoc task-file
corrections). With those 7 declared and the 10 auto-inferred, the checker reports `ok: true` with ZERO
findings of any kind — `FLOW_PROOF_UNOWNED`, `RED_PROOF_NOT_CAPTURE`, `SURFACE_POLICY_VACUOUS`,
`COLDBOOT_POLICY_VACUOUS`, `TEST_PATH_OUTSIDE_SPRINT_LANE`, `BROAD_PROOF_COMMAND`,
`SUPERSEDE_UNDECLARED`, `GATE_STEP_UNBOUND`, `GATE_STEP_UNKNOWN` — none remain, waived or otherwise.

`human-flows.json`'s 16 flows: zero duplicate ids, zero whitespace in any id or `red_proof`, every
`red_proof` contains `/` and ends in `.red`, and all 27 gate steps are bound to at least one flow —
re-verified this cycle with the same inline `python3 -c` check prior cycles used.

**TC-ZERO positive controls, re-verified in cycle 5 with the committed `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere` pattern
file** (`grep -icEf .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/tools/tc-zero.ere <file>`, and `grep -nEf` for the line-89 control). Cycle 5
added an end boundary to line 1 (fixes a false positive on `wrangler deployments list` and other
read-only `wrangler ... list`/`whoami` verbs) and a new alternative for a bare `pnpm ... deploy(:preview)?`
string with no `run` keyword; the counts below are freshly re-run against that fixed pattern file. **Correction
(cycle 6):** these counts differ from cycle 4's (edge-006 `7`→`6`, edge-007 full-file `6`→`7`) not
because anything was transposed, but because the pattern itself changed — the new end boundary removed
one of edge-006's matches, and the new pnpm-without-`run` alternative added one to edge-007:

```
edge-006-provisioning.test.mjs           -> 6
edge-007-cutover.test.mjs (full file)    -> 7   (includes line 89's INCUMBENT_ROLLBACK string)
edge-007-cutover.test.mjs (line 89 only) -> MATCHED (grep -n confirms line 89 specifically)
token-matrix-live.spec.ts                -> 0
lib/platform-mcp-call.mjs                -> 0
capture-circulating-baseline.sh          -> 0
mcp-005-share-link-drivers.test.mjs      -> 6   (named exception)
mint-e2e-share-link.mjs                  -> 21  (named exception)
revoke-e2e-shared-document.mjs           -> 6   (named exception, loopback-only)
sprint-05/revoke-e2e-shared-document.test.mjs -> 2   (named exception)
negative controls (wrangler deployments list / secret list / whoami / versions list,
  in string, template-literal, and tokenized-array forms) -> 0/0 matched (false positive fixed)
synthetic 21-line mutator (direct string, tokenized array,
  quoted bare token incl. single quotes, run-deploy string form,
  bare pnpm-deploy-without-run string form, all 4 MCP tool names) -> 21/21 caught
```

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

## Handoff

```json
{
  "task": "GATE06-AMEND",
  "commit_sha": "3c18a1edfa24fe8a5136009904505b3420837bd6",
  "done": "Cycle-6 remediation landed at 3c18a1ed (merged to main as 898c0cc4) across exactly three spec files: FIX-GATE06-3.md now binds AC-9 to the exit-code contract (finally-local try/catch with cleanupFailed and process.exitCode=1, no die() mid-finally, no PASS print on cleanup failure), the parsed-value assertion contract (shareUrl from the driver's :342 line, throwawayId from the :278-280 store_document line), the two-check assertion 4 (real unshare confirmation regex built from the parsed id, plus not.toContain('CLEANUP FAILED')), assertion 2 pinned to the driver's 'live body carries the throwaway title -> yes' print (:441), and the new TC-9d forced-unshare-failure test with its TEST CRITERIA row; FIX-GATE06-4.md rewords AC-1's GIVEN to four-reachable-of-six; GATE06-AMENDMENT.md gains the 'Cycle 5 -> Cycle 6' section, the R1 counts-changed-with-the-pattern correction, and the R5 D5 EDGE-008 RED alignment to https://holocron-web.justin-d51.workers.dev. Reviewer cycle 6 verdict: APPROVED, R1-R7 satisfied, 0 stubs, three LOW non-blocking wording items recorded below.",
  "deviations": [],
  "concerns": [
    "The assertion-4 example regex in FIX-GATE06-3.md:386 assumes documentId-before-isPublic key order in the driver's JSON.stringify serialization, which matches today's observed wire order but would silently break if the MCP server ever reorders keys — the implementer should normalize or match order-insensitively (reviewer LOW item 3).",
    "Cycle-6 R4 (live curl probes of steps 20/24) and R6 held by textual regression only, since SPRINT.md was untouched — the live evidence is from cycle 5 and will only be re-exercised when the FIX tasks run their real RED/GREEN captures."
  ],
  "findings": [
    "GATE06-AMENDMENT.md:472 — the D5 holdout row still inherited its export from the row above, but the cycle-6 R5 fix flipped that row to the workers.dev origin, so the anaphora now points at the wrong export while FIX-GATE06-4 AC-2's own RED (:126) and the row's 'fail against the real 403' failure mode say origin-docs (reviewer LOW item 1; one-line fix is to spell out GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com in that row).",
    "GATE06-AMENDMENT.md:330-338 — the cycle-5 R2 remedy narrative still lists the superseded assertion order ('unshare-or-CLEANUP-FAILED line') and the deleted 'without masking the original failure's exit code' rationale with no superseded marker in place; the correction exists only ~20 lines later in the cycle-6 section, so a linear first-time reader meets the stale contract first (reviewer LOW item 2).",
    "None of the eight gate06-*.test.mjs files, canonical-origin-live.spec.ts, or the mint-e2e-share-link.mjs restructuring exist yet — this task amended the plans only, so every assertion contract verified this cycle (including the exit-code fix and TC-9d) is still unimplemented surface owned by FIX-GATE06-3/FIX-GATE06-4."
  ],
  "scope_impact": [
    {"target": "GATE:EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception", "found": "Its D5 red_proof row inherits the two-outcome row's export by anaphora, and that row's value changed to workers.dev this cycle (GATE06-AMENDMENT.md:472)", "change": "Spell out GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com in that row so the holdout flow carries its own documented RED matching FIX-GATE06-4 AC-2:126"},
    {"target": "FIX-GATE06-3", "found": "AC-9 grew from seven to eight points with a driver exit-code change, a parsed-value test contract, and a second debug override (GATE06_FORCE_UNSHARE_FAILURE) plus TC-9d", "change": "No plan change needed — but its implementer must build the finally rewrite, both forced-failure runs, and the stdout-parsing assertions exactly as specified, and should make the assertion-4 id/isPublic match key-order-insensitive"},
    {"target": "ROADMAP", "found": "All three FIX-GATE06-3/4/5 tasks and their test files remain unimplemented; the amendment expanded FIX-GATE06-3's implementation surface beyond what pre-cycle-5 tracking recorded", "change": "Account for the added TC-9d forced-failure run and the driver restructuring when scheduling FIX-GATE06-3, and re-run the cycle-5 live probes (R4/R6) as part of its real RED/GREEN capture rather than treating cycle-6's textual regression as live evidence"}
  ],
  "feedback": [
    "The cycle-5 blocker was only found because the reviewer node-tested the spec'd regex against the real driver's printed lines — keep that probe-the-spec-against-the-real-output practice for every future assertion written into a locked flow.",
    "The uncommitted cycle-6 draft I inherited contained unedited stream-of-consciousness prose ('— wait, even that interpolates the value, not the word') plus a wrong line ref, a stale point count, and a missing table row, so future remediation cycles should re-read their own drafted prose end-to-end before commit rather than trusting the diff's completeness."
  ]
}
```
