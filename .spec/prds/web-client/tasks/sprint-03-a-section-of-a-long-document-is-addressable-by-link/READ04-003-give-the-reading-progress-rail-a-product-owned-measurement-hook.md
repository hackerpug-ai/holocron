# READ04-003: Give the reading-progress rail a product-owned measurement hook

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FEATURE · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** d83c88a94d0288aef36a3e9e76c8ade49fadf7aa · **Priority:** P1
> **Proposed By:** `nextjs-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** The reading rail becomes measurable by something other than a styling class, so the phone-progress proof binds to a product-owned selector instead of a class a restyle can silently delete.

**Success state.** `[data-reading-progress]` resolves to exactly one element in the built Worker's first server response for `/d/share-e2e-long`; its computed transform `scaleX` moves from <= 0.02 at the top to >= 0.98 at the bottom; removing the attribute at runtime changes no computed style; and the element still carries no `role`, no accessible name and an `aria-hidden` ancestor.


## Critical constraints

**MUST**
- Follow DESIGN-006's landed `data-provenance-band` precedent exactly: a data attribute with NO CSS bound to it, so nothing can style it and nobody can delete it as an unused class
- Keep the fill's scroll-driven animation binding (`animation-timeline: scroll(root block)`) untouched — this task adds a selector, not behaviour

**NEVER**
- Never add a `role`, an `aria-label` or a `progressbar` semantic; the rail is a position indicator, not a control
- Never remove `aria-hidden` from the rail container
- Never gate the rail behind `prefers-reduced-motion` — the component's own doc comment is correct that a position indicator must survive reduced motion
- Never add `"use client"` or a React hook to this file; `verify-public-tree.mjs` allows exactly one client file in the public tree and it is `error.tsx`

**STRICTLY**
- Only `packages/web/components/ReadingProgressRail.tsx` and the new spec may be modified; `globals.css` and `styles/tokens.css` stay untouched, because a CSS edit here would contradict the no-CSS-bound contract

## Acceptance criteria

_This task carries no acceptance criteria. It owns no locked flow's spec and has no pure zero-I/O subject, so its behavioural proof is concentrated in the flow-owning task (see SPRINT.md, 'Proof concentration'). Its assertions live below as test criteria, and in its own spec file and human gate steps._

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | [data-reading-progress] resolves to exactly one element on the rendered public reader. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook exists once and sweeps 0 to 1"` |
| TC-2 | The hook's computed transform matrix a is <= 0.02 at scrollY 0 and >= 0.98 at the document bottom. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook exists once and sweeps 0 to 1"` |
| TC-3 | Removing the attribute at runtime changes none of the five captured computed properties. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 no CSS rule targets the measurement attribute"` |
| TC-4 | The hook element has no role, no accessible name, and an aria-hidden ancestor. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook adds no role and no accessible name"` |
| TC-5 | The literal data-reading-progress occurs exactly once in the Worker's server-rendered HTML. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook ships in the server response"` |
| TC-6 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the seeded long document loaded at 1440x900 in chromium against the built Worker WHEN `[data-reading-progress]` is queried and its computed transform matrix is sampled at scrollY 0 and at the document bottom THEN exactly `1` element matches, its matrix `a` component is `<= 0.02` at the top and `>= 0.98` at the bottom | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook exists once and sweeps 0 to 1"` |
| TC-7 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the loaded page with the hook present WHEN `data-reading-progress` is removed from the element at runtime and its computed style is re-read THEN every computed property that positions or paints the fill is identical before and after, proving no rule targets the attribute | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 no CSS rule targets the measurement attribute"` |
| TC-8 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the loaded page with the hook present WHEN the hook element's role, accessible name and `aria-hidden` ancestry are read THEN it has no `role`, no accessible name and an `aria-hidden` ancestor, and the accessibility tree names nothing `progress` | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook adds no role and no accessible name"` |
| TC-9 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN no browser and no client JavaScript WHEN the built Worker's `/d/share-e2e-long` HTML is fetched with `request.get` and the raw body is scanned THEN the literal `data-reading-progress` occurs exactly `1` time in the wire bytes, on the same element as the fill class | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003 the hook ships in the server response"` |

## Reading list

- `packages/web/components/molecules/ProvenanceHeader.tsx` (55-70) — [PRIMARY PATTERN] DESIGN-006's landed `data-provenance-band` hook — a data attribute on the rendered element with no CSS rule bound to it. Copy this shape exactly.
- `packages/web/components/ReadingProgressRail.tsx` (1-30) — The file being modified: the `aria-hidden` container and the `.reading-progress-rail-fill` element that receives the attribute. Its doc comment states the reduced-motion contract.
- `packages/web/e2e/public-reader-server-only.spec.ts` (388-430) — The house Playwright pattern for observing the built Worker without intercepting traffic, including context creation and console/pageerror capture.
- `.spec/e2e-policy/surface.json` (1-40) — `require_any` and `banned_patterns` the new spec must satisfy: a real `/d/share-e2e-` navigation, a product-owned success target, and no `page.route`/`addInitScript`/`test.skip`.
- `brain/docs/kanban/SCENARIO-CONTRACT-V1.md` (whole) — The un-fakeable scenario shape; in particular the divide-by-zero rule that forbids an all-degenerate case set.

## Guardrails

**WRITE-ALLOWED**
- packages/web/components/ReadingProgressRail.tsx (MODIFY)
- packages/web/e2e/reading-progress-hook.spec.ts (NEW)

**WRITE-PROHIBITED**
- packages/web/e2e/reading-progress-phone.spec.ts — READ04-006 (frontend-designer)
- packages/web/styles/tokens.css and packages/web/app/globals.css — a CSS rule bound to the new attribute would violate this task's own contract
- packages/web/components/molecules/HeadingAnchor.tsx — DESIGN-010 (same wave)
- packages/platform/** — the origin is out of scope
- Any file not listed in write_allowed

## Design

**References**
- DESIGN-006 (landed, sprint 02) — `[data-provenance-band]`, the measurement-hook precedent
- 10-technical-requirements/07-ui-infrastructure.md §7 — the public tree's zero-client-JS rule

**Interaction notes.** No interaction changes. The rail is not focusable, not announced and not interactive before or after this task. The visible difference is none: an attribute with no CSS bound to it cannot change a pixel.

**Pattern.** Product-owned measurement attribute — a `data-*` hook that exists so tests and gates bind to product intent rather than to a styling class.

**Pattern source.** `packages/web/components/molecules/ProvenanceHeader.tsx (`data-provenance-band`, DESIGN-006)`

**Anti-pattern.** Binding a test to `.reading-progress-rail-fill`. A styling class is presentation; a restyle deletes it and the edge scenario's `must_not_observe: 0 progress elements` becomes unfalsifiable rather than failing loudly.

## Verification gates

- RED evidence: the new spec fails against HEAD because `[data-reading-progress]` resolves to 0 elements; capture the failure output before any implementation edit
- One test per AC in packages/web/e2e/reading-progress-hook.spec.ts
- pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep "READ04-003" exits 0
- pnpm --filter @holocron/web typecheck exits 0
- pnpm --filter @holocron/web lint exits 0
- pnpm --filter @holocron/web verify:public-tree prints `public-tree guard: passed` with `allowed_client_files: 1`
- e2e_surface_check.py --governed against .spec/e2e-policy/surface.json exits 0 for the new spec
- git diff --name-only is a subset of guardrails.write_allowed

## Capability & boundary

- **touches_capabilities:** —
- **provides:** ['web.reading-rail.measurement-hook — `[data-reading-progress]` on the scroll-driven fill, with no CSS bound to it']
- **consumes:** —

**Boundary contracts**
- `ReadingProgressRail` renders the scroll-driven fill carrying `data-reading-progress`; its computed transform `scaleX` IS the progress value in [0,1] and no CSS rule anywhere may target that attribute.
- The attribute goes on the SAME element that carries `reading-progress-rail-fill`; the outer container keeps `aria-hidden` and neither element gains a `role`.
- READ04-006 (frontend-designer, Wave D) is the only other consumer and owns the locked edge flow `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`. Every AC here sets `flow_ref: null` so that flow keeps exactly one primary owner across the sprint.
- This task carries ZERO acceptance criteria by ruling, not by omission. Every assertion it had is a live browser or two-process observation, so it can be neither `test_tier: unit` (it needs the built Worker on 8788, and relabelling it would be a lie) nor flow-bound (`flow_coverage_check` requires a flow-bound AC to carry the locked flow's own `test` and `run_cmd`, and one spec has one owner). Behavioural proof is concentrated in READ04-006 AC-1 (frontend-designer's phone-progress flow, whose 10-sample webkit sweep reads this very hook); the no-CSS-bound check, the role/accessible-name check and the wire-bytes check stay in `reading-progress-hook.spec.ts` and are read by a human at gate step 12. NOTE for the reviewer: this leaves the task below TASK-TEMPLATE's 4-AC floor — that tension is real and is reported, not papered over.

## Coding standards

- The attribute is a bare `data-reading-progress` with no value — a presence hook, matching `data-provenance-band`
- No new dependency, no new export, no prop added to `ReadingProgressRailProps`
- The 0.02 and 0.98 thresholds are named constants in the spec, each with a comment naming its source

## Dependencies

- **depends_on:** —
- **blocks:** ['READ04-006']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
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
      "description": "[data-reading-progress] resolves to exactly one element on the rendered public reader.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook exists once and sweeps 0 to 1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The hook's computed transform matrix a is <= 0.02 at scrollY 0 and >= 0.98 at the document bottom.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook exists once and sweeps 0 to 1\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Removing the attribute at runtime changes none of the five captured computed properties.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 no CSS rule targets the measurement attribute\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The hook element has no role, no accessible name, and an aria-hidden ancestor.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook adds no role and no accessible name\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The literal data-reading-progress occurs exactly once in the Worker's server-rendered HTML.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook ships in the server response\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the seeded long document loaded at 1440x900 in chromium against the built Worker WHEN `[data-reading-progress]` is queried and its computed transform matrix is sampled at scrollY 0 and at the document bottom THEN exactly `1` element matches, its matrix `a` component is `<= 0.02` at the top and `>= 0.98` at the bottom",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook exists once and sweeps 0 to 1\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the loaded page with the hook present WHEN `data-reading-progress` is removed from the element at runtime and its computed style is re-read THEN every computed property that positions or paints the fill is identical before and after, proving no rule targets the attribute",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 no CSS rule targets the measurement attribute\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the loaded page with the hook present WHEN the hook element's role, accessible name and `aria-hidden` ancestry are read THEN it has no `role`, no accessible name and an `aria-hidden` ancestor, and the accessibility tree names nothing `progress`",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook adds no role and no accessible name\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN no browser and no client JavaScript WHEN the built Worker's `/d/share-e2e-long` HTML is fetched with `request.get` and the raw body is scanned THEN the literal `data-reading-progress` occurs exactly `1` time in the wire bytes, on the same element as the fill class",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-hook.spec.ts --project=chromium --grep \"READ04-003 the hook ships in the server response\""
    }
  ]
}
-->
