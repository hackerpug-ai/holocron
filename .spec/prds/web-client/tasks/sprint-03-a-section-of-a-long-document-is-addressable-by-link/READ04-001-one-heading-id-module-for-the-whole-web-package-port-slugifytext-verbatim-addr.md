# READ04-001: One heading-id module for the whole web package: port `slugifyText` verbatim, address h2 through h6, and slugify in-body fragment hrefs

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FEATURE · **Points:** 5 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** 9640a78a2ba7f7e1e97ffbb8ec89005f3fefc03e · **Priority:** P0
> **Proposed By:** `nextjs-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Close risk 48 at its root: one heading-id derivation for the entire web package, byte-faithful to the origin that minted every anchor fragment now in circulation, applied to every heading level and to in-body fragment links.

**Success state.** On the built Worker's `/d/share-e2e-plain`: every `h2`-`h6` carries a non-empty id and a matching `HeadingAnchor`; at least one `h3` and one `h4` are among them; the ordered id list equals the committed origin-derived corpus; every in-body `a[href^='#']` fragment resolves via `getElementById`; and `id=""` and `href="#"` each occur zero times.


## Critical constraints

**MUST**
- Port the algorithm; do NOT import it. `packages/web` has no workspace dependency on `packages/platform`; `slugifyText` is module-private in `article.ts`, which transitively imports `createSql` from `../db/client` and therefore the `postgres` driver — unbuildable for Workers.
- Inherit PLAT-009's `|| 'section'` fallback from the ORIGIN so the two implementations are byte-identical INCLUDING the empty case, leaving the copy with no local exception to drift on.
- Apply `slugifyHeadingText` to in-body fragment hrefs in `DocumentBody`'s `a` override, matching the origin's `article.ts:557`. Without it READ04-004's in-body membership assertion can never go green.

**NEVER**
- Never add the dedupe suffix (`-1`/`-2`). It is ruled out of this sprint.
- Never apply the fragment slugify to the `data-footnote-ref` or `data-footnote-backref` branches — GFM footnote targets are `#user-content-fn-N`, minted by remark and matched by `SourceList`; slugifying them would dead-end every citation.
- Never build risk 48's prescribed `rehypeHolocronAnchors` plugin. A plugin mints ids INSIDE the `<Markdown>` subtree while the outline renders outside it, forcing a second derivation of the same slugs — risk 48 reborn one layer up — and it would have to be ordered against `rehypeSanitize`, whose `defaultSchema` strips `id`.
- Never 'improve' the ported regexes. The origin is normative; a cleaner web algorithm silently breaks every circulating link.

**STRICTLY**
- Only the four paths in write_allowed. `packages/platform/src/http/article.ts` belongs to PLAT-009 and must not be touched from here.

## Acceptance criteria

#### AC-1 — The ported algorithm reproduces the origin's ids for every committed corpus pair

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** slugifyHeadingText is string-in/string-out with zero I/O: no network, no database, no filesystem, no DOM. The expectations are captured from the live origin and committed, so the unit lane compares the port against real origin output rather than against itself. The live cross-process comparison is READ04-004's spec; this AC pins the algorithm so a co-drift that moved both renderers together is still caught.
> **VERIFICATION_SERVICE:** None

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/lib/heading-slugs.test.ts`
- **TEST_FUNCTION:** `READ04-001 the ported algorithm reproduces every corpus pair`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 the ported algorithm reproduces every corpus pair"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "unit_test_justified": "slugifyHeadingText is string-in/string-out with zero I/O: no network, no database, no filesystem, no DOM. The expectations are captured from the live origin and committed, so the unit lane compares the port against real origin output rather than against itself. The live cross-process comparison is READ04-004's spec; this AC pins the algorithm so a co-drift that moved both renderers together is still caught.",
  "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the port drops `slugifyText`'s inline-markdown pre-strip, so `snake_case_ids` returns `snake-case-ids` instead of `snakecaseids`",
      "the corpus `expected` column is regenerated from the port's own output, making the file a mirror of the implementation instead of a contract — the assertion is then vacuous whatever the algorithm does",
      "the corpus file is empty or is never imported, so the loop runs over 0 pairs and passes on a stub that returns its input unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "heading-slugs-corpus",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
          "Import the committed corpus and apply `slugifyHeadingText` to every `input`",
          "Compare each result to its `expected`"
        ]
      },
      "end_state": {
        "must_observe": [
          "the number of corpus pairs asserted is `>= 22`",
          "the count of pairs where `slugifyHeadingText(input) !== expected` is `0`",
          "the pair whose `input` contains `_` inside a word maps to an `expected` with no `-` at that position — the origin's markdown pre-strip signature",
          "`slugifyHeadingText('Latency under batch load')` equals `'latency-under-batch-load'`"
        ],
        "must_not_observe": [
          "`0` pairs asserted (an empty corpus passing vacuously)",
          "a returned value equal to its input unchanged, the stub signature",
          "`1` or more mismatching pairs"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — The inline-markdown pre-strip is kept verbatim, because parity depends on it

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** Pure string transformation with zero I/O. This AC exists because the pre-strip looks like dead code on already-flattened heading text and a future contributor will try to delete it; these three cases are the exact evidence that deleting it breaks origin parity in the intra-word underscore case.
> **VERIFICATION_SERVICE:** None

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/lib/heading-slugs.test.ts`
- **TEST_FUNCTION:** `READ04-001 the markdown pre-strip is kept verbatim`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 the markdown pre-strip is kept verbatim"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "unit_test_justified": "Pure string transformation with zero I/O. This AC exists because the pre-strip looks like dead code on already-flattened heading text and a future contributor will try to delete it; these three cases are the exact evidence that deleting it breaks origin parity in the intra-word underscore case.",
  "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the pre-strip regexes are removed as dead code, so `snake_case_ids` returns `snake-case-ids` and every circulating link to such a heading breaks",
      "the regexes are 'improved' to be non-greedy differently, so `a_b_c_d` stops returning `abc_d`",
      "the function is stubbed to lowercase-and-hyphenate only, which passes trivial inputs and fails all three of these"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "heading-slugs-corpus",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
          "Call `slugifyHeadingText` on each of the three inputs"
        ]
      },
      "end_state": {
        "must_observe": [
          "`slugifyHeadingText('snake_case_ids')` equals `'snakecaseids'`",
          "`slugifyHeadingText('_emphasised_ heading')` equals `'emphasised-heading'`",
          "`slugifyHeadingText('a_b_c_d')` equals `'abc_d'`",
          "all `3` assertions run against the exported function, not a local copy"
        ],
        "must_not_observe": [
          "a returned `'snake-case-ids'`, which is the pre-PLAT-009 web algorithm's answer",
          "an empty string returned for any of the three",
          "`0` assertions executed"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — An unsluggable heading yields the origin's inherited fallback, never an empty id

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** Pure string transformation with zero I/O. The empty-slug defect is a property of the algorithm, not of the render, so the algorithm is where it is pinned; the rendered consequence (`id=""` and `href="#"` occurring zero times on the page) survives as TC-6 and human gate step 4.
> **VERIFICATION_SERVICE:** None

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/lib/heading-slugs.test.ts`
- **TEST_FUNCTION:** `READ04-001 an unsluggable heading falls back to section`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 an unsluggable heading falls back to section"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "unit_test_justified": "Pure string transformation with zero I/O. The empty-slug defect is a property of the algorithm, not of the render, so the algorithm is where it is pinned; the rendered consequence (`id=\"\"` and `href=\"#\"` occurring zero times on the page) survives as TC-6 and human gate step 4.",
  "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the port copies `slugifyText` WITHOUT PLAT-009's `|| 'section'`, so an emoji-only heading returns the empty string and the heading becomes unaddressable",
      "the web adds its own local fallback string that differs from the origin's, creating a fresh divergence in the one case the port existed to close",
      "the function is stubbed to return a constant, which passes this AC and fails AC-1"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "heading-slugs-corpus",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
          "Call `slugifyHeadingText` on an emoji-only string and a punctuation-only string",
          "Call it once more on ordinary heading text as the anti-constant control"
        ]
      },
      "end_state": {
        "must_observe": [
          "`slugifyHeadingText('\\ud83d\\ude80')` equals `'section'`",
          "`slugifyHeadingText('!!!')` equals `'section'`",
          "the returned value has length `7`, not `0`",
          "`slugifyHeadingText('Latency under batch load')` still equals `'latency-under-batch-load'`, so the fallback did not swallow ordinary input"
        ],
        "must_not_observe": [
          "a returned empty string `''` — the defect on the origin before PLAT-009",
          "a returned value of `'0'` or `null`",
          "`'section'` returned for `'Latency under batch load'` (a constant stub)"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — documentHeadings parses the markdown rather than scanning it

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** documentHeadings is markdown-string-in, array-out. Its unified/remark-parse pass is in-process with no network, database or filesystem access. A phantom outline entry is a parser property, so the parser is where it is proved; the rendered consequence (outline link count equals the page's heading-id count) survives as READ04-002 TC-2 and human gate step 9.
> **VERIFICATION_SERVICE:** None

**GIVEN** 
**WHEN** 
**THEN** 

- **TEST_FILE:** `packages/web/lib/heading-slugs.test.ts`
- **TEST_FUNCTION:** `READ04-001 documentHeadings parses rather than scans`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 documentHeadings parses rather than scans"`

<details><summary>SCENARIO</summary>

```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "unit_test_justified": "documentHeadings is markdown-string-in, array-out. Its unified/remark-parse pass is in-process with no network, database or filesystem access. A phantom outline entry is a parser property, so the parser is where it is proved; the rendered consequence (outline link count equals the page's heading-id count) survives as READ04-002 TC-2 and human gate step 9.",
  "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "`documentHeadings` regex-scans `^#{1,6}` instead of parsing, so the `## ` inside the fenced block becomes a phantom entry pointing at an id no heading carries",
      "the function returns an empty array for all input, which passes a phantom-count assertion vacuously — excluded by the non-zero real-heading count below",
      "the ids are derived by a second local slugify instead of `slugifyHeadingText`, reintroducing risk 48 one layer up"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "heading-slugs-corpus",
      "action": {
        "actor": "cli_user",
        "steps": [
          "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
          "Call `documentHeadings` on a fixture string with one h2, h3, h4, h5, h6 and a fenced block containing `## not a heading`",
          "Compare the returned levels, texts and ids"
        ]
      },
      "end_state": {
        "must_observe": [
          "the returned entry count for the fixture markdown is exactly `5`",
          "`0` returned entries have text beginning `not a heading`, the fenced-block line",
          "the returned `level` values are `[2, 3, 4, 5, 6]` in that order",
          "every returned `id` equals `slugifyHeadingText(entry.text)` for all `5` entries"
        ],
        "must_not_observe": [
          "`6` entries returned (the phantom fenced-block heading included)",
          "`0` entries returned in total (an empty-array stub)",
          "an entry whose `id` is the empty string"
        ]
      }
    }
  ]
}
```
</details>

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | Every committed corpus pair satisfies slugifyHeadingText(input) === expected, over at least 22 pairs. | AC-1 | `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 the ported algorithm reproduces every corpus pair"` |
| TC-2 | snake_case_ids -> snakecaseids, _emphasised_ heading -> emphasised-heading, a_b_c_d -> abc_d. | AC-2 | `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 the markdown pre-strip is kept verbatim"` |
| TC-3 | An emoji-only and a punctuation-only heading each return 'section', never the empty string. | AC-3 | `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 an unsluggable heading falls back to section"` |
| TC-4 | documentHeadings returns 5 entries for the fixture and 0 for the fenced-block line, ids equal to slugifyHeadingText. | AC-4 | `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t "READ04-001 documentHeadings parses rather than scans"` |
| TC-5 | LIVE, not an AC (no locked flow owns this spec): on the built Worker's /d/share-e2e-plain every h2-h6 carries a non-empty id and a matching HeadingAnchor, with at least one h3 and one h4 among them. | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep "READ04-001 h2 through h6 all carry ids and anchors"` |
| TC-6 | LIVE, not an AC: the Worker's response for document 11 contains id="" zero times and href="#" zero times over at least 22 heading ids. | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep "READ04-001 no empty ids and no dead anchors"` |
| TC-7 | LIVE, not an AC: every in-body a[href^='#'] fragment (excluding footnote refs and citations) resolves via document.getElementById, over a non-empty collected set. Also proven end-to-end by READ04-005 AC-3. | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep "READ04-001 in-body jump-link fragments resolve to real headings"` |

## Reading list

- `packages/platform/src/http/article.ts` (572-586 (slugifyText), 440-449 (heading render), 555-559 (fragment href slugify)) — [PRIMARY PATTERN] The normative algorithm to port verbatim, plus the two places the origin applies it. After PLAT-009 lands, line 585 carries the `|| 'section'` fallback the port inherits.
- `packages/web/lib/document-sources.ts` (1-56) — The established second-parse-pass precedent in this exact package: `unified().use(remarkParse).use(remarkGfm).parse()` plus `unist-util-visit`. `documentHeadings` copies this shape.
- `packages/web/components/organisms/DocumentBody.tsx` (16-36 (flattenText, the slugify to delete), 129-140 (the lone h2 override), 141-165 (the `a` override and its two footnote branches)) — The file being modified and the three edits: delete the local slugify, generalise the h2 override to h2-h6, slugify `#` fragments in the plain-`a` branch only.
- `packages/web/e2e/document-body-golden.spec.ts` (100-130, 240-260) — The house pattern for reading BOTH the origin (`request.get(ORIGIN_BASE_URL + '/article/<token>')`) and the Worker in one spec, with fail-closed status assertions.
- `brain/docs/kanban/SCENARIO-CONTRACT-V1.md` (whole) — The un-fakeable scenario shape, in particular the divide-by-zero rule that forbids an all-degenerate case set.

## Guardrails

**WRITE-ALLOWED**
- packages/web/lib/heading-slugs.ts (NEW)
- packages/web/lib/heading-slugs.corpus.json (NEW)
- packages/web/components/organisms/DocumentBody.tsx (MODIFY)
- packages/web/e2e/heading-ids.spec.ts (NEW)
- packages/web/lib/heading-slugs.test.ts (NEW)
- packages/web/vitest.config.ts (MODIFY — one line: add `lib/**/*.test.ts` to `include`)

**WRITE-PROHIBITED**
- packages/platform/** — `article.ts`'s fallback is PLAT-009's and the corpus is PLAT-008's
- packages/web/components/molecules/TableOfContents.tsx and components/screens/PublicReaderScreen.tsx — READ04-002 (Wave C)
- packages/web/components/molecules/HeadingAnchor.tsx — DESIGN-010 (Wave A)
- packages/mobile/lib/slugify.ts — out of CAP-EDGE-01; it mints no circulating web fragment
- .spec/scenarios/** — the input the flow set is derived from
- Any file not listed in write_allowed

## Design

**References**
- 10-technical-requirements/08-technical-risks.md risk 48 — the divergent heading-anchor slug
- 10-technical-requirements/07-ui-infrastructure.md §7 — the public tree's zero-client-JS rule
- `HeadingAnchor.tsx` doc comment — the component already refuses the clipboard and stays a plain `<a href="#id">`

**Interaction notes.** No new interaction. A `###` heading gains the same dim hover `#` affordance an `##` already has (`pointer-fine:group-hover`, `pointer-coarse:opacity-60`), so the heading renderer must give every new level the `group` class and `scroll-mt-[calc(var(--rail-h)+var(--space-6))]` that the existing `h2` override already carries — without them the anchor never reveals and the landing sits under the fixed rail. `.typeset` styles h1-h4 only; `h5`/`h6` render unstyled, which is acceptable and out of scope.

**Pattern.** One pure module, two consumers — the ported algorithm plus an ordered `documentHeadings(markdown)` traversal, imported by BOTH `DocumentBody` and (in READ04-002) the outline, so the two orders agree by construction.

**Pattern source.** `packages/web/lib/document-sources.ts (the existing lightweight second parse pass) and packages/web/components/organisms/DocumentBody.tsx:66 (the `figureIndex` closure precedent for per-render state in a component override)`

**Anti-pattern.** A rehype plugin (`rehypeHolocronAnchors`). It mints ids inside the Markdown subtree only, forcing a second derivation for the outline and a fragile ordering against `rehypeSanitize`, whose `defaultSchema` strips `id`.

## Verification gates

- Unit lane: `pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts` exits 0. This requires the one-line `include` widening in `packages/web/vitest.config.ts` — its current include is `styles/__tests__/**` + `worker/**` and does not reach `lib/`, so without it the file is collected by NO lane and silently never runs.
- RED evidence: with PLAT-008's corpus seeded and the Worker rebuilt at HEAD, the new spec fails — 0 elements match `.typeset h3[id]`, and `#Fragment` jump links return null from `getElementById`. Capture that output before any implementation edit.
- One test per AC in packages/web/e2e/heading-ids.spec.ts
- pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep "READ04-001" exits 0
- pnpm --filter @holocron/web typecheck exits 0
- pnpm --filter @holocron/web lint exits 0
- pnpm --filter @holocron/web verify:public-tree prints `public-tree guard: passed` with `allowed_client_files: 1`
- pnpm --filter @holocron/web test:golden exits 0 — the sanitised-rendering golden corpus for document 11 must not regress
- e2e_surface_check.py --governed against .spec/e2e-policy/surface.json exits 0 for the new spec
- git diff --name-only is a subset of guardrails.write_allowed

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ['web.heading-slugs.module — `slugifyHeadingText(text)` and `documentHeadings(markdown)`, the single derivation shared by `DocumentBody` and the outline', 'web.heading-slugs.corpus — `packages/web/lib/heading-slugs.corpus.json`, the committed origin-derived input/expected table']
- **consumes:** ["origin:slugifyText-canonical-total-function (PLAT-009) — the `|| 'section'` fallback this port inherits rather than re-inventing", 'fixture:slug-divergence-corpus@share-e2e-plain (PLAT-008) — the corpus these ACs are observed against', 'constants:expected-origin-slugs (PLAT-008) — the ORIGIN-captured ids that become the corpus `expected` column']

**Boundary contracts**
- `packages/web/lib/heading-slugs.ts` exports exactly `slugifyHeadingText(text: string): string` and `documentHeadings(markdown: string): { level: 2|3|4|5|6; text: string; id: string }[]`. There is NO `mintHeadingId` and NO `seen` map: the dedupe-suffix convention is out of scope this sprint (the duplicate-headings scenario is `tier: holdout` and absent from the computed flow set).
- The file header carries this contract verbatim: 'Origin parity contract (risk 48). Byte-identical to packages/platform/src/http/article.ts slugifyText. Circulating docs.holocrnlib.com fragments were minted by the ORIGIN, so the origin is the normative side and this file is the copy. It may not be improved. Changes land on the origin first and are proven by the cross-process parity spec.'
- `slugifyHeadingText` is applied to the FLATTENED heading text (`flattenText(children)`), and its inline-markdown pre-strip is kept verbatim. That prelude is load-bearing, not vestigial: the origin slugifies RAW markdown, so `snake_case_ids` (whose `_case_` the prelude eats) yields `snakecaseids` on both sides, and `_emphasised_ heading` yields `emphasised-heading` on both sides. Deleting the prelude as dead code on already-flattened input breaks parity in the intra-word underscore case.
- `documentHeadings` PARSES with `unified().use(remarkParse).use(remarkGfm).parse(markdown)` and `unist-util-visit`; it must never regex-scan `^#{1,6}`, or a `## ` inside a fenced code block becomes a phantom outline entry pointing at an id that does not exist.
- PLAT-008's corpus must carry AT MOST ONE heading that slugifies to nothing. With dedupe out of scope, two unsluggable headings both render `id="section"` — a duplicate-id collision that the ordered parity comparison would still pass. Stated here as the constraint this task depends on.
- AC-level proof is split by honesty, not convenience: the four ACs are the PURE module (zero I/O, unit lane); the rendered-HTML assertions are TC-5/6/7 against `heading-ids.spec.ts`, plus human gate steps 4 and 5, plus READ04-005 AC-3 which drives `/d/share-e2e-plain` through the built Worker end to end. Nothing was deleted — `flow_coverage_check` admits only unit or fully-flow-bound ACs, and this task owns neither locked flow's spec.

## Coding standards

- The ported function is a single exported `slugifyHeadingText`; no helper is extracted from it and no regex is rewritten, so a reviewer can diff it line-for-line against `article.ts`
- `heading-slugs.corpus.json` is `[{ "input": string, "expected": string }]` with a sibling `_provenance` note recording the origin URL and date the `expected` column was captured from
- The h2-h6 overrides are produced by one small local factory taking the level, not five copy-pasted blocks
- No new dependency: `unified`, `remark-parse`, `remark-gfm` and `unist-util-visit` are already direct dependencies of `packages/web`

## Dependencies

- **depends_on:** ['PLAT-008', 'PLAT-009']
- **blocks:** ['READ04-002', 'READ04-004', 'READ04-005']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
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
    },
    "heading-slugs-corpus": {
      "description": "`packages/web/lib/heading-slugs.corpus.json` committed as `[{input, expected}]` with a `_provenance` note, where every `expected` was captured from the RUNNING ORIGIN (`GET http://127.0.0.1:4111/article/share-e2e-plain`, `Accept: text/html`) over PLAT-008's character-class corpus — never regenerated from the web port's own output. At least 22 pairs, including at least one `_`-inside-a-word input, one non-ASCII-letter input and exactly one emoji-only input.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18`; PLAT-008's corpus is in document 11",
        "`curl -s http://127.0.0.1:4111/article/share-e2e-plain | perl -0777 -ne 'while(/<h([2-6])\\b[^>]*\\bid=\"([^\"]*)\"/g){print \"$2\\n\"}'` is the exact ordered list committed as the `expected` column",
        "`node -e \"const c=require('./packages/web/lib/heading-slugs.corpus.json'); console.log(c.length)\"` prints at least `22`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "name": "The ported algorithm reproduces the origin's ids for every committed corpus pair",
      "primary": false,
      "description": "GIVEN the committed origin-derived corpus of at least 22 `{input, expected}` pairs WHEN `slugifyHeadingText` is applied to every `input` THEN every result equals its `expected` — the ids the running origin actually minted",
      "flow_ref": null,
      "test_tier": "unit",
      "unit_test_justified": "slugifyHeadingText is string-in/string-out with zero I/O: no network, no database, no filesystem, no DOM. The expectations are captured from the live origin and committed, so the unit lane compares the port against real origin output rather than against itself. The live cross-process comparison is READ04-004's spec; this AC pins the algorithm so a co-drift that moved both renderers together is still caught.",
      "verification_service": null,
      "surface_policy": null,
      "tdd_state": "none",
      "test_file": "packages/web/lib/heading-slugs.test.ts",
      "test_function": "READ04-001 the ported algorithm reproduces every corpus pair",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 the ported algorithm reproduces every corpus pair\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "unit_test_justified": "slugifyHeadingText is string-in/string-out with zero I/O: no network, no database, no filesystem, no DOM. The expectations are captured from the live origin and committed, so the unit lane compares the port against real origin output rather than against itself. The live cross-process comparison is READ04-004's spec; this AC pins the algorithm so a co-drift that moved both renderers together is still caught.",
        "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the port drops `slugifyText`'s inline-markdown pre-strip, so `snake_case_ids` returns `snake-case-ids` instead of `snakecaseids`",
            "the corpus `expected` column is regenerated from the port's own output, making the file a mirror of the implementation instead of a contract — the assertion is then vacuous whatever the algorithm does",
            "the corpus file is empty or is never imported, so the loop runs over 0 pairs and passes on a stub that returns its input unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "heading-slugs-corpus",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
                "Import the committed corpus and apply `slugifyHeadingText` to every `input`",
                "Compare each result to its `expected`"
              ]
            },
            "end_state": {
              "must_observe": [
                "the number of corpus pairs asserted is `>= 22`",
                "the count of pairs where `slugifyHeadingText(input) !== expected` is `0`",
                "the pair whose `input` contains `_` inside a word maps to an `expected` with no `-` at that position — the origin's markdown pre-strip signature",
                "`slugifyHeadingText('Latency under batch load')` equals `'latency-under-batch-load'`"
              ],
              "must_not_observe": [
                "`0` pairs asserted (an empty corpus passing vacuously)",
                "a returned value equal to its input unchanged, the stub signature",
                "`1` or more mismatching pairs"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "name": "The inline-markdown pre-strip is kept verbatim, because parity depends on it",
      "primary": false,
      "description": "GIVEN the three inputs where the origin's pre-strip changes the answer WHEN each is passed to `slugifyHeadingText` THEN `snake_case_ids` yields `snakecaseids`, `_emphasised_ heading` yields `emphasised-heading`, and `a_b_c_d` yields `abc_d`",
      "flow_ref": null,
      "test_tier": "unit",
      "unit_test_justified": "Pure string transformation with zero I/O. This AC exists because the pre-strip looks like dead code on already-flattened heading text and a future contributor will try to delete it; these three cases are the exact evidence that deleting it breaks origin parity in the intra-word underscore case.",
      "verification_service": null,
      "surface_policy": null,
      "tdd_state": "none",
      "test_file": "packages/web/lib/heading-slugs.test.ts",
      "test_function": "READ04-001 the markdown pre-strip is kept verbatim",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 the markdown pre-strip is kept verbatim\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "unit_test_justified": "Pure string transformation with zero I/O. This AC exists because the pre-strip looks like dead code on already-flattened heading text and a future contributor will try to delete it; these three cases are the exact evidence that deleting it breaks origin parity in the intra-word underscore case.",
        "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the pre-strip regexes are removed as dead code, so `snake_case_ids` returns `snake-case-ids` and every circulating link to such a heading breaks",
            "the regexes are 'improved' to be non-greedy differently, so `a_b_c_d` stops returning `abc_d`",
            "the function is stubbed to lowercase-and-hyphenate only, which passes trivial inputs and fails all three of these"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "heading-slugs-corpus",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
                "Call `slugifyHeadingText` on each of the three inputs"
              ]
            },
            "end_state": {
              "must_observe": [
                "`slugifyHeadingText('snake_case_ids')` equals `'snakecaseids'`",
                "`slugifyHeadingText('_emphasised_ heading')` equals `'emphasised-heading'`",
                "`slugifyHeadingText('a_b_c_d')` equals `'abc_d'`",
                "all `3` assertions run against the exported function, not a local copy"
              ],
              "must_not_observe": [
                "a returned `'snake-case-ids'`, which is the pre-PLAT-009 web algorithm's answer",
                "an empty string returned for any of the three",
                "`0` assertions executed"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "name": "An unsluggable heading yields the origin's inherited fallback, never an empty id",
      "primary": false,
      "description": "GIVEN an emoji-only heading and a punctuation-only heading, both of which the origin's character class deletes entirely WHEN each is passed to `slugifyHeadingText` THEN both return `'section'` — PLAT-009's fallback inherited from the origin, not a web-local exception",
      "flow_ref": null,
      "test_tier": "unit",
      "unit_test_justified": "Pure string transformation with zero I/O. The empty-slug defect is a property of the algorithm, not of the render, so the algorithm is where it is pinned; the rendered consequence (`id=\"\"` and `href=\"#\"` occurring zero times on the page) survives as TC-6 and human gate step 4.",
      "verification_service": null,
      "surface_policy": null,
      "tdd_state": "none",
      "test_file": "packages/web/lib/heading-slugs.test.ts",
      "test_function": "READ04-001 an unsluggable heading falls back to section",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 an unsluggable heading falls back to section\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "unit_test_justified": "Pure string transformation with zero I/O. The empty-slug defect is a property of the algorithm, not of the render, so the algorithm is where it is pinned; the rendered consequence (`id=\"\"` and `href=\"#\"` occurring zero times on the page) survives as TC-6 and human gate step 4.",
        "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the port copies `slugifyText` WITHOUT PLAT-009's `|| 'section'`, so an emoji-only heading returns the empty string and the heading becomes unaddressable",
            "the web adds its own local fallback string that differs from the origin's, creating a fresh divergence in the one case the port existed to close",
            "the function is stubbed to return a constant, which passes this AC and fails AC-1"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "heading-slugs-corpus",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
                "Call `slugifyHeadingText` on an emoji-only string and a punctuation-only string",
                "Call it once more on ordinary heading text as the anti-constant control"
              ]
            },
            "end_state": {
              "must_observe": [
                "`slugifyHeadingText('\\ud83d\\ude80')` equals `'section'`",
                "`slugifyHeadingText('!!!')` equals `'section'`",
                "the returned value has length `7`, not `0`",
                "`slugifyHeadingText('Latency under batch load')` still equals `'latency-under-batch-load'`, so the fallback did not swallow ordinary input"
              ],
              "must_not_observe": [
                "a returned empty string `''` — the defect on the origin before PLAT-009",
                "a returned value of `'0'` or `null`",
                "`'section'` returned for `'Latency under batch load'` (a constant stub)"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "name": "documentHeadings parses the markdown rather than scanning it",
      "primary": false,
      "description": "GIVEN a markdown string carrying h2-h6 headings plus a fenced code block whose body contains a `## ` line WHEN `documentHeadings(markdown)` is called THEN the fenced line produces `0` entries and the real headings return in document order with ids equal to `slugifyHeadingText` of their text",
      "flow_ref": null,
      "test_tier": "unit",
      "unit_test_justified": "documentHeadings is markdown-string-in, array-out. Its unified/remark-parse pass is in-process with no network, database or filesystem access. A phantom outline entry is a parser property, so the parser is where it is proved; the rendered consequence (outline link count equals the page's heading-id count) survives as READ04-002 TC-2 and human gate step 9.",
      "verification_service": null,
      "surface_policy": null,
      "tdd_state": "none",
      "test_file": "packages/web/lib/heading-slugs.test.ts",
      "test_function": "READ04-001 documentHeadings parses rather than scans",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 documentHeadings parses rather than scans\"",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "unit_test_justified": "documentHeadings is markdown-string-in, array-out. Its unified/remark-parse pass is in-process with no network, database or filesystem access. A phantom outline entry is a parser property, so the parser is where it is proved; the rendered consequence (outline link count equals the page's heading-id count) survives as READ04-002 TC-2 and human gate step 9.",
        "verification_service": "the committed origin-derived corpus file plus the ported module, run in the packages/web vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "`documentHeadings` regex-scans `^#{1,6}` instead of parsing, so the `## ` inside the fenced block becomes a phantom entry pointing at an id no heading carries",
            "the function returns an empty array for all input, which passes a phantom-count assertion vacuously — excluded by the non-zero real-heading count below",
            "the ids are derived by a second local slugify instead of `slugifyHeadingText`, reintroducing risk 48 one layer up"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "heading-slugs-corpus",
            "action": {
              "actor": "cli_user",
              "steps": [
                "`pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts`",
                "Call `documentHeadings` on a fixture string with one h2, h3, h4, h5, h6 and a fenced block containing `## not a heading`",
                "Compare the returned levels, texts and ids"
              ]
            },
            "end_state": {
              "must_observe": [
                "the returned entry count for the fixture markdown is exactly `5`",
                "`0` returned entries have text beginning `not a heading`, the fenced-block line",
                "the returned `level` values are `[2, 3, 4, 5, 6]` in that order",
                "every returned `id` equals `slugifyHeadingText(entry.text)` for all `5` entries"
              ],
              "must_not_observe": [
                "`6` entries returned (the phantom fenced-block heading included)",
                "`0` entries returned in total (an empty-array stub)",
                "an entry whose `id` is the empty string"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "maps_to_ac": "AC-1",
      "description": "Every committed corpus pair satisfies slugifyHeadingText(input) === expected, over at least 22 pairs.",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 the ported algorithm reproduces every corpus pair\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "maps_to_ac": "AC-2",
      "description": "snake_case_ids -> snakecaseids, _emphasised_ heading -> emphasised-heading, a_b_c_d -> abc_d.",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 the markdown pre-strip is kept verbatim\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "maps_to_ac": "AC-3",
      "description": "An emoji-only and a punctuation-only heading each return 'section', never the empty string.",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 an unsluggable heading falls back to section\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "maps_to_ac": "AC-4",
      "description": "documentHeadings returns 5 entries for the fixture and 0 for the fenced-block line, ids equal to slugifyHeadingText.",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/lib/heading-slugs.test.ts -t \"READ04-001 documentHeadings parses rather than scans\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (no locked flow owns this spec): on the built Worker's /d/share-e2e-plain every h2-h6 carries a non-empty id and a matching HeadingAnchor, with at least one h3 and one h4 among them.",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep \"READ04-001 h2 through h6 all carry ids and anchors\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC: the Worker's response for document 11 contains id=\"\" zero times and href=\"#\" zero times over at least 22 heading ids.",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep \"READ04-001 no empty ids and no dead anchors\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC: every in-body a[href^='#'] fragment (excluding footnote refs and citations) resolves via document.getElementById, over a non-empty collected set. Also proven end-to-end by READ04-005 AC-3.",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-ids.spec.ts --project=chromium --grep \"READ04-001 in-body jump-link fragments resolve to real headings\""
    }
  ]
}
-->
