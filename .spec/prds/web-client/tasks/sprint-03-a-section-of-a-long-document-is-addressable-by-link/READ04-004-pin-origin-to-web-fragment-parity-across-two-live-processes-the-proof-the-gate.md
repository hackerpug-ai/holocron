# READ04-004: Pin origin-to-web fragment parity across two live processes — the proof the gate document cannot give

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FEATURE · **Points:** 3 · **Wave:** D
> **Status:** ✅ Completed
> **Commit:** 1b2a11b960fd18e88ffcd757f3302fd7c1465bf9 · **Priority:** P0
> **Proposed By:** `nextjs-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Make risk 48 impossible to reintroduce by asserting, across the two processes that will be cut over against each other at Sprint 06, that a heading fragment minted by the origin resolves to the same heading when the web renderer serves the same document.

**Success state.** On `share-e2e-plain`, the ordered `h2`-`h6` id lists scraped from the running origin and the built Worker are identical over at least 22 headings; every id on both surfaces is non-empty and unchanged by `encodeURIComponent`; every in-body `a[href^='#']` fragment on both surfaces is a member of that surface's heading-id set over a non-empty collected set; the `share-e2e-long` control yields two identical 14-entry lists; and a recorded RED run against the pre-port Worker shows the failing diff.


## Critical constraints

**MUST**
- Be RED against a Worker built from the commit immediately BEFORE READ04-001, with PLAT-008's corpus already seeded, and record the failing id diff at `.tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/READ04-004-parity.red.log`. Procedure: `git worktree add` at that SHA, `pnpm --filter @holocron/web build:worker`, `dev:worker`, run this spec. If it is green before the port lands, the corpus is too weak and the pin is decorative.
- Fetch the origin with `Accept: text/html` so it takes the `articleHtml()` branch — the exact markup `packages/docs-reader` serves on docs.holocrnlib.com today, whose ids every circulating anchor was minted from.
- Fetch the web side from the BUILT Worker via `build:worker` + `dev:worker`, never `next dev` and never a React test renderer.
- Assert SET EQUALITY IN DOCUMENT ORDER — `JSON.stringify(a) === JSON.stringify(b)` — not 'both non-empty', not a sampled diff.

**NEVER**
- Never target a new `share-e2e-anchors` token. `.spec/e2e-policy/surface.json`'s `require_any` demands `page\.goto\([^)]*/d/share-e2e-` or the `request.get` equivalent; the corpus lives in the EXISTING document 11 at `/d/share-e2e-plain`, which matches natively and needs no governed-policy amendment.
- Never assert against a dedupe suffix — that convention is out of scope this sprint.
- Never write to any `documents` row; both surfaces read the same seeded body.
- Never use `test.skip`, `test.fail` or `test.fixme` to soften a divergence; they are banned patterns in the governed surface policy.

**STRICTLY**
- Only `packages/web/e2e/heading-slug-parity.spec.ts` may be created or modified.

## Acceptance criteria

_This task carries no acceptance criteria. It owns no locked flow's spec and has no pure zero-I/O subject, so its behavioural proof is concentrated in the flow-owning task (see SPRINT.md, 'Proof concentration'). Its assertions live below as test criteria, and in its own spec file and human gate steps._

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The ordered h2-h6 id lists scraped from the running origin and the built Worker for share-e2e-plain are identical. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 origin and worker heading ids are identical in document order"` |
| TC-2 | At least 22 heading ids are compared, so the corpus is large enough for the pin to bite. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 origin and worker heading ids are identical in document order"` |
| TC-3 | Zero ids on either surface are empty and zero are altered by encodeURIComponent. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 every id is non-empty and url-safe on both surfaces"` |
| TC-4 | Zero in-body a[href^='#'] fragments on either surface fall outside that surface's heading-id set, over a non-empty collected set. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 in-body fragments are heading-set members on both surfaces"` |
| TC-5 | The share-e2e-long control yields two identical 14-entry lists containing latency-under-batch-load at index 2. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 the gate document is the passing control"` |
| TC-6 | A RED run of this spec against a Worker built from the commit preceding READ04-001 is recorded, with the failing id diff captured to the red_proof path. | AC-1 | `git worktree add ../holocron-red $(git rev-parse READ04-001^) && pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker & sleep 20 && pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 origin and worker heading ids are identical in document order" 2>&1 | tee .tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/READ04-004-parity.red.log` |
| TC-7 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN both processes live against the same seeded database, document 11 carrying PLAT-008's character-class divergence corpus WHEN the ordered `h2`-`h6` `id` list is scraped from the origin's `div.content` and from the Worker's `.typeset` for `share-e2e-plain` and the two arrays are compared THEN the arrays are identical element for element — set equality IN DOCUMENT ORDER, not merely the same membership | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 origin and worker heading ids are identical in document order"` |
| TC-8 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same two id lists scraped in AC-1 WHEN each id on BOTH surfaces is tested for emptiness and for `encodeURIComponent(id) === id` THEN zero ids are empty and zero ids are altered by percent-encoding, so no fragment can be mangled in transit between the two renderers | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 every id is non-empty and url-safe on both surfaces"` |
| TC-9 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the corpus carrying at least one in-body `[label](#Fragment)` jump link, which the origin already slugifies at `article.ts:557` WHEN every in-body `a[href^='#']` on each surface — excluding footnote refs and citations — is checked for membership in that surface's own heading-id set, and the two fragment lists are compared to each other THEN zero fragments dead-end on either surface and the two ordered fragment lists are identical | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 in-body fragments are heading-set members on both surfaces"` |
| TC-10 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same two live processes and the seeded `share-e2e-long`, whose 14 headings all slugify identically under BOTH algorithms today WHEN the identical comparison is run against `share-e2e-long` THEN the two 14-entry lists match, and the spec records in its own output that this case passes both before and after the port — so nobody mistakes the passing control for the proof | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004 the gate document is the passing control"` |

## Reading list

- `packages/web/e2e/document-body-golden.spec.ts` (100-130, 240-260, 780-800) — [PRIMARY PATTERN] The house two-endpoint comparison: `ORIGIN_BASE_URL` resolution from `E2E_ORIGIN_URL`, `request.get(origin + '/article/<token>')` with a fail-closed status assertion, and the matching Worker fetch.
- `packages/platform/src/http/article.ts` (440-449, 555-559, 572-586) — The normative side: where the origin mints `<hN id>` for every level, where it slugifies `[label](#Frag)` hrefs, and `slugifyText` itself. The scrape's `h2`-`h6` scope and the in-body fragment check both derive from these three sites.
- `.spec/e2e-policy/surface.json` (1-40) — `require_any` (`request.get(... /d/share-e2e-` satisfies it natively at `share-e2e-plain`), `require_product_target_any` (`.typeset` is the scrape scope), and `banned_patterns` including `test.skip`/`test.fail`.
- `packages/platform/src/db/seed-e2e.ts` (240-275, 985-1050) — How document 11 is composed today (`E2E_HOSTILE_SECTION` appended to the plain body) and why the document count stays 18 — the reason the corpus lands here rather than in a 19th row.
- `brain/docs/kanban/SCENARIO-CONTRACT-V1.md` (whole) — The un-fakeable scenario shape and the divide-by-zero rule; every `must_not_observe` here names the empty-list vacuous pass explicitly.

## Guardrails

**WRITE-ALLOWED**
- packages/web/e2e/heading-slug-parity.spec.ts (NEW)

**WRITE-PROHIBITED**
- packages/web/lib/** and packages/web/components/** — implementation belongs to READ04-001 and READ04-002; if this spec cannot go green, the fix lands there, never here
- packages/platform/** — PLAT-007/008/009 own the origin and the fixtures
- packages/web/e2e/heading-anchor-deep-link.spec.ts — READ04-005 (same wave)
- packages/web/e2e/reading-progress-phone.spec.ts — READ04-006 (same wave)
- .spec/e2e-policy/** — a governed policy amendment is exactly what targeting document 11 avoids
- .spec/scenarios/** — the input the flow set is derived from
- Any file not listed in write_allowed

## Design

**References**
- 10-technical-requirements/08-technical-risks.md risk 48
- trpc-planner's CAP-EDGE-01 restatement: 'A heading fragment minted by the origin renderer resolves to the same heading when the same document is served by the web renderer — proven across both live processes on an adversarial heading corpus.'
- packages/docs-reader/wrangler.jsonc:8 — `docs.holocrnlib.com` as a custom domain today, the hostname `packages/web` inherits at Sprint 06

**Interaction notes.** No user interaction. This is a machine observation of two HTTP surfaces; its human counterpart is the two-curl gate step a stranger runs at a shell and reads as `IDENTICAL`.

**Pattern.** Cross-process contract pin — scrape both live renderers, compare ordered outputs, and carry an explicit passing control alongside the failing one so a reader can tell which assertion is load-bearing.

**Pattern source.** `packages/web/e2e/document-body-golden.spec.ts (origin + Worker in one spec, fail-closed on either status)`

**Anti-pattern.** A unit test on the ported function. `packages/web` has NO vitest project — `vitest.workspace.ts`'s unit-lane include list omits `packages/web/**` and the package has no `test` script — so a unit assertion here would be collected by nothing and silently never run. It would also prove build-time identity while the real risk is deploy-time skew.

## Verification gates

- RED evidence at `.tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/READ04-004-parity.red.log`: the spec fails against a Worker built from the commit before READ04-001, with the id diff visible in the failure output
- One test per AC in packages/web/e2e/heading-slug-parity.spec.ts
- pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep "READ04-004" exits 0
- The control test (AC-4) is annotated in the spec as passing at HEAD, so the passing control is never read as the proof
- pnpm --filter @holocron/web typecheck exits 0
- pnpm --filter @holocron/web lint exits 0
- e2e_surface_check.py --governed against .spec/e2e-policy/surface.json exits 0 for the new spec
- coldboot_check.py --governed against .spec/e2e-policy/coldboot.json exits 0 for the new spec
- git diff --name-only is a subset of guardrails.write_allowed

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ["pin:cross-process-heading-id-parity — the assertion that closes risk 48 and restates CAP-EDGE-01 as 'a heading fragment minted by the origin renderer resolves to the same heading when the same document is served by the web renderer'"]
- **consumes:** ['web.heading-slugs.module (READ04-001)', 'fixture:slug-divergence-corpus@share-e2e-plain (PLAT-008)', 'fixture:gate-heading@share-e2e-long#latency-under-batch-load (PLAT-007)', 'origin:slugifyText-canonical-total-function (PLAT-009)']

**Boundary contracts**
- The spec compares two RUNNING SURFACES, not two source modules. A shared package would guarantee build-time identity; the failure mode here is DEPLOY-TIME SKEW between two separately built, separately deployed processes about to be cut over against each other at Sprint 06. Only a test that queries both live surfaces catches that.
- The origin side needs no new code: `article.ts` already emits `<hN id>` for every level. The spec is a reader of both surfaces and rewrites neither body, per the FIX-SUITE-DB-HYGIENE fixture contract.
- The scrape is scoped to `h2`-`h6` on both sides, and this narrowing is DECLARED rather than silent: the origin renders a body `#` heading as `<h1 id=...>`, while on the web the only `<h1>` is the document TITLE rendered by `PublicReaderScreen` outside `.typeset`. A body-level `h1` is therefore addressable on the origin and not on the web. That gap is real, out of scope this sprint (the corpus uses `##`/`###`/`####`), and is recorded as a stated correction for the roadmap.
- The in-body fragment check excludes GFM footnote refs (`[data-footnote-ref]`) and rendered citations (`[id^="cite-"]`), whose `#user-content-fn-N` targets are minted by remark and matched by `SourceList`, not by the slug algorithm. The exclusion is bounded by a `>= 22` collected-fragment floor so an over-broad filter cannot produce a vacuous pass.
- Scenario topology is `single-node`, declared and not defaulted: the origin (127.0.0.1:4111) and the built Worker (127.0.0.1:8788) are two PROCESSES on one machine over one seeded Postgres. This is a cross-RENDERER parity claim, not a cross-node one. `multi-node` was rejected because it would declare a second node that does not exist and would add no check here; the property it exists to force — no injected foreign state — is already carried by driving BOTH surfaces over real HTTP with fail-closed 200 assertions.
- This task carries ZERO acceptance criteria by ruling, not by omission. Every assertion it had is a live browser or two-process observation, so it can be neither `test_tier: unit` (it needs the built Worker on 8788, and relabelling it would be a lie) nor flow-bound (`flow_coverage_check` requires a flow-bound AC to carry the locked flow's own `test` and `run_cmd`, and one spec has one owner). Behavioural proof is concentrated in no locked flow — the origin-vs-web parity pin is a two-process contract, not one reader's journey; all four assertions stay in `heading-slug-parity.spec.ts` unchanged, including the RED-against-pre-port capture, and a human runs the exact id diff at gate steps 1, 2, 3 and 5 and reads `IDENTICAL`. NOTE for the reviewer: this leaves the task below TASK-TEMPLATE's 4-AC floor — that tension is real and is reported, not papered over.

## Coding standards

- Origin base resolves as `(process.env.E2E_ORIGIN_URL ?? 'http://127.0.0.1:4111').replace(/\/+$/, '')`, matching the three existing specs that do the same
- Both fetches assert status 200 with a message naming the URL, so a dead process fails loudly instead of comparing two empty lists
- The id extraction is one shared helper used for both surfaces, parameterised only by the container selector, so the two sides cannot drift in how they are read
- Every threshold (22 headings, 14 control headings, index 2) is a named constant with a comment naming its source

## Dependencies

- **depends_on:** ['READ04-001', 'PLAT-007', 'PLAT-008', 'PLAT-009']
- **blocks:** —

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "origin-and-worker-live": {
      "description": "BOTH live processes up against the SAME seeded database: the Hono origin on http://127.0.0.1:4111 answering `GET /article/<token>` with `Accept: text/html` (the exact markup the retiring `packages/docs-reader` Worker serves on docs.holocrnlib.com today, so its ids are the fragments every circulating anchor was minted from), and the BUILT vinext Worker on http://127.0.0.1:8788 answering `/d/<token>`",
      "seed_method": "cli",
      "records": [
        "`bun packages/platform/src/index.ts` is listening; `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4111/article/share-e2e-plain` prints `200`",
        "`pnpm --filter @holocron/web build:worker` then `dev:worker`; `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-plain` prints `200`",
        "Both surfaces read the SAME `documents` row — no spec rewrites a body, per the FIX-SUITE-DB-HYGIENE fixture contract"
      ]
    },
    "share-e2e-plain-corpus": {
      "description": "`share-e2e-plain` (seeded document 11) carrying PLAT-008's character-class slug-divergence corpus: for each of `.` `_` `'` `/` `:` `+` `#` `%` `&`, a non-ASCII letter and an emoji, one heading with the character INSIDE a word (diverges today) and one with it adjacent to whitespace (converges today, the negative control), giving at least 22 headings across `##`, `###` and `####`, plus at least one in-body `[label](#Fragment)` jump link — served by the BUILT Worker on http://127.0.0.1:8788 and by the origin on http://127.0.0.1:4111",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` still reports `\"documents\": 18` — the corpus goes into the EXISTING document 11, there is no 19th row",
        "`curl -s http://127.0.0.1:4111/article/share-e2e-plain | grep -c '<h2'` prints at least `22`",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-plain` returns HTTP 200 and still contains the `E2E Hostile Markdown Fixture` section"
      ]
    },
    "share-e2e-long-1440": {
      "description": "`share-e2e-long` (seeded document 18) published at token `share-e2e-long`, title `Edge Inference Cost Curves`, body >= 4,200 words with 0 markdown h1 headings and exactly 14 `##` headings, the third of which reads `Latency under batch load` after PLAT-007's rename, served by the BUILT vinext Worker on http://127.0.0.1:8788 at a 1440x900 chromium viewport with an empty storage state",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`psql \"$DATABASE_URL\" -tAc \"SELECT (SELECT count(*) FROM regexp_matches(content,'^## ','gn')) FROM documents WHERE share_token='share-e2e-long'\"` prints `14`",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Latency under batch load'` prints at least `1`"
      ]
    }
  },
  "requirements": [
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The ordered h2-h6 id lists scraped from the running origin and the built Worker for share-e2e-plain are identical.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 origin and worker heading ids are identical in document order\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "At least 22 heading ids are compared, so the corpus is large enough for the pin to bite.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 origin and worker heading ids are identical in document order\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Zero ids on either surface are empty and zero are altered by encodeURIComponent.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 every id is non-empty and url-safe on both surfaces\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Zero in-body a[href^='#'] fragments on either surface fall outside that surface's heading-id set, over a non-empty collected set.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 in-body fragments are heading-set members on both surfaces\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The share-e2e-long control yields two identical 14-entry lists containing latency-under-batch-load at index 2.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 the gate document is the passing control\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "A RED run of this spec against a Worker built from the commit preceding READ04-001 is recorded, with the failing id diff captured to the red_proof path.",
      "maps_to_ac": "AC-1",
      "verify": "git worktree add ../holocron-red $(git rev-parse READ04-001^) && pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker & sleep 20 && pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 origin and worker heading ids are identical in document order\" 2>&1 | tee .tmp/sprint-03-a-section-of-a-long-document-is-addressable-by-link/e2e-evidence/READ04-004-parity.red.log"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN both processes live against the same seeded database, document 11 carrying PLAT-008's character-class divergence corpus WHEN the ordered `h2`-`h6` `id` list is scraped from the origin's `div.content` and from the Worker's `.typeset` for `share-e2e-plain` and the two arrays are compared THEN the arrays are identical element for element — set equality IN DOCUMENT ORDER, not merely the same membership",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 origin and worker heading ids are identical in document order\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same two id lists scraped in AC-1 WHEN each id on BOTH surfaces is tested for emptiness and for `encodeURIComponent(id) === id` THEN zero ids are empty and zero ids are altered by percent-encoding, so no fragment can be mangled in transit between the two renderers",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 every id is non-empty and url-safe on both surfaces\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the corpus carrying at least one in-body `[label](#Fragment)` jump link, which the origin already slugifies at `article.ts:557` WHEN every in-body `a[href^='#']` on each surface — excluding footnote refs and citations — is checked for membership in that surface's own heading-id set, and the two fragment lists are compared to each other THEN zero fragments dead-end on either surface and the two ordered fragment lists are identical",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 in-body fragments are heading-set members on both surfaces\""
    },
    {
      "id": "TC-10",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same two live processes and the seeded `share-e2e-long`, whose 14 headings all slugify identically under BOTH algorithms today WHEN the identical comparison is run against `share-e2e-long` THEN the two 14-entry lists match, and the spec records in its own output that this case passes both before and after the port — so nobody mistakes the passing control for the proof",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-slug-parity.spec.ts --project=chromium --grep \"READ04-004 the gate document is the passing control\""
    }
  ]
}
-->
