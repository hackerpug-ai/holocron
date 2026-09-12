# TASK: READ06-001 — Sprint-06 lane part 1 — the twelve circulating links resolve unchanged and a freshly minted URL matches the documented shape

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** FEATURE · **Points:** 5 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** 6de99e1d1e8706fb658efda155190456566ee0d3
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Author the AC-1 core flow: twelve tokens in the shapes the platform mints are each fetched ONCE against the rewritten reader and every one returns 200 carrying the SAME document it served before, at the same `/d/<token>` address, with no redirect that changes the path shape. The fixture module publishes the twelve as a committed JSON manifest so gate step 2 can read them at a shell without booting Playwright.

## Why

Success state: the locked `run_cmd` exits 0 with `1 passed`; the declared artifact carries `tokensChecked: 12`, twelve `200` statuses, `pathShapeChangingRedirects: 0`, `legacyDocumentIdStable: true` and a `mintedUrl` beginning `https://docs.holocrnlib.com/d/`; both governed checkers print PASS. AC-1 of UC-READ-06 becomes real rather than a status sweep, because every token's identity is proved against the origin's own JSON representation.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` — exit 0, 1 passed
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/circulating-links.spec.ts`
- `packages/web/e2e/sprint-06/fixtures/circulating-tokens.ts`
- `packages/web/e2e/sprint-06/fixtures/circulating-tokens.json`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-06/token-path-outcomes.spec.ts — READ06-002's, same wave
- packages/web/e2e/j-cold-forward.spec.ts — READ06-003's
- packages/platform/src/db/seed-e2e.ts — PLAT-014's
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- THE IDENTITY ORACLE IS NOT OPTIONAL AND IT IS NOT A DOCUMENT ID. `packages/platform/src/http/article.ts:34-46` selects title, content, category, date, created_at, research_type, published_at and updated_at — and NO `id`. No `/d/<token>` response on either Worker exposes a document id, and the scenario's `doc-0417` is not a uuid and is not a storable value. For EACH of the twelve the spec MUST fetch `GET {originBase}/article/<token>` with `Accept: application/json`, then assert the rendered `/d/<token>` page carries THAT document's `title` and a prose fingerprint drawn from its `content`. A status-only sweep is a WEAK_ORACLE failure and AC-1 stops being real.

- THIS CAN NEVER BE A BYTE COMPARISON. The legacy Worker proxies origin HTML; the successor serves a Next render. The bodies differ BY DESIGN. The comparison is title equality plus a normalised prose fingerprint, and the pre-cutover side comes from PLAT-015's immutable baseline — this task CONSUMES that baseline and must not re-implement it.

- THE ARTIFACT KEY `legacyDocumentIdStable` IS LOCKED BY COMMITTED GATE STEP 4 AND MUST BE EMITTED, but its VALUE is the result of the title-plus-prose-fingerprint comparison for `share-e2e-legacy`, because no document id exists to compare. Emit `legacyTitleMatch` and `legacyProseFingerprintMatch` ALONGSIDE it so the artifact is self-explaining and the key name cannot mislead a later reader into thinking an id was compared.

- NEVER include document 19 (`share-e2e-revoked`) in the twelve. READ06-002 revokes it through the real MCP wire in the SAME wave; including it makes the two flows mutually destructive and run-order-dependent. The twelve are documents 2-9 (PLAT-014's eight retokens, one of them `share-e2e-legacy`) plus 10, 11, 12 and 18.

- `circulating-tokens.json` MUST BE GENERATED from PLAT-014's exported `E2E_CIRCULATING_SHARE_TOKENS`, never hand-written. A second hand-maintained list is how the fixture and the database drift the first time the retoken map changes. This file had no owner in the first committed SPRINT.md; it is this task's.

- THE MINTED URL IS READ, NEVER CONSTRUCTED. Assert the thirteenth URL by reading `buildPublicShareUrl` (`packages/platform/src/public-docs.ts:4-6`) — CAP-BFF-04. Building the expected string inside the spec proves nothing about the product.

- BANNED PATTERNS ARE FATAL: no `page.route(`, `context.route(`, `addInitScript(`, `addCookies(`, `localStorage.setItem`, `?theme=`, `E2E_BASE_URL = "…"`, `INSERT INTO documents`, `test.skip(`, `test.fixme(`, `test.fail(`. The spec READS `E2E_BASE_URL`; it never assigns it.

## SPECIFICATION

**Objective.** Prove that no circulating link's ADDRESS or DOCUMENT changed across the rewrite, with an oracle strong enough that a static shell cannot satisfy it.

**Success state.** Twelve 200s, zero path-shape-changing redirects, every rendered page carrying the title and prose fingerprint the origin reports for that same token, and a thirteenth URL read verbatim from `buildPublicShareUrl`.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the twelve seeded circulating tokens and PLAT-015's pre-cutover baseline WHEN each is fetched once at `/d/<token>` with `redirect: 'manual'` THEN all twelve return 200, zero redirect in a way that changes the path shape, and each rendered page carries the title and prose fingerprint the origin's own `GET /article/<token>` JSON reports for that token.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`
- **TEST_FILE:** `packages/web/e2e/sprint-06/circulating-links.spec.ts`
- **TEST_FUNCTION:** `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd at 127.0.0.1:8788 + real Hono platform origin at 127.0.0.1:4111 with HOLO_ORIGIN_REQUEST_LOG=1 + real Postgres seeded by `pnpm seed:e2e --reset`
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"`
- **GATE STEPS:** 2, 4, 22

**SCENARIO**

```json
{
  "id": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rewrite introduces a new path prefix, so old tokens 404 and every circulating link is dead",
      "the token lookup is disconnected from the retokened rows, so circulating tokens resolve to nothing and the status array carries 404s",
      "the share path returns a new URL shape, breaking the promise the share tool makes to every agent session",
      "the spec is reduced to a status-only sweep with the per-token origin JSON comparison omitted \u2014 a static shell returning 200 for any token would satisfy it",
      "the twelve-token manifest is hardcoded in the spec instead of generated from the exported constant, so a retoken regression in the seed goes unnoticed"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "twelve-circulating-tokens",
      "action": {
        "actor": "api_client",
        "steps": [
          "Read the twelve tokens from packages/web/e2e/sprint-06/fixtures/circulating-tokens.json",
          "For each token: GET http://127.0.0.1:8788/d/<token> with redirect: 'manual', recording status, final path and body",
          "For each token: GET http://127.0.0.1:4111/article/<token> with Accept: application/json, recording title and a normalised prose fingerprint of content",
          "Assert the rendered page body contains that token's origin title AND its prose fingerprint",
          "Write the per-token record to the declared artifact"
        ]
      },
      "end_state": {
        "must_observe": [
          "`tokensChecked` == 12",
          "all 12 responses return HTTP 200",
          "`pathShapeChangingRedirects` == 0",
          "12 of 12 tokens have their origin title present verbatim in the rendered page body",
          "12 of 12 tokens have their origin prose fingerprint present in the rendered body",
          "`legacyDocumentIdStable` == true, backed by `legacyTitleMatch` == true and `legacyProseFingerprintMatch` == true for share-e2e-legacy",
          "the final path of every response equals `/d/<token>` for its own token, with `\"pathShapeChangingRedirects\": 0` in the artifact"
        ],
        "must_not_observe": [
          "any 404 among the twelve statuses",
          "an empty response body of 0 characters for a token the origin reports as public",
          "a final path shape other than /d/<token>",
          "0 tokens read from the manifest",
          "a 302 redirect to /sign-in on any of the twelve"
        ]
      }
    },
    {
      "start_ref": "twelve-circulating-tokens",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-legacy with Accept: text/html",
          "Extract every img src from the rendered body",
          "Fetch the first extracted asset URL against the same Worker base"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly 3 img src values in the rendered body",
          "3 of 3 src values begin with the literal `/d/share-e2e-legacy/assets/`",
          "the fetched asset response status == 200",
          "the fetched asset content-type == `image/png`"
        ],
        "must_not_observe": [
          "0 img elements in the body",
          "a literal `![` sequence surviving in the rendered prose",
          "an img src pointing at 127.0.0.1:4111",
          "an asset response of 0 bytes"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN a running platform origin with a run-scoped MCP key WHEN a thirteenth link is minted through the real `share_document` path THEN the returned URL equals `buildPublicShareUrl(token)` read from the product, matches the documented shape, and the minted token is accepted by both grammars.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`
- **TEST_FILE:** `packages/web/e2e/sprint-06/circulating-links.spec.ts`
- **TEST_FUNCTION:** `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Real Hono platform origin at 127.0.0.1:4111 driven over the real MCP wire (POST /mcp, tools/call share_document) with a run-scoped HOLO_KEY_MCP, over real Postgres
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"`
- **GATE STEPS:** 4

**SCENARIO**

```json
{
  "id": "UC-READ-06/a-freshly-minted-link-matches-the-documented-shape",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Real Hono origin over the real MCP wire + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the expected URL is CONSTRUCTED inside the spec instead of read from buildPublicShareUrl, so a wrong constant in the product passes unnoticed",
      "the share path returns a hardcoded placeholder URL rather than one derived from the minted token",
      "the minted token is generated by the test rather than by the real share_document tool, so the grammar acceptance check proves nothing about production shapes",
      "the returned shareUrl is rewritten or normalised by a caller, violating the CAP-BFF-04 pass-through contract"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "mintable-platform",
      "action": {
        "actor": "api_client",
        "steps": [
          "Drive initialize then tools/call share_document over POST http://127.0.0.1:4111/mcp with Bearer $HOLO_KEY_MCP",
          "Read the returned shareUrl and its token verbatim from the tool result",
          "Compare it against buildPublicShareUrl(token) imported from the product",
          "Test the minted token against both share-token grammars"
        ]
      },
      "end_state": {
        "must_observe": [
          "`mintedUrl` begins with the 30-character literal `https://docs.holocrnlib.com/d/`",
          "`mintedUrl` is strictly equal to buildPublicShareUrl(token) read from packages/platform/src/public-docs.ts",
          "the minted token is accepted by BOTH packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts \u2014 2 of 2",
          "the minted token draws only from [A-Za-z0-9-]"
        ],
        "must_not_observe": [
          "a mintedUrl assembled by string concatenation inside the spec",
          "a token accepted by one grammar and refused by the other",
          "an empty shareUrl on a successful share_document result"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The declared artifact reports tokensChecked 12, twelve 200 statuses and pathShapeChangingRedirects 0. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-2 | AC-1 | Every one of the twelve rendered pages carries the title the origin JSON reports for that same token. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-3 | AC-1 | Every one of the twelve rendered pages carries the prose fingerprint derived from the origin's content for that token. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-4 | AC-1 | legacyDocumentIdStable is emitted true and is backed by legacyTitleMatch and legacyProseFingerprintMatch in the same artifact. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-5 | AC-1 | share-e2e-legacy renders exactly 3 img tags, all src beginning /d/share-e2e-legacy/assets/, and the first returns 200 image/png. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-6 | AC-1 | All twelve are issued in PARALLEL against a cold cache with no warm-up, so no token depends on a cache entry a first-ever boot cannot have. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-7 | AC-2 | mintedUrl is strictly equal to buildPublicShareUrl(token) read from the product, never constructed in the spec. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-8 | AC-2 | The minted token is accepted by both real grammar modules. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-9 | AC-1 | circulating-tokens.json is generated from E2E_CIRCULATING_SHARE_TOKENS and lists exactly 12 tokens, one of them share-e2e-legacy, and never share-e2e-revoked. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` |
| TC-10 | AC-1 | Both governed policy checkers PASS on this spec with no banned pattern present. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/circulating-links.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## READING LIST

- `packages/web/e2e/sprint-05/fixtures/revocation.ts` — The fixture-module precedent: the spec carries only assertions, the fixture carries the driving.
- `packages/platform/src/http/article.ts:34-46` — Proof that no document id is selected — why the oracle is title plus prose fingerprint.
- `packages/platform/src/public-docs.ts:4-6` — buildPublicShareUrl — the value AC-2 READS rather than constructs.
- `.spec/e2e-policy/surface.json` — The governed allowlist and the banned-pattern list this spec must satisfy.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/human-flows.json` — The locked run_cmd, test path and artifact path this task must match exactly.

## DESIGN

**Pattern.** A fixture module that generates and publishes the token manifest plus the baseline comparison, and a spec that carries only assertions — the sprint-05 revocation-fixture precedent.

**Anti-pattern.** A status-only sweep. Twelve 200s prove the address survived; they do not prove the DOCUMENT survived, and a static shell would satisfy them.

**Interaction notes.**

- `circulating-tokens.json` had NO owner in the first committed SPRINT.md even though gate step 2 reads it. This task owns it and must GENERATE it from PLAT-014's exported constant.
- The artifact key `legacyDocumentIdStable` is a misnomer locked into gate step 4. It is emitted as required, but backed by the two fields that say what was actually compared.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Run the identical run_cmd against current main after `pnpm seed:e2e --reset`. `E2E_RETOKENED_SHARE_TOKENS` covers only documents 10, 11, 12, 18 and 19, so `share-e2e-legacy` does not exist and eight of the twelve requested tokens are `e2e-share-token-<uuid>` values that `packages/web/lib/share-token.ts:26` refuses — each answers 404 through `notFound()`. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/circulating-links.red.log`. The log MUST show the `expected 12 statuses of 200` assertion failing WITH 404s IN THE ARRAY; a missing-fixture crash proves nothing about the reader and is NOT accepted as the red proof.

## VERIFICATION GATES

- **core flow:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` — exit 0, 1 passed; artifact carries tokensChecked 12 and pathShapeChangingRedirects 0
- **governed surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/circulating-links.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0
- **governed coldboot:** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-06/circulating-links.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — coldboot_ok=true, exit 0
- **manifest readable at a shell:** `jq -r '.tokens[]' packages/web/e2e/sprint-06/fixtures/circulating-tokens.json | wc -l` — prints 12

## REVIEW CRITERIA

- Confirm the per-token origin JSON comparison is PRESENT and asserts title AND prose fingerprint. Without it this is a status sweep and AC-1 is not real.
- Confirm the comparison is NOT byte-wise — the two renderers differ by design, so a byte comparison could only pass if it were stubbed.
- Confirm share-e2e-revoked is NOT among the twelve. If it is, this spec and READ06-002 destroy each other in the same wave.
- Confirm circulating-tokens.json is GENERATED from the exported constant, not hand-written.
- Confirm mintedUrl is READ from buildPublicShareUrl, not assembled in the spec.
- Confirm legacyTitleMatch and legacyProseFingerprintMatch are emitted alongside legacyDocumentIdStable.

## DEPENDENCIES

- **Depends on:** PLAT-014, PLAT-015, EDGE-005, MCP-005
- **Blocks:** READ06-003

## NOTES

- DECLARED DEVIATION: the scenario's oracle 'the same document id doc-0417' IS NOT IMPLEMENTABLE. documents.id is a uuid, doc-0417 is not one, and no response exposes an id. Identity is proved by the recorded title plus prose fingerprint — strictly what a recipient experiences.

- DECLARED DEVIATION: the spec's twelve fetches run at 127.0.0.1:8788 because the seeded corpus is the only place twelve pre-rewrite tokens with recorded prior identities can exist. That the real hostname serves those addresses is observed by a human at gate step 22.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ06-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "twelve-circulating-tokens": {
      "description": "The e2e corpus after `pnpm seed:e2e --reset` at seed_version 19: twelve grammar-valid circulating share tokens across documents 2-9 (PLAT-014's eight retokens, one of them share-e2e-legacy) plus documents 10, 11, 12 and 18. Document 19's share-e2e-revoked is deliberately EXCLUDED. Thirteen grammar-valid tokens exist in total; twelve are circulating.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset --json` prints `\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
        "the grammar-valid token count query returns 13",
        "packages/web/e2e/sprint-06/fixtures/circulating-tokens.json lists exactly 12 tokens, one of them share-e2e-legacy",
        "PLAT-015 has written the immutable pre-cutover baseline recording each token's status, title and prose fingerprint"
      ]
    },
    "mintable-platform": {
      "description": "The real Hono platform origin on 127.0.0.1:4111 with a run-scoped HOLO_KEY_MCP, able to mint a fresh share link through the real share_document MCP tool over POST /mcp.",
      "seed_method": "public_api",
      "records": [
        "HOLO_KEY_MCP is non-empty in the run environment",
        "POST /mcp initialize returns a JSON-RPC result with a protocolVersion field"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the twelve seeded circulating tokens and PLAT-015's pre-cutover baseline WHEN each is fetched once at `/d/<token>` with `redirect: 'manual'` THEN all twelve return 200, zero redirect in a way that changes the path shape, and each rendered page carries the title and prose fingerprint the origin's own `GET /article/<token>` JSON reports for that token.",
      "flow_ref": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
      "test_file": "packages/web/e2e/sprint-06/circulating-links.spec.ts",
      "test_function": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\"",
      "test_tier": "e2e",
      "verification_service": "Built vinext Worker on real workerd at 127.0.0.1:8788 + real Hono platform origin at 127.0.0.1:4111 with HOLO_ORIGIN_REQUEST_LOG=1 + real Postgres seeded by `pnpm seed:e2e --reset`",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rewrite introduces a new path prefix, so old tokens 404 and every circulating link is dead",
            "the token lookup is disconnected from the retokened rows, so circulating tokens resolve to nothing and the status array carries 404s",
            "the share path returns a new URL shape, breaking the promise the share tool makes to every agent session",
            "the spec is reduced to a status-only sweep with the per-token origin JSON comparison omitted \u2014 a static shell returning 200 for any token would satisfy it",
            "the twelve-token manifest is hardcoded in the spec instead of generated from the exported constant, so a retoken regression in the seed goes unnoticed"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "twelve-circulating-tokens",
            "action": {
              "actor": "api_client",
              "steps": [
                "Read the twelve tokens from packages/web/e2e/sprint-06/fixtures/circulating-tokens.json",
                "For each token: GET http://127.0.0.1:8788/d/<token> with redirect: 'manual', recording status, final path and body",
                "For each token: GET http://127.0.0.1:4111/article/<token> with Accept: application/json, recording title and a normalised prose fingerprint of content",
                "Assert the rendered page body contains that token's origin title AND its prose fingerprint",
                "Write the per-token record to the declared artifact"
              ]
            },
            "end_state": {
              "must_observe": [
                "`tokensChecked` == 12",
                "all 12 responses return HTTP 200",
                "`pathShapeChangingRedirects` == 0",
                "12 of 12 tokens have their origin title present verbatim in the rendered page body",
                "12 of 12 tokens have their origin prose fingerprint present in the rendered body",
                "`legacyDocumentIdStable` == true, backed by `legacyTitleMatch` == true and `legacyProseFingerprintMatch` == true for share-e2e-legacy",
                "the final path of every response equals `/d/<token>` for its own token, with `\"pathShapeChangingRedirects\": 0` in the artifact"
              ],
              "must_not_observe": [
                "any 404 among the twelve statuses",
                "an empty response body of 0 characters for a token the origin reports as public",
                "a final path shape other than /d/<token>",
                "0 tokens read from the manifest",
                "a 302 redirect to /sign-in on any of the twelve"
              ]
            }
          },
          {
            "start_ref": "twelve-circulating-tokens",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-legacy with Accept: text/html",
                "Extract every img src from the rendered body",
                "Fetch the first extracted asset URL against the same Worker base"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly 3 img src values in the rendered body",
                "3 of 3 src values begin with the literal `/d/share-e2e-legacy/assets/`",
                "the fetched asset response status == 200",
                "the fetched asset content-type == `image/png`"
              ],
              "must_not_observe": [
                "0 img elements in the body",
                "a literal `![` sequence surviving in the rendered prose",
                "an img src pointing at 127.0.0.1:4111",
                "an asset response of 0 bytes"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a running platform origin with a run-scoped MCP key WHEN a thirteenth link is minted through the real `share_document` path THEN the returned URL equals `buildPublicShareUrl(token)` read from the product, matches the documented shape, and the minted token is accepted by both grammars.",
      "flow_ref": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
      "test_file": "packages/web/e2e/sprint-06/circulating-links.spec.ts",
      "test_function": "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\"",
      "test_tier": "e2e",
      "verification_service": "Real Hono platform origin at 127.0.0.1:4111 driven over the real MCP wire (POST /mcp, tools/call share_document) with a run-scoped HOLO_KEY_MCP, over real Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "UC-READ-06/a-freshly-minted-link-matches-the-documented-shape",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Real Hono origin over the real MCP wire + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the expected URL is CONSTRUCTED inside the spec instead of read from buildPublicShareUrl, so a wrong constant in the product passes unnoticed",
            "the share path returns a hardcoded placeholder URL rather than one derived from the minted token",
            "the minted token is generated by the test rather than by the real share_document tool, so the grammar acceptance check proves nothing about production shapes",
            "the returned shareUrl is rewritten or normalised by a caller, violating the CAP-BFF-04 pass-through contract"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "mintable-platform",
            "action": {
              "actor": "api_client",
              "steps": [
                "Drive initialize then tools/call share_document over POST http://127.0.0.1:4111/mcp with Bearer $HOLO_KEY_MCP",
                "Read the returned shareUrl and its token verbatim from the tool result",
                "Compare it against buildPublicShareUrl(token) imported from the product",
                "Test the minted token against both share-token grammars"
              ]
            },
            "end_state": {
              "must_observe": [
                "`mintedUrl` begins with the 30-character literal `https://docs.holocrnlib.com/d/`",
                "`mintedUrl` is strictly equal to buildPublicShareUrl(token) read from packages/platform/src/public-docs.ts",
                "the minted token is accepted by BOTH packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts \u2014 2 of 2",
                "the minted token draws only from [A-Za-z0-9-]"
              ],
              "must_not_observe": [
                "a mintedUrl assembled by string concatenation inside the spec",
                "a token accepted by one grammar and refused by the other",
                "an empty shareUrl on a successful share_document result"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The declared artifact reports tokensChecked 12, twelve 200 statuses and pathShapeChangingRedirects 0.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Every one of the twelve rendered pages carries the title the origin JSON reports for that same token.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Every one of the twelve rendered pages carries the prose fingerprint derived from the origin's content for that token.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "legacyDocumentIdStable is emitted true and is backed by legacyTitleMatch and legacyProseFingerprintMatch in the same artifact.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "share-e2e-legacy renders exactly 3 img tags, all src beginning /d/share-e2e-legacy/assets/, and the first returns 200 image/png.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "All twelve are issued in PARALLEL against a cold cache with no warm-up, so no token depends on a cache entry a first-ever boot cannot have.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "mintedUrl is strictly equal to buildPublicShareUrl(token) read from the product, never constructed in the spec.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The minted token is accepted by both real grammar modules.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "circulating-tokens.json is generated from E2E_CIRCULATING_SHARE_TOKENS and lists exactly 12 tokens, one of them share-e2e-legacy, and never share-e2e-revoked.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/circulating-links.spec.ts --project=chromium --grep \"UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite\""
    },
    {
      "id": "TC-10",
      "type": "test_criterion",
      "description": "Both governed policy checkers PASS on this spec with no banned pattern present.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/circulating-links.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    }
  ]
}
-->
