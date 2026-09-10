# TASK: DESIGN-009 — The withdrawn state as a designed reader state: two-tier copy in the product's own typography, a truthful tab title, scheme-following — moving the colour-scheme pin with it

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** DESIGN · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** b114fa0b5339e56cea58aaf3b55fe97142fd9831 (APPROVED cycle 1; merged 023b6270). Amendment-by-discovery, judged in scope by the reviewer: vinext assembles a notFound() page's head from the not-found boundary module, so the truthful tab title is carried by a static metadata export on not-found.tsx (identical literal) while page.tsx's withdrawn branch still returns exactly { title }. Baseline note: the gate-step-6 extraction prints 43 pre-change (it includes <title> text), 117 post-change — the >40 oracle holds.
> **Priority:** P0 · **Assignee:** frontend-designer · **Proposed by:** frontend-designer
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Turns the withdrawn share-link page from one 34-character line into a designed reader state: the statement 'This document is no longer shared.' promoted to the reader's title scale, one muted supporting line naming the author's deliberate withdrawal, a truthful tab title, all in --paper-* tokens that follow the OS colour scheme with zero JavaScript.

## Why

The locked UC-READ-05 scenario demands withdrawn copy in the product's own typography with body text over 40 characters and zero sign-in affordances; today's single line fails the >40 floor, reads as breakage rather than deliberate withdrawal, and the tab title falls through to 'holocron'.

## How to verify

- **Pin-moved proof (real built Worker + origin up, per SPRINT gate steps 1-5):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` — Exit 0, 1 passed — the moved exact-true getByText pin resolves uniquely against the two-tier markup
- **Truthful tab title (never-minted branch — byte-identical to revoked):** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | grep -o '<title>[^<]*</title>'` — Prints <title>This document is no longer shared</title>
- **Withdrawn head carries zero social tags:** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | grep -ci -e 'property="og:"' -e 'name="twitter:"'` — Prints 0 (grep exits 1 on zero matches — the count is the oracle)
- **Rendered body text clears the 40-character floor:** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted -o /tmp/withdrawn-d009.html && python3 -c "import re,html; s=open('/tmp/withdrawn-d009.html').read(); s=re.sub(r'<(script|style)[^>]*>.*?</\1>','',s,flags=re.S); t=html.unescape(re.sub(r'<[^>]+>',' ',s)); print(len(re.sub(r'\s+',' ',t).strip()))"` — Prints an integer > 40 (today's single line prints 34)
- **Public tree stays zero-client-JavaScript:** `pnpm --filter @holocron/web verify:public-tree` — Exit 0
- **Typecheck:** `pnpm --filter @holocron/web typecheck` — Exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/app/(public)/d/[token]/not-found.tsx` (MODIFY)
- `packages/web/app/(public)/d/[token]/page.tsx` (MODIFY — withdrawn branch of generateMetadata only)
- `packages/web/e2e/colour-scheme.spec.ts` (MODIFY — the withdrawn-page getByText pin move)

**WRITE-PROHIBITED:**

- packages/web/app/(public)/d/[token]/opengraph-image/** — sprint-04's withdrawn-neutral card branch is chartered untouched
- packages/web/e2e/j-cold-forward.spec.ts — its /withdrawn|no longer available/i count-1 pin is a wording constraint to satisfy, not a file to edit
- packages/web/styles/tokens.css — CONSTITUTION token file; this task consumes tokens, never adds them
- packages/web/components/** — no new component; the withdrawn state stays a plain route file

**SUPERSEDES:** `packages/web/e2e/colour-scheme.spec.ts`

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Primary statement stays verbatim 'This document is no longer shared.' (trailing period) — it is the locked scenario's literal and the colour-scheme pin's target; promote it via the GLOBAL utility text-h3 (judged over text-lead: at 390px text-lead resolves ~18.2px vs text-body ~17.3px — within ~1px, no visible tier — while text-h3 resolves ~19.3px against the live reader's --text-title h1 at ~28.6px).
- MUST: Supporting line (recommended verbatim: 'The author has withdrawn it from public sharing.') renders in text-body text-paper-ink-muted, contains the literal 'withdrawn' and the word 'author' exactly once each (satisfying j-cold-forward.spec.ts:505-508's /withdrawn|no longer available/i count-1 pin and SPRINT gate step 6's author grep), contains no substring 'no longer shared' (keeps the primary pin a unique match), and discloses nothing about the specific document — no title, author name, or withdrawal date.
- MUST: generateMetadata's withdrawn branch returns exactly { title: 'This document is no longer shared' } — nothing else; the root layout's title is a plain string with no template (app/layout.tsx:5), so the literal renders verbatim as <title>This document is no longer shared</title> (no terminal period — SPRINT gate step 6's exact grep literal).
- MUST: The colour-scheme.spec.ts edit is confined to the withdrawn-page test's getByText pin: it moves onto the promoted primary statement with { exact: true } so the new second tier can never satisfy it; the 404 status oracle and the opaque rgb(255, 255, 255) surface oracle stay unchanged.
- MUST: Run every proof against the real built Worker with the real origin up (gate steps 1-5 environment) — never a mocked transport, never next dev.
- NEVER: Never introduce client JavaScript: no 'use client', no EmptyState (client-tainted via @/components/ui/button's Base UI runtime — the BLK-08 class of issue documented in the incumbent's own comment), no hooks, no theme script.
- NEVER: Never hardcode a hex/rgb literal or an off-scale font size: every colour via --paper-* token utilities (bg-paper, text-paper-ink, text-paper-ink-muted), every size via the GLOBAL text utilities.
- NEVER: Never render a sign-in, log-in, or account-creation affordance, or copy implying the reader could see the document if they had an account.
- NEVER: Never emit og:/twitter: meta on the withdrawn head, and never touch sprint-04's withdrawn-neutral card branch in app/(public)/d/[token]/opengraph-image/route.ts.
- NEVER: Never widen write scope beyond the three chartered files.
- STRICTLY: Exactly two text tiers on the withdrawn page — one promoted statement (the page's single <h1>) and one supporting line; no third tier, no actions, no links.
- STRICTLY: The copy column is constrained to var(--measure) (min(68ch, 42rem)); keep the existing full-viewport centering (grid min-h-svh place-items-center bg-paper) and px-6 phone gutters.
- STRICTLY: Keep the muted ShareIcon at size-8 text-paper-ink-muted as the single glyph; the two text tiers sit under it in one column.

## SPECIFICATION

**Objective:** A reader opening a withdrawn or never-minted share link lands on a calm, full-viewport page in the product's own paper/ink typography: the muted share glyph, the statement 'This document is no longer shared.' at the reader's title scale, and one muted line attributing the state to the author's deliberate withdrawal — with a truthful tab title, both colour schemes via CSS-only --paper-* tokens, and zero client JavaScript.

**Success state:** The withdrawn branch renders a designed two-tier state whose body text clears the locked 40-character floor, whose tab title names the state truthfully, whose head carries zero og/twitter tags, which follows the OS colour scheme without a flash, and whose colour-scheme.spec.ts pin resolves uniquely against the new composition while the 404 and opaque-surface oracles still hold.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1: Two-tier calm copy at the reader's title scale [PRIMARY]
  GIVEN: the built Worker and real origin are running, and a grammar-valid token that is absent from the origin (never-minted, or revoked via the real platform API) is requested
  WHEN:  a fresh anonymous browser opens /d/<token> at 390x844 under light emulation
  THEN:  the page renders the verbatim primary statement 'This document is no longer shared.' promoted to the GLOBAL text-h3 tier plus exactly one supporting line in text-body text-paper-ink-muted naming the author's deliberate withdrawal, with rendered body text over 40 characters and zero sign-in affordances

  FLOW_REF:              None
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  real built Worker + real origin
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/colour-scheme.spec.ts
  TEST_FUNCTION:         withdrawn page answers 404 with an opaque white public surface
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_fixture
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the withdrawn branch renders the framework's default error page instead of the designed state, the copy echoes the document title, the promotion rewords the primary sentence, so the exact-true getByText pin finds no match, the supporting tier is dropped, leaving the body under the 40-character floor
    EVIDENCE:         screenshot (required_capture=True)
    CASE:
      ACTION:       user: open /d/share-e2e-revoked in a fresh anonymous browser at 390x844
      MUST_OBSERVE: the primary line 'This document is no longer shared.' verbatim at the text-h3 tier | a rendered body-text count > 40 | exactly 1 <title> element, reading 'This document is no longer shared'
      MUST_NOT_OBSERVE: a 0-length body | the seeded document's title

### AC-2: Truthful tab title on the withdrawn branch
  GIVEN: generateMetadata runs for a token whose origin fetch returned null (invalid grammar or origin 404)
  WHEN:  the withdrawn page is served by the built Worker
  THEN:  the response head carries exactly <title>This document is no longer shared</title> — never the root fallback <title>holocron</title> — and the withdrawn branch returns only the title field

  FLOW_REF:              None
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  real built Worker + real origin
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/colour-scheme.spec.ts
  TEST_FUNCTION:         withdrawn page answers 404 with an opaque white public surface
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_fixture
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the withdrawn branch of generateMetadata still returns {}, so the root <title>holocron</title> falls through, a title template prefixes or suffixes the literal
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       user: open /d/share-e2e-revoked and read the served document's title element
      MUST_OBSERVE: exactly 1 <title> element, reading 'This document is no longer shared'
      MUST_NOT_OBSERVE: <title>holocron</title>

### AC-3: Scheme-following with zero client JavaScript
  GIVEN: the withdrawn page renders entirely from --paper-* token utilities inside the [data-public-surface] public layout
  WHEN:  the same URL is opened in a fresh anonymous browser at 390x844 under light, then reloaded under OS dark
  THEN:  the identical composition paints on the dark paper with light ink via the CSS-only prefers-color-scheme media block — no flash, no class toggle, no theming script — and the public tree stays free of client JavaScript

  FLOW_REF:              None
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  real built Worker + real origin
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/colour-scheme.spec.ts
  TEST_FUNCTION:         withdrawn page answers 404 with an opaque white public surface
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_fixture
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if a theme-reading script or .dark class enters the public tree, breaking CSS-only scheme-following, a hardcoded light hex literal replaces a --paper-* token utility
    EVIDENCE:         screenshot (required_capture=True)
    CASE:
      ACTION:       user: open /d/share-e2e-revoked at 390x844 under light, then reload under OS dark
      MUST_OBSERVE: the [data-public-surface] background resolves the dark --paper rgb(10, 14, 20) with no flash and no class change
      MUST_NOT_OBSERVE: a light-only hardcoded surface under dark emulation

### AC-4: Identity-free head and copy: zero social tags, zero disclosure, zero account affordances
  GIVEN: the withdrawn page is served for a token whose document existed (revoked fixture) or never existed (never-minted control)
  WHEN:  the response head and rendered copy are inspected in both cases
  THEN:  the head carries zero og:/twitter: meta tags, exactly one element matches /withdrawn|no longer available/i (preserving j-cold-forward.spec.ts:505-508's count-1 pin without editing that file), and no visible copy discloses the document's title, author name, or withdrawal date or offers any sign-in/account affordance

  FLOW_REF:              None
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  real built Worker + real origin
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/colour-scheme.spec.ts
  TEST_FUNCTION:         withdrawn page answers 404 with an opaque white public surface
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_fixture
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if deriveUnfurlMeta runs on the withdrawn branch, emitting og/twitter tags for a document that is not there, the supporting copy names the document's title, author, or withdrawal date, a sign-in affordance appears on the withdrawn page
    EVIDENCE:         file_artifact (required_capture=True)
    CASE:
      ACTION:       user: open /d/share-e2e-revoked and inspect the head and visible copy
      MUST_OBSERVE: 0 og:/twitter: meta tags in the withdrawn head | exactly 1 element matching /withdrawn|no longer available/i
      MUST_NOT_OBSERVE: a sign-in, log-in, or account-creation affordance | the fixture's own title in any visible copy

## TEST CRITERIA

| ID | Criterion (boolean) | Maps to | Verify |
|----|--------------------|---------|--------|
| TC-1 | The withdrawn-page colour-scheme test passes with its getByText pin moved onto the promoted primary statement (exact match) against the two-tier markup, with the 404 and opaque-surface oracles unchanged. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` |
| TC-2 | The withdrawn response's title element prints the exact literal 'This document is no longer shared' from the real built Worker (never-minted branch — byte-identical to the revoked branch). | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` |
| TC-3 | The public tree guard still passes — the withdrawn state added no client JavaScript to the public tree. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` |
| TC-4 | The withdrawn head carries zero og:/twitter: meta tags (count prints 0; grep exits 1 on zero matches — the printed count is the oracle). | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` |
| TC-5 | The withdrawn page's whole rendered text (script/style stripped, tags stripped, whitespace collapsed — SPRINT gate step 6's extraction form) exceeds 40 characters; today's single line prints 34. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/app/(public)/d/[token]/not-found.tsx` [PRIMARY PATTERN — the incumbent withdrawn markup to promote: full-viewport bg-paper grid, muted glyph, token-only classes, zero client JavaScript, and the comment documenting why EmptyState is banned here]
   - Lines: all
2. `packages/web/components/screens/PublicReaderScreen.tsx` [the live reader's own hierarchy this state mirrors: the single reading-title h1 above the muted provenance tier inside reading-measure-pad — the two-tier stack the withdrawn page echoes one step down]
   - Lines: 80-92
3. `packages/web/styles/tokens.css` [the tokens the GLOBAL utilities resolve: --paper-*, the --text-*/--leading-* scale (text-h3 vs text-lead vs text-body), and --measure the copy column is constrained to]
   - Lines: 53-65, 103-113, 148
4. `packages/web/e2e/colour-scheme.spec.ts` [the withdrawn-page test whose getByText pin moves (365-367): 404 and opaque rgb(255,255,255) oracles stay byte-for-byte]
   - Lines: 347-381
5. `.spec/scenarios/UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page.scenario.md` [REQUIRED READING — the locked observables: product's own typography, body text > 40, 0 sign-in links in both runs; must_not_observe blank body, framework error page, document prose/title, bare status code]
   - Lines: all

## DESIGN

**References:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`, `.spec/scenarios/UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page.scenario.md`

**Interaction notes:**

- Two-tier hierarchy: the promoted statement 'This document is no longer shared.' becomes the page's single <h1> at the GLOBAL text-h3 tier (≈19.3px at 390px vs the live reader's --text-title h1 at ≈28.6px — one calm step down, not a shout). text-lead was judged out: it resolves ≈18.2px vs text-body ≈17.3px at 390px, within ~1px — no visible tier. The withdrawn page currently has no heading element; promoting the sentence to h1 keeps exactly one h1 per page across both public states.
- Supporting line, recommended verbatim: 'The author has withdrawn it from public sharing.' — 49 characters in text-body text-paper-ink-muted; contains 'withdrawn' and 'author' exactly once each (satisfying j-cold-forward.spec.ts:505-508's /withdrawn|no longer available/i count-1 pin and SPRINT gate step 6's author grep); deliberately avoids the substring 'no longer shared' so the primary pin stays a unique match; 'has withdrawn' participle phrasing reads as a deliberate completed act, not breakage — 'withdrew' or 'unavailable' phrasings fail the regex or the calm-read test.
- Pin move mechanics: colour-scheme.spec.ts:365-367's substring getByText becomes getByText('This document is no longer shared.', { exact: true }) — a real move from any-element substring to the exact primary statement, so the new second tier can never satisfy it; the 404 status oracle (360-364) and the opaque rgb(255,255,255) oracle (369-373) stay unchanged.
- Truthful tab title without terminal period: return exactly { title: 'This document is no longer shared' } on the withdrawn branch — the root layout's plain-string title (app/layout.tsx:5) has no template, so the literal renders verbatim; returning ONLY the title field keeps the withdrawn head free of og:/twitter: tags (the live branch's deriveUnfurlMeta is never reached).
- Scheme-following by construction: every colour stays a --paper-* token utility (bg-paper, text-paper-ink, text-paper-ink-muted) so the CSS-only @media (prefers-color-scheme: dark) block in styles/tokens.css themes the withdrawn page with no JavaScript and no flash — the same [data-public-surface] oracle colour-scheme.spec.ts already reads.
- Composition details: copy column constrained to var(--measure) so the supporting line wraps at the reading measure, not the viewport; text-balance on the primary, text-pretty on the supporting line; keep the existing grid min-h-svh place-items-center bg-paper px-6 text-center shell; gap-3 widens to gap-4 so the two text tiers breathe under the retained muted ShareIcon (size-8 text-paper-ink-muted).

**Pattern:** The incumbent withdrawn markup itself — full-viewport bg-paper grid, muted glyph, token-only classes, zero client JavaScript — promoted one tier using the same h1-over-muted-supporting stack PublicReaderScreen renders (reading-title h1 above the muted provenance band inside the measure)
**Pattern source:** packages/web/components/screens/PublicReaderScreen.tsx:83-89
**Anti-pattern:** EmptyState or any client-tainted molecule — it imports @/components/ui/button whose Base UI runtime ships 'use client' (the BLK-08 class documented in not-found.tsx's own comment); a 404 carrying client JavaScript breaks the zero-JS public-tree contract that verify:public-tree holds, and a hardcoded hex or off-scale size breaks the CONSTITUTION token rule.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each acceptance criterion: RED (write one failing test exercising GIVEN-WHEN-THEN; run the AC's VERIFY; capture the failure output) → GREEN (minimal code to pass) → REFACTOR (keep green). The PRIMARY AC's RED must be a failing functional/e2e run at the human surface against real services — never a unit test, never a mock. Record TDD_STATE per AC.

## VERIFICATION GATES

- **Pin-moved proof (real built Worker + origin up, per SPRINT gate steps 1-5):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep "withdrawn"` — Exit 0, 1 passed — the moved exact-true getByText pin resolves uniquely against the two-tier markup
- **Truthful tab title (never-minted branch — byte-identical to revoked):** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | grep -o '<title>[^<]*</title>'` — Prints <title>This document is no longer shared</title>
- **Withdrawn head carries zero social tags:** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | grep -ci -e 'property="og:"' -e 'name="twitter:"'` — Prints 0 (grep exits 1 on zero matches — the count is the oracle)
- **Rendered body text clears the 40-character floor:** `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted -o /tmp/withdrawn-d009.html && python3 -c "import re,html; s=open('/tmp/withdrawn-d009.html').read(); s=re.sub(r'<(script|style)[^>]*>.*?</\1>','',s,flags=re.S); t=html.unescape(re.sub(r'<[^>]+>',' ',s)); print(len(re.sub(r'\s+',' ',t).strip()))"` — Prints an integer > 40 (today's single line prints 34)
- **Public tree stays zero-client-JavaScript:** `pnpm --filter @holocron/web verify:public-tree` — Exit 0
- **Typecheck:** `pnpm --filter @holocron/web typecheck` — Exit 0
- **Lint:** `pnpm --filter @holocron/web lint` — Exit 0
- **Scope compliance:** `git diff --name-only` — Only the three guardrails.write_allowed paths

## REVIEW (for the frontend-designer review pass)

- One test per AC; tests verify behavior not implementation
- RED evidence present in TDD_STATE history (where requires_red_evidence)
- Minimal implementation; no gold-plating; SCOPE respected (git diff --name-only ⊆ write_allowed)
- Scenarios' MUST_OBSERVE literals actually asserted (no weakened oracles)

## DEPENDENCIES

- Depends on: —
- Blocks: READ05-001

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-009",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "revoked_fixture": {
      "description": "`share-e2e-revoked` — document 19, seeded PUBLISHED by the sprint seed (PLAT-012), then revoked through the real platform API (PLAT-013's tools/call unshare_document over POST /mcp) more than 60 seconds before the scenario window. Sprint-shared fixture: DESIGN-009 does NOT block on it — its own runnable proof drives the byte-identical never-minted branch (see neverminted_control); the full revoked-token playback is READ05-001's locked flow, which this task blocks.",
      "seed_method": "public_api",
      "records": [
        "documents row 00000000-0000-4000-8000-b00000000013 with is_public = false and share_token NULL after the unshare call",
        "a pre-revocation GET /article/share-e2e-revoked answered 200 with the document body"
      ]
    },
    "neverminted_control": {
      "description": "`share-e2e-neverminted` — a grammar-valid token with no documents row; the origin answers 404 so page.tsx takes the same notFound() branch a revoked token takes (SPRINT gate step 9 proves the two bodies byte-identical). Needs no seed row; this is the branch DESIGN-009's own colour-scheme run drives, which is why the task can run in wave A parallel with PLAT-012.",
      "seed_method": "none",
      "records": [
        "GET /article/share-e2e-neverminted answers 404 at the real origin"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the built Worker and real origin running and a grammar-valid absent-or-revoked token, WHEN a fresh anonymous browser opens /d/<token> at 390x844 under light, THEN the verbatim primary statement 'This document is no longer shared.' renders at the GLOBAL text-h3 tier plus exactly one supporting text-body text-paper-ink-muted line naming the author's deliberate withdrawal, rendered body text > 40 characters, zero sign-in affordances.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/colour-scheme.spec.ts",
      "test_function": "withdrawn page answers 404 with an opaque white public surface",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\"",
      "test_tier": "e2e",
      "verification_service": "real built Worker + real origin",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "primary": true,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real built Worker + real origin",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn branch renders the framework's default error page instead of the designed state",
            "the copy echoes the document title",
            "the promotion rewords the primary sentence, so the exact-true getByText pin finds no match",
            "the supporting tier is dropped, leaving the body under the 40-character floor"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_fixture",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/share-e2e-revoked in a fresh anonymous browser at 390x844"
              ]
            },
            "end_state": {
              "must_observe": [
                "the primary line 'This document is no longer shared.' verbatim at the text-h3 tier",
                "a rendered body-text count > 40",
                "exactly 1 <title> element, reading 'This document is no longer shared'"
              ],
              "must_not_observe": [
                "a 0-length body",
                "the seeded document's title"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN generateMetadata runs for a token whose origin fetch returned null, WHEN the withdrawn page is served, THEN the head carries exactly <title>This document is no longer shared</title> — never the root fallback — and the withdrawn branch returns only the title field.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/colour-scheme.spec.ts",
      "test_function": "withdrawn page answers 404 with an opaque white public surface",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\"",
      "test_tier": "e2e",
      "verification_service": "real built Worker + real origin",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real built Worker + real origin",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn branch of generateMetadata still returns {}, so the root <title>holocron</title> falls through",
            "a title template prefixes or suffixes the literal"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_fixture",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/share-e2e-revoked and read the served document's title element"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly 1 <title> element, reading 'This document is no longer shared'"
              ],
              "must_not_observe": [
                "<title>holocron</title>"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the withdrawn page renders entirely from --paper-* token utilities inside [data-public-surface], WHEN opened at 390x844 under light then reloaded under OS dark, THEN the identical composition paints the dark paper via the CSS-only media block with no flash and no theming script, and the public tree stays free of client JavaScript.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/colour-scheme.spec.ts",
      "test_function": "withdrawn page answers 404 with an opaque white public surface",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\"",
      "test_tier": "e2e",
      "verification_service": "real built Worker + real origin",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real built Worker + real origin",
        "negative_control": {
          "would_fail_if": [
            "a theme-reading script or .dark class enters the public tree, breaking CSS-only scheme-following",
            "a hardcoded light hex literal replaces a --paper-* token utility"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_fixture",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/share-e2e-revoked at 390x844 under light, then reload under OS dark"
              ]
            },
            "end_state": {
              "must_observe": [
                "the [data-public-surface] background resolves the dark --paper rgb(10, 14, 20) with no flash and no class change"
              ],
              "must_not_observe": [
                "a light-only hardcoded surface under dark emulation"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the withdrawn page is served for a revoked or never-minted token, WHEN the head and rendered copy are inspected, THEN zero og:/twitter: meta tags, exactly one element matching /withdrawn|no longer available/i, no disclosure of the document's title/author name/withdrawal date, and no sign-in or account affordance.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/colour-scheme.spec.ts",
      "test_function": "withdrawn page answers 404 with an opaque white public surface",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\"",
      "test_tier": "e2e",
      "verification_service": "real built Worker + real origin",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real built Worker + real origin",
        "negative_control": {
          "would_fail_if": [
            "deriveUnfurlMeta runs on the withdrawn branch, emitting og/twitter tags for a document that is not there",
            "the supporting copy names the document's title, author, or withdrawal date",
            "a sign-in affordance appears on the withdrawn page"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_fixture",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/share-e2e-revoked and inspect the head and visible copy"
              ]
            },
            "end_state": {
              "must_observe": [
                "0 og:/twitter: meta tags in the withdrawn head",
                "exactly 1 element matching /withdrawn|no longer available/i"
              ],
              "must_not_observe": [
                "a sign-in, log-in, or account-creation affordance",
                "the fixture's own title in any visible copy"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The withdrawn-page colour-scheme test passes with its getByText pin moved onto the promoted primary statement (exact match) against the two-tier markup, 404 and opaque-surface oracles unchanged.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The withdrawn response prints the exact title literal from the real built Worker.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The public-tree guard passes — no client JavaScript entered the public tree.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The withdrawn head carries zero og:/twitter: meta tags (count prints 0).",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "Whole rendered text of the withdrawn page exceeds 40 characters (today: 34).",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=chromium --grep \"withdrawn\""
    }
  ]
}
-->

</details>
