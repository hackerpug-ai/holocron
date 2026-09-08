# PLAT-009: Give the origin's `slugifyText` a `|| 'section'` fallback, and re-prove the sprint29 byte-frozen comparator

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `mastra-implementer` · **Type:** FEATURE · **Points:** 1 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** 9bab00b547c26fd3589f8caa6f46db7b4283135c · **Priority:** P1
> **Proposed By:** `mastra-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Close the fifth divergence on the authority side. `slugifyText` can return the empty string, so an emoji-only or all-punctuation heading gets `id=""` on the origin and its own jump links get `href="#"` — while the web reader already falls back to `section`. A verbatim port of the origin's function would therefore REGRESS the web reader from an addressable id to none, so the origin grows the fallback the web reader already has, and the two become byte-identical including the empty case.

**Success state.** `slugifyText` is a total function; an unsluggable heading renders `id="section"` and its jump link renders `href="#section"` on the running origin; every previously non-empty id is byte-identical before and after; and the sprint29 comparator still renders at exactly 4026 bytes with the committed sha256, proven against the unmodified baseline file.


## Critical constraints

**MUST**
- Append `|| 'section'` to `slugifyText`'s return expression at packages/platform/src/http/article.ts and change nothing else in that function.
- Re-prove the frozen comparator before closing: `articleHtml` output for the seeded document-1 shape is exactly 4026 bytes with the committed sha256, asserted against the committed baseline file rather than a hardcoded literal.
- Capture the 14 `share-e2e-long` heading ids from the running origin BEFORE the edit and diff them against the same capture AFTER.

**NEVER**
- NEVER regenerate `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`. If the bytes move, the edit is wrong — the fixture is not.
- NEVER edit, soften or skip any PLAT-006 assertion.
- NEVER alter slugifyText's character class, its whitespace collapse, its trim or its markdown-strip prefix. Only the empty-result tail changes.
- NEVER apply the fallback at the call sites. It must live inside `slugifyText` so BOTH the heading branch (article.ts:448) and the fragment-href branch (article.ts:557) inherit it.

**STRICTLY**
- RULING, carried from the round-1 gate_ruling and reaffirmed by the operator: sprint 02's PLAT-006 constraint line `articleHtml() AND notFoundHtml() MUST NOT BE EDITED AT ALL` is SHORTHAND for the invariant it protects, which is PLAT-006's own AC-5 — output length exactly 4026 and sha256 equal to the committed value. The discipline is `edit only if AC-5 still passes`, not `never open the file`. A literal never-open reading makes the sprint impossible to finish honestly. Record this reconciliation in the doc comment of the assertion you add, not only in the commit message.
- PROVEN SAFE, do not re-derive: document 1's seeded body is one heading-free, link-free sentence, so `slugifyText` is never invoked in its render path. Measured at HEAD — `articleHtml` on that shape emits 4,026 bytes containing 0 ` id="` attributes, 0 `<h2`..`<h6` elements and 0 `<a href="#` anchors. The fallback cannot reach it.
- No circulating link can depend on the old behaviour: an empty id was never addressable, and an `href="#"` never navigated anywhere.
- TIER RULING (operator, round 3): AC-1..AC-4 are `test_tier: unit` because their subject is `articleHtml`, a pure ArticleDoc-to-string template with zero I/O — PLAT-006's own declared justification in this same file. This is NOT permission to relabel a live-service assertion: every live observation this task owes is still owed, against the REAL origin on 127.0.0.1:4111, as TC-1/TC-2/TC-4/TC-5/TC-6, gates G-2/G-3, and human gate steps 5 and 6. Deleting any of those to lean on the unit tier is the reward-hack the anti-stub rule names.

## Acceptance criteria

#### AC-1 — An unsluggable heading becomes addressable instead of emitting an empty id

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** `articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the exact justification PLAT-006 recorded in this same file for AC-1..AC-5. The live-origin half of this task is proven at integration tier by AC-2, AC-3 and TC-1..TC-5 against the real Hono service on 127.0.0.1:4111.
> **VERIFICATION_SERVICE:** the real exported `articleHtml` from packages/platform/src/http/article.ts (no mock, no stub, no test double)

**GIVEN** the exported `articleHtml` and an `ArticleDoc` whose only heading is `## 🚀` with an in-body `[go there](#🚀)` link
**WHEN** `articleHtml` renders it
**THEN** the heading carries `id="section"` and the jump link carries `href="#section"`, where HEAD emits `id=""` and `href="#"`

- **TEST_FILE:** `packages/platform/tests/integration/service/article-provenance-projection.test.ts`
- **TEST_FUNCTION:** `PLAT-009 AC-1: an unsluggable heading renders id=section and its jump link renders href=#section`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-009 AC-1: an unsluggable heading renders id=section and its jump link renders href=#section"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-009-1",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real exported `articleHtml` from packages/platform/src/http/article.ts (no mock, no stub, no test double)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "`slugifyText` is left unchanged, so the heading keeps its empty `id=\"\"` and the link keeps `href=\"#\"`",
      "the fallback is applied at the call site instead of inside `slugifyText`, so the fragment-href branch at article.ts:557 is missed and the link stays `href=\"#\"`",
      "the test asserts against a hardcoded expected string rather than calling the real `articleHtml`, i.e. a static shell",
      "the fallback is a wrong constant such as the empty string or `heading`, which leaves the id unaddressable or breaks the web reader's incumbent `section` value"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "unsluggable-heading-doc",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Call the real exported `articleHtml` on the literal ArticleDoc and read the rendered string"
        ]
      },
      "end_state": {
        "must_observe": [
          "the output contains `<h2 id=\"section\">` exactly `1` time",
          "the output contains `href=\"#section\"` exactly `1` time",
          "the output contains `id=\"\"` exactly `0` times",
          "the output contains `href=\"#\"` exactly `0` times",
          "the fallback value is `section`, byte-identical to the web reader's incumbent `|| \"section\"` tail at DocumentBody.tsx:35"
        ],
        "must_not_observe": [
          "`id=\"\"` still present, the HEAD signature",
          "`href=\"#\"` still present",
          "an empty rendered string"
        ]
      }
    },
    {
      "start_ref": "unsluggable-heading-doc",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Call the real exported `articleHtml` on a doc whose content is `## Real Heading\\n\\n## 🚀` — a sluggable heading beside an unsluggable one"
        ]
      },
      "end_state": {
        "must_observe": [
          "the sluggable heading renders `id=\"real-heading\"`",
          "the unsluggable heading renders `id=\"section\"`",
          "the two ids differ — `real-heading` is not `section` — so the fallback swallowed `0` real slugs"
        ],
        "must_not_observe": [
          "both headings rendering `id=\"section\"`",
          "`0` heading elements in the output",
          "an empty id on either heading"
        ]
      }
    }
  ],
  "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the exact justification PLAT-006 recorded in this same file for AC-1..AC-5. The live-origin half of this task is proven at integration tier by AC-2, AC-3 and TC-1..TC-5 against the real Hono service on 127.0.0.1:4111."
}
```
</details>

#### AC-2 — The sprint29 byte-frozen comparator is re-proved against the committed baseline

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** `articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6.
> **VERIFICATION_SERVICE:** the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)

**GIVEN** the `|| 'section'` edit landed in `slugifyText`, and the committed sprint29 baseline fixture
**WHEN** `articleHtml` is called on the frozen comparator ArticleDoc
**THEN** its output is still exactly 4026 bytes with the sha256 recorded in the committed baseline, and that baseline file is byte-unchanged

- **TEST_FILE:** `packages/platform/tests/integration/service/article-provenance-projection.test.ts`
- **TEST_FUNCTION:** `renders the frozen comparator at exactly 4026 bytes and the committed sha256`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "renders the frozen comparator at exactly 4026 bytes and the committed sha256"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-009-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the edit changes `slugifyText`'s lowercase / `[^\\w\\s-]` / `\\s+` / collapse / trim pipeline instead of only appending the fallback, moving the incumbent grammar",
      "the edit touches `articleHtml`'s template or `escapeHtml`, changing the byte count",
      "the baseline JSON is regenerated to match a new output instead of the output being kept stable — the pin deleted rather than satisfied",
      "the comparator assertion is skipped or its expected value softened to a range"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "frozen-comparator",
      "action": {
        "actor": "cli_user",
        "steps": [
          "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"renders the frozen comparator at exactly 4026 bytes and the committed sha256\""
        ]
      },
      "end_state": {
        "must_observe": [
          "`articleHtml(FROZEN_COMPARATOR_DOC).length` is exactly `4026`",
          "its sha256 is `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`",
          "that expected value is READ from `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`, not hardcoded in the test",
          "`git status --porcelain packages/platform/tests/fixtures/sprint29/` prints `0` lines"
        ],
        "must_not_observe": [
          "a byte length other than `4026`",
          "a regenerated or modified baseline fixture",
          "a skipped comparator assertion",
          "an empty rendered string"
        ]
      }
    }
  ],
  "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
}
```
</details>

#### AC-3 — No id that was already non-empty moves — the 14 committed long-form heading ids are pinned

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** `articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6.
> **VERIFICATION_SERVICE:** the real exported `articleHtml` over the committed long-form fixture bytes (no mock, no stub, no test double)

**GIVEN** the 14 `## ` heading texts read from the committed long-form fixture
**WHEN** `articleHtml` renders a document built from those 14 heading texts, after the fallback lands
**THEN** it emits exactly 14 ids, every one non-empty, none equal to `section`, and the 11 that PLAT-007 does not touch are byte-identical to their committed values

- **TEST_FILE:** `packages/platform/tests/integration/service/article-provenance-projection.test.ts`
- **TEST_FUNCTION:** `PLAT-009 AC-3: the empty-slug fallback changes none of the 14 committed long-form heading ids`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "PLAT-009 AC-3: the empty-slug fallback changes none of the 14 committed long-form heading ids"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-009-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real exported `articleHtml` over the committed long-form fixture bytes (no mock, no stub, no test double)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the fallback is applied unconditionally rather than only on the empty result, rewriting every id to `section`",
      "the markdown-strip prefix or the character class is edited alongside the fallback, silently moving circulating links",
      "the expected ids are computed by calling the same slugifier under test instead of read from the committed literal list, making the comparison a tautology",
      "the heading texts are hardcoded in the test rather than read from the committed fixture, so a fixture edit is not detected"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "long-form-committed-headings",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Read the 14 `## ` heading texts from packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md",
          "Call the real exported `articleHtml` on a doc built from those headings and collect every `<hN id>` in document order"
        ]
      },
      "end_state": {
        "must_observe": [
          "the id list has exactly `14` entries and `new Set(ids).size` is also `14`",
          "`ids.filter(id => id === '').length` is `0`",
          "`ids.filter(id => id === 'section').length` is `0`",
          "the list contains `why-inference-cost-curves-decide-where-models-run`, `memory-bandwidth-the-quiet-ceiling`, `cold-starts-caches-and-the-long-tail` and `a-practical-method-for-drawing-your-own-curve`, byte-identical to their committed values",
          "the 11 ids PLAT-007 does not touch are compared against a COMMITTED literal array, not a recomputed one"
        ],
        "must_not_observe": [
          "`0` ids collected, which would make the comparison vacuously true",
          "any id rewritten to `section`",
          "an id count other than `14`",
          "an empty rendered string"
        ]
      }
    }
  ],
  "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
}
```
</details>

#### AC-4 — PLAT-006's `MUST NOT BE EDITED AT ALL` is discharged as its AC-5 invariant, in writing

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `unit`
> **UNIT_TEST_JUSTIFIED:** `articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6.
> **VERIFICATION_SERVICE:** the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)

**GIVEN** sprint 02's PLAT-006 constraint line, which read literally forbids opening `article.ts` at all
**WHEN** this task opens `article.ts` to append the fallback
**THEN** the task closes only if PLAT-006 AC-4 and AC-5 both still pass unedited, and the reconciliation is recorded in the file's doc comment

- **TEST_FILE:** `packages/platform/tests/integration/service/article-provenance-projection.test.ts`
- **TEST_FUNCTION:** `renders docs differing only in publishedAt byte-identically`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t "renders docs differing only in publishedAt byte-identically"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-009-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "PLAT-006's AC-4 or AC-5 is edited, softened or skipped to let the change through, i.e. the invariant is removed rather than satisfied",
      "the reconciliation is asserted in prose only, with no re-run of the two assertions it claims to preserve",
      "the byte-freeze is proven against a hardcoded 4026 rather than the committed baseline file, so a stale fixture passes",
      "the publishedAt-invariance assertion is deleted as collateral"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "frozen-comparator",
      "action": {
        "actor": "cli_user",
        "steps": [
          "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts"
        ]
      },
      "end_state": {
        "must_observe": [
          "the whole file reports `0 failed` and `0 skipped`, with PLAT-006 AC-1..AC-5 all executing",
          "`articleHtml(withPublishedAt)` still equals `articleHtml(without)` byte-for-byte",
          "the doc comment records that PLAT-006's constraint is discharged as its own AC-5 invariant — output length exactly `4026` and the committed sha256 — not as a never-open rule"
        ],
        "must_not_observe": [
          "`0` PLAT-006 assertions executed",
          "any removed or skipped assertion in the diff",
          "a softened matcher replacing the byte equality"
        ]
      }
    }
  ],
  "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
}
```
</details>

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The live origin still serves the frozen comparator at exactly 4026 bytes after the edit. | AC-2 | `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c   # expects: 4026` |
| TC-2 | Its sha256 still equals the committed sprint29 baseline value. | AC-2 | `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1   # expects: 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9` |
| TC-3 | The fourteen long-form ids the origin mints are unchanged by the edit. | AC-3 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-long | grep -o 'id="[^"]*"' > /tmp/after.txt; diff /tmp/before.txt /tmp/after.txt   # expects: no output, and `wc -l < /tmp/after.txt` prints 14` |
| TC-4 | The origin no longer emits an empty heading id on the corpus-carrying document. | AC-1 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'id=""'   # expects: 0   (RED baseline with PLAT-008's corpus present and this task absent: 1)` |
| TC-5 | The origin's own jump link for the unsluggable heading now carries a real fragment. | AC-1 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'href="#section"'   # expects: 1   (RED baseline: 0, the link renders href="#")` |
| TC-6 | Every PLAT-006 assertion still runs and passes with none removed. | AC-4 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts   # expects: 0 failed, 0 skipped, 0 todo` |
| TC-7 | The committed baseline fixture was not regenerated to make the comparator pass. | AC-2 | `git status --porcelain packages/platform/tests/fixtures/sprint29/   # expects: no output` |
| TC-8 | No assertion was deleted or weakened in the file that owns the freeze. | AC-4 | `git diff -U0 packages/platform/tests/integration/service/article-provenance-projection.test.ts | grep -cE '^\+.*(toBeGreaterThan|toBeLessThan|toContain|expect\.any|\.skip|\.todo|toBeTruthy)'   # expects: 0` |

## Reading list

- packages/platform/src/http/article.ts lines 571-586 — `slugifyText`; the fallback is a tail on the final `.replace(/^-+|-+$/g, '')`
- packages/platform/src/http/article.ts lines 437-447 and 553-561 — the two call sites that inherit the fallback: heading ids and in-body `[label](#frag)` hrefs
- packages/web/components/organisms/DocumentBody.tsx lines 30-37 — the web reader's incumbent `|| "section"` tail this task matches
- packages/platform/tests/integration/service/article-provenance-projection.test.ts lines 1-64 and 98-125 — the file header's UNIT_TEST_JUSTIFIED precedent, `FROZEN_COMPARATOR_DOC`, and PLAT-006 AC-4/AC-5
- packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json — 4026 / 8774761a…12b9 / provenance `immutable-pre-freeze-article-baseline`
- .spec/prds/web-client/tasks/sprint-02-.../PLAT-006-...md — the `MUST NOT BE EDITED AT ALL` line this task reconciles

## Guardrails

**WRITE-ALLOWED**
- packages/platform/src/http/article.ts (MODIFY — slugifyText's return tail only)
- packages/platform/tests/integration/service/article-provenance-projection.test.ts (MODIFY — ADD PLAT-009 assertions; edit no PLAT-006 assertion)

**WRITE-PROHIBITED**
- packages/platform/tests/fixtures/sprint29/** (the frozen comparator)
- packages/platform/src/db/seed-e2e.ts (PLAT-008 owns it this wave)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts and packages/platform/src/db/fixtures/** (PLAT-007 / PLAT-008)
- packages/web/**
- .spec/scenarios/** (operator ruling 3)

## Design

**References**
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#48

**Interaction notes.** No visual change on any existing page. The reader-visible delta appears only on PLAT-008's corpus: the `🚀` heading becomes addressable and its `Jump to` link stops being an inert `#`.

**Pattern.** Close the divergence on the AUTHORITY side so the copy needs no local exception — the origin is normative and the web copy may not be improved.

**Pattern source.** `Consolidation ruling 6 (5-0) plus ROADMAP.md:191's rehypeAssetUrls precedent: port the function and build the pin, do not fork the behaviour.`

**Anti-pattern.** Porting the origin's function to the web reader with a local `|| 'section'` patched on top. That leaves two functions that differ on one input class and re-creates risk 48 in miniature, which is exactly what the byte-identical requirement exists to prevent.

## Verification gates

- G-1: `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts` — 0 failed, 0 skipped, 0 todo, with PLAT-006 AC-1..AC-5 all executing.  _(service: real `articleHtml` + the committed baseline)_
- G-2: `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` prints 4026 and its sha256 matches the committed value.  _(service: real origin 4111 + real Postgres)_
- G-3: the before/after capture of `share-e2e-long`'s 14 heading ids diffs to 0 lines.  _(service: real origin 4111)_
- G-4: `git status --porcelain packages/platform/tests/fixtures/sprint29/` prints nothing.  _(service: git working tree)_
- G-5: `git diff --name-only` lists only the two paths from `write_allowed`.  _(service: git working tree)_
- G-6: `pnpm lint` and `pnpm typecheck` clean.  _(service: biome + tsgo)_

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ['origin:slugifyText is a total function — it can never return the empty string', 'origin:in-body fragment hrefs for unsluggable headings resolve to `#section` instead of `#`']
- **consumes:** —

**Boundary contracts**
- packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json stays byte-valid: 4026 bytes, sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9, and the file is NOT regenerated
- PLAT-006 AC-4 (articleHtml ignores publishedAt) and AC-5 (the frozen comparator) both still pass with their assertions unedited
- slugifyText's markdown-strip prefix and its lowercase / `[^\w\s-]` / `\s+` / collapse / trim pipeline are UNCHANGED — the incumbent grammar baked into circulating links must not move
- all 14 existing `share-e2e-long` heading ids and all of PLAT-008's non-empty corpus ids are unchanged by the edit
- the fallback value is `section`, byte-identical to the web reader's incumbent `|| "section"` at DocumentBody.tsx:35, so the two implementations become byte-identical INCLUDING the empty case and the later port carries no local exception
- `packages/platform/src/db/seed-e2e.ts` and `seed-e2e.test.ts` are NOT touched — PLAT-008 and PLAT-007 own them in this same wave

## Coding standards

- Biome formatting; no new dependency; no change to imports.
- One expression changes. The diff on `article.ts` should be a single line.
- New assertions are appended in their own `describe('PLAT-009: ...')` block below the PLAT-006 blocks; the existing blocks are not reordered or reindented.

## Dependencies

- **depends_on:** —
- **blocks:** ['PLAT-008', 'READ04-001', 'READ04-004']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-009",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seed_command": "pnpm seed:e2e --json",
    "origin_command": "bun packages/platform/src/index.ts   # 127.0.0.1:4111",
    "unsluggable-heading-doc": {
      "description": "A literal `ArticleDoc` whose `content` is `## 🚀\\n\\nA paragraph with a [go there](#🚀) jump link.` — a heading whose every character is deleted by the origin's `[^\\w\\s-]` pass, so `slugifyText` returns the empty string and the origin emits `id=\"\"` and `href=\"#\"`",
      "seed_method": "cli",
      "records": [
        "`articleHtml` is called on the literal doc through its real exported entry point, with no mock and no I/O",
        "at HEAD the rendered fragment contains `<h2 id=\"\">` exactly 1 time",
        "at HEAD the rendered fragment contains `href=\"#\"` exactly 1 time"
      ]
    },
    "frozen-comparator": {
      "description": "Seeded document 1 at token `e2e-share-token-00000000-0000-4000-8000-000000000001`, whose body is the single line `Seeded e2e document #1 in category research for Maestro Zero reads.` — 0 headings, 0 markdown links, so `slugifyText` is never invoked in its render path. Its `articleHtml` output is the frozen mk6 cutover comparator: 4,026 bytes, sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9",
      "seed_method": "cli",
      "records": [
        "`packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json` pins `byteLength` 4026 and that sha256",
        "MEASURED at HEAD: the rendered output contains `0` ` id=\"` attributes, `0` `<h2`..`<h6` elements and `0` `<a href=\"#` anchors",
        "`curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` prints `4026`"
      ]
    },
    "long-form-committed-headings": {
      "description": "The 14 `## ` heading texts committed in packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md, and the 14 ids they mint — the incumbent slug grammar baked into every circulating link. All 14 are non-empty and unique, and none is reachable by an empty-string fallback.",
      "seed_method": "cli",
      "records": [
        "`grep -c '^## ' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` prints `14`",
        "the committed expected ids include `why-inference-cost-curves-decide-where-models-run` and `memory-bandwidth-the-quiet-ceiling`",
        "the live-origin cross-check remains TC-4: `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-long | grep -o 'id=\"[^\"]*\"'` captured BEFORE and AFTER the edit, diffing to 0 lines"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the exported `articleHtml` and an `ArticleDoc` whose only heading is `## 🚀` with an in-body `[go there](#🚀)` link WHEN `articleHtml` renders it THEN the heading carries `id=\"section\"` and the jump link carries `href=\"#section\"`, where HEAD emits `id=\"\"` and `href=\"#\"`",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "PLAT-009 AC-1: an unsluggable heading renders id=section and its jump link renders href=#section",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-009 AC-1: an unsluggable heading renders id=section and its jump link renders href=#section\"",
      "test_tier": "unit",
      "verification_service": "the real exported `articleHtml` from packages/platform/src/http/article.ts (no mock, no stub, no test double)",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-009-1",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real exported `articleHtml` from packages/platform/src/http/article.ts (no mock, no stub, no test double)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "`slugifyText` is left unchanged, so the heading keeps its empty `id=\"\"` and the link keeps `href=\"#\"`",
            "the fallback is applied at the call site instead of inside `slugifyText`, so the fragment-href branch at article.ts:557 is missed and the link stays `href=\"#\"`",
            "the test asserts against a hardcoded expected string rather than calling the real `articleHtml`, i.e. a static shell",
            "the fallback is a wrong constant such as the empty string or `heading`, which leaves the id unaddressable or breaks the web reader's incumbent `section` value"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unsluggable-heading-doc",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Call the real exported `articleHtml` on the literal ArticleDoc and read the rendered string"
              ]
            },
            "end_state": {
              "must_observe": [
                "the output contains `<h2 id=\"section\">` exactly `1` time",
                "the output contains `href=\"#section\"` exactly `1` time",
                "the output contains `id=\"\"` exactly `0` times",
                "the output contains `href=\"#\"` exactly `0` times",
                "the fallback value is `section`, byte-identical to the web reader's incumbent `|| \"section\"` tail at DocumentBody.tsx:35"
              ],
              "must_not_observe": [
                "`id=\"\"` still present, the HEAD signature",
                "`href=\"#\"` still present",
                "an empty rendered string"
              ]
            }
          },
          {
            "start_ref": "unsluggable-heading-doc",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Call the real exported `articleHtml` on a doc whose content is `## Real Heading\\n\\n## 🚀` — a sluggable heading beside an unsluggable one"
              ]
            },
            "end_state": {
              "must_observe": [
                "the sluggable heading renders `id=\"real-heading\"`",
                "the unsluggable heading renders `id=\"section\"`",
                "the two ids differ — `real-heading` is not `section` — so the fallback swallowed `0` real slugs"
              ],
              "must_not_observe": [
                "both headings rendering `id=\"section\"`",
                "`0` heading elements in the output",
                "an empty id on either heading"
              ]
            }
          }
        ],
        "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the exact justification PLAT-006 recorded in this same file for AC-1..AC-5. The live-origin half of this task is proven at integration tier by AC-2, AC-3 and TC-1..TC-5 against the real Hono service on 127.0.0.1:4111."
      },
      "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the exact justification PLAT-006 recorded in this same file for AC-1..AC-5. The live-origin half of this task is proven at integration tier by AC-2, AC-3 and TC-1..TC-5 against the real Hono service on 127.0.0.1:4111."
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the `|| 'section'` edit landed in `slugifyText`, and the committed sprint29 baseline fixture WHEN `articleHtml` is called on the frozen comparator ArticleDoc THEN its output is still exactly 4026 bytes with the sha256 recorded in the committed baseline, and that baseline file is byte-unchanged",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "renders the frozen comparator at exactly 4026 bytes and the committed sha256",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"renders the frozen comparator at exactly 4026 bytes and the committed sha256\"",
      "test_tier": "unit",
      "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-009-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the edit changes `slugifyText`'s lowercase / `[^\\w\\s-]` / `\\s+` / collapse / trim pipeline instead of only appending the fallback, moving the incumbent grammar",
            "the edit touches `articleHtml`'s template or `escapeHtml`, changing the byte count",
            "the baseline JSON is regenerated to match a new output instead of the output being kept stable — the pin deleted rather than satisfied",
            "the comparator assertion is skipped or its expected value softened to a range"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "frozen-comparator",
            "action": {
              "actor": "cli_user",
              "steps": [
                "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"renders the frozen comparator at exactly 4026 bytes and the committed sha256\""
              ]
            },
            "end_state": {
              "must_observe": [
                "`articleHtml(FROZEN_COMPARATOR_DOC).length` is exactly `4026`",
                "its sha256 is `8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`",
                "that expected value is READ from `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`, not hardcoded in the test",
                "`git status --porcelain packages/platform/tests/fixtures/sprint29/` prints `0` lines"
              ],
              "must_not_observe": [
                "a byte length other than `4026`",
                "a regenerated or modified baseline fixture",
                "a skipped comparator assertion",
                "an empty rendered string"
              ]
            }
          }
        ],
        "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
      },
      "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the 14 `## ` heading texts read from the committed long-form fixture WHEN `articleHtml` renders a document built from those 14 heading texts, after the fallback lands THEN it emits exactly 14 ids, every one non-empty, none equal to `section`, and the 11 that PLAT-007 does not touch are byte-identical to their committed values",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "PLAT-009 AC-3: the empty-slug fallback changes none of the 14 committed long-form heading ids",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"PLAT-009 AC-3: the empty-slug fallback changes none of the 14 committed long-form heading ids\"",
      "test_tier": "unit",
      "verification_service": "the real exported `articleHtml` over the committed long-form fixture bytes (no mock, no stub, no test double)",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-009-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real exported `articleHtml` over the committed long-form fixture bytes (no mock, no stub, no test double)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the fallback is applied unconditionally rather than only on the empty result, rewriting every id to `section`",
            "the markdown-strip prefix or the character class is edited alongside the fallback, silently moving circulating links",
            "the expected ids are computed by calling the same slugifier under test instead of read from the committed literal list, making the comparison a tautology",
            "the heading texts are hardcoded in the test rather than read from the committed fixture, so a fixture edit is not detected"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "long-form-committed-headings",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Read the 14 `## ` heading texts from packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md",
                "Call the real exported `articleHtml` on a doc built from those headings and collect every `<hN id>` in document order"
              ]
            },
            "end_state": {
              "must_observe": [
                "the id list has exactly `14` entries and `new Set(ids).size` is also `14`",
                "`ids.filter(id => id === '').length` is `0`",
                "`ids.filter(id => id === 'section').length` is `0`",
                "the list contains `why-inference-cost-curves-decide-where-models-run`, `memory-bandwidth-the-quiet-ceiling`, `cold-starts-caches-and-the-long-tail` and `a-practical-method-for-drawing-your-own-curve`, byte-identical to their committed values",
                "the 11 ids PLAT-007 does not touch are compared against a COMMITTED literal array, not a recomputed one"
              ],
              "must_not_observe": [
                "`0` ids collected, which would make the comparison vacuously true",
                "any id rewritten to `section`",
                "an id count other than `14`",
                "an empty rendered string"
              ]
            }
          }
        ],
        "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
      },
      "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN sprint 02's PLAT-006 constraint line, which read literally forbids opening `article.ts` at all WHEN this task opens `article.ts` to append the fallback THEN the task closes only if PLAT-006 AC-4 and AC-5 both still pass unedited, and the reconciliation is recorded in the file's doc comment",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/article-provenance-projection.test.ts",
      "test_function": "renders docs differing only in publishedAt byte-identically",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts -t \"renders docs differing only in publishedAt byte-identically\"",
      "test_tier": "unit",
      "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-009-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real exported `articleHtml` + the committed sprint29 baseline fixture (no mock, no stub, no test double)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "PLAT-006's AC-4 or AC-5 is edited, softened or skipped to let the change through, i.e. the invariant is removed rather than satisfied",
            "the reconciliation is asserted in prose only, with no re-run of the two assertions it claims to preserve",
            "the byte-freeze is proven against a hardcoded 4026 rather than the committed baseline file, so a stale fixture passes",
            "the publishedAt-invariance assertion is deleted as collateral"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "frozen-comparator",
            "action": {
              "actor": "cli_user",
              "steps": [
                "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts"
              ]
            },
            "end_state": {
              "must_observe": [
                "the whole file reports `0 failed` and `0 skipped`, with PLAT-006 AC-1..AC-5 all executing",
                "`articleHtml(withPublishedAt)` still equals `articleHtml(without)` byte-for-byte",
                "the doc comment records that PLAT-006's constraint is discharged as its own AC-5 invariant — output length exactly `4026` and the committed sha256 — not as a never-open rule"
              ],
              "must_not_observe": [
                "`0` PLAT-006 assertions executed",
                "any removed or skipped assertion in the diff",
                "a softened matcher replacing the byte equality"
              ]
            }
          }
        ],
        "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
      },
      "unit_test_justified": "`articleHtml` is a pure ArticleDoc-to-string template with zero I/O, zero network and zero database — the identical UNIT_TEST_JUSTIFIED that PLAT-006 already declared in this same file for its AC-1..AC-5. The live-service half of this invariant is NOT dropped: it stays as TC-1/TC-2/TC-4 against the real origin on 127.0.0.1:4111, as verification gates G-2/G-3, and as human gate step 6."
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The live origin still serves the frozen comparator at exactly 4026 bytes after the edit.",
      "maps_to_ac": "AC-2",
      "verify": "curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c   # expects: 4026"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Its sha256 still equals the committed sprint29 baseline value.",
      "maps_to_ac": "AC-2",
      "verify": "curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1   # expects: 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The fourteen long-form ids the origin mints are unchanged by the edit.",
      "maps_to_ac": "AC-3",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-long | grep -o 'id=\"[^\"]*\"' > /tmp/after.txt; diff /tmp/before.txt /tmp/after.txt   # expects: no output, and `wc -l < /tmp/after.txt` prints 14"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The origin no longer emits an empty heading id on the corpus-carrying document.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'id=\"\"'   # expects: 0   (RED baseline with PLAT-008's corpus present and this task absent: 1)"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The origin's own jump link for the unsluggable heading now carries a real fragment.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'href=\"#section\"'   # expects: 1   (RED baseline: 0, the link renders href=\"#\")"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "Every PLAT-006 assertion still runs and passes with none removed.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/article-provenance-projection.test.ts   # expects: 0 failed, 0 skipped, 0 todo"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The committed baseline fixture was not regenerated to make the comparator pass.",
      "maps_to_ac": "AC-2",
      "verify": "git status --porcelain packages/platform/tests/fixtures/sprint29/   # expects: no output"
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "No assertion was deleted or weakened in the file that owns the freeze.",
      "maps_to_ac": "AC-4",
      "verify": "git diff -U0 packages/platform/tests/integration/service/article-provenance-projection.test.ts | grep -cE '^\\+.*(toBeGreaterThan|toBeLessThan|toContain|expect\\.any|\\.skip|\\.todo|toBeTruthy)'   # expects: 0"
    }
  ]
}
-->

## Amendments

### Amendment 1 (cycle 1, 2026-09-07) — live-origin exact-byte gate TC-1/TC-2/G-2

**Original criterion.** After `pnpm seed:e2e`, a live origin serves the sprint29 comparator token
at exactly 4026 bytes with sha256 `8774761a…` (byte-equal to
`packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`).

**Probe evidence (reviewer, cycle 1).** Independently re-seeded `holocron_nonprod` and ran a fresh
origin on :4114: `curl …/article/e2e-share-token-…0001 | wc -c` = **4030** (required 4026); sha256 =
`04f693…` (required `8774761a…`). Reproduced **identically on the pre-edit baseline commit's
`article.ts`** on the same server — the divergence is pre-existing and unrelated to this task's
edit. Root cause: `packages/platform/src/db/seed-e2e.ts` inserts the comparator row with
`created_at = now()` while the frozen baseline was captured with `createdAt = Date.UTC(2026, 7, 2)`
(proven by `FROZEN_COMPARATOR_DOC`, article-provenance-projection.test.ts:44), so the rendered
date string tracks the calendar. `seed-e2e.ts` is write-prohibited for this task.

**Replacement real criterion.** The live origin's response for the comparator token is
**byte-identical (length + sha256) before vs after this task's edit**, on the same freshly seeded
database and same-day server runs — proven by both implementer and reviewer — AND the unit-level
frozen comparator (PLAT-006 AC-5: `articleHtml(FROZEN_COMPARATOR_DOC)` at exactly 4026 bytes /
committed sha256) passes unedited. No mock introduced; the exact live literal is restored
date-independently by follow-up task **FIX-PLAT-009-1** (pins the row's `created_at` to
`2026-08-02T00:00:00Z`), which carries the literal as its own AC-1.
