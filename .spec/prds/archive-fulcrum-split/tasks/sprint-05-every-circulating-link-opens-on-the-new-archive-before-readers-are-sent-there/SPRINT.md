---
sequence: 5
timeline: Phase 5
prd: ../..
planned_from_roadmap_sha: 6a002bb362d7109630ba368e0f883c2242a6703d6ac41d867adf00889c957d8e
planned_from_source_sha: d26f8bcb648658e46c7d223320fda8944b16d54a
source_kind: git-head
planned_at: 2026-11-06T02:32:21Z
integration_schedule:
  version: "1"
---

# Sprint 5: Every circulating link opens on the new archive before readers are sent there

**Proposed by:** `nextjs-planner` (reader, figures, withdrawn page) · `mastra-planner` (operator link list and check) · `cloudflare-workers-planner` (staging binding, edge cache)

**Approval:** "Commit this sprint?" and "Write task files?" were approved by the planning session under the owner's delegation of 2026-11-04 ("just do your job"). The owner question below is not answered by that delegation; the run asks it before it starts.

## Human Testing Gate

**Gate:** With the 67 circulating share tokens loaded into the new archive by the snapshot rehearsal, the operator runs `holo reader:verify-circulating-tokens` against the staging reader and reads `"matched": 67, "mismatched": 0` — every live link serving its own document and figure bytes at `/d/<token>` from the cloud archive, every withdrawn link the withdrawn page.
**Entrypoint:** Public reader `/d/<token>` (PRD surface 1) on the staging reader hostname bound to the snapshot-loaded archive, checked with the operator CLI's link list and link check (PRD surface 4) and with five links opened in a phone browser private window. `docs.holocrnlib.com` supplies only the baseline.
**Before:** Re-observed 2026-11-06 at `d26f8bcb6`. No staging reader exists: `https://holocron-web-rehearsal.justin-d51.workers.dev/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 404. `packages/web/wrangler.jsonc` binds only `SELF` and sets `ORIGIN_BASE_URL=https://origin-docs.holocrnlib.com`; `lib/public-reader/origin.ts` answers `unavailable` without the CF Access pair. `holo reader:verify-circulating-tokens` exists but refuses with `BASELINE_SAME_SERVER` when both readers stamp only `x-holocron-cache`, counts a withdrawn token as `missing` and exits 1, and records no figure checksum. The new archive is not yet a reader origin, so no link can be opened from the cloud archive at all.
**Demonstrates:** UC-MIGR-02
**Shape:** product
**Proves (ACs):** UC-MIGR-02: AC-1, AC-2, AC-3, AC-4

**Owner questions (answer before START):** Before the production snapshot that the move rehearsal restores is taken, will you share at least one document that has figures from the cockpit's Share control, and leave it shared? If none of today's 67 circulating links carries a figure, the figure half of the check and the mixed phone sample have nothing to check on real data. — needed by CIR-002, CIR-006, CIR-009, CIR-010

## Human Test Deliverable

**Test Steps:** *(14 — runnable by the operator on their Mac after the owner question is answered; step 14 is first contact)*

<!-- TESTING-GATE-START -->
- [ ] 1. Open one live circulating token on the staging reader in a private window: `https://holocron-web-rehearsal.justin-d51.workers.dev/d/<token>`. You see the document's own heading and at least one figure renders inline. The page carries no sign-in prompt.   `exercises: CIR-004, CIR-006`
- [ ] 2. In the browser's network panel, read the response headers for that page. One header names the archive as the origin (for example `x-holocron-origin: archive`), and it is not the device tunnel.   `exercises: CIR-005`
- [ ] 3. Copy the figure URL from the page and fetch it: `curl -sS <figure-url> -o /tmp/figure-rehearsal.bin && shasum -a 256 /tmp/figure-rehearsal.bin`. Record the sha256.   `exercises: CIR-006`
- [ ] 4. Open the same token on `https://docs.holocrnlib.com/d/<token>`, copy its figure URL, and fetch it with the same command. The two sha256 values are equal.   `exercises: CIR-002, CIR-006`
- [ ] 5. Run `holo reader:list-links --env rehearsal; echo "exit=$?"`. Every link the current reader answers for appears exactly once, each with its title and `live` or `withdrawn`; the last line is `exit=0`.   `exercises: CIR-001`
- [ ] 6. Pick a token the list marks `withdrawn` and open it on the staging reader. You see the withdrawn page, not a document.   `exercises: CIR-007`
- [ ] 7. Open a token that was never minted (`/d/mcp-00000000-0000-4000-8000-000000000000`) on the staging reader. Its status, body and cache headers are byte-identical to the withdrawn token from step 6; there is no separate not-found page.   `exercises: CIR-007`
- [ ] 8. Run `curl -sSI <withdrawn-url>` and `curl -sSI <never-minted-url>`. Both answer `404`; both carry the same `cache-control`; neither is cached as a document.   `exercises: CIR-008`
- [ ] 9. Run `holo reader:verify-circulating-tokens --env rehearsal --baseline https://docs.holocrnlib.com; echo "exit=$?"`. The last line reads `"matched": 67, "mismatched": 0` and `exit=0`.   `exercises: CIR-002, CIR-009`
- [ ] 10. Point the check at a deliberately altered token (change one character in its document id on the rehearsal archive) and run it again. It names that token and exits 1; every other token still reads matched.   `exercises: CIR-002, CIR-009`
- [ ] 11. Run the check with `--baseline https://holocron-web-rehearsal.justin-d51.workers.dev`. It refuses with `BASELINE_SAME_SERVER` and a non-zero exit, because both sides are the same server.   `exercises: CIR-002`
- [ ] 12. Insert one oversize body into the rehearsal archive above the D1 row limit and run the check. The token reads `oversize`, not `missing`, and the summary counts it separately.   `exercises: CIR-011`
- [ ] 13. On your phone, in a private window with no sign-in, open five links: at least two that carry a figure and at least one that is plain. Each renders its document and figures; none asks you to sign in.   `exercises: CIR-006, CIR-010`
- [ ] 14. First contact — on your own Mac as it is: open a new Terminal window (your own login shell, PATH and profile; nothing exported by the steps above) and run `holo reader:verify-circulating-tokens --env rehearsal --baseline https://docs.holocrnlib.com --sample 5; echo "exit=$?"`, then open one of the five sampled links in your own browser. It only reads: nothing on this Mac, in the old system's database or file store, or on any archive changes. Promise (UC-MIGR-02): "Before readers are sent there, every circulating link — live and withdrawn — is checked on the new archive, figures included, with a phone sample as a stranger would see it. Covers FR-23." You see the summary line for the sample and the link opening with its figures.   `exercises: CIR-002, CIR-004, CIR-009`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave |
|----|-------|-------|------|--------|------|
| CIR-001 | The operator link list: every live and withdrawn token from the archive's own share state | mastra-implementer | INFRA | 3 | A |
| CIR-003 | The staging reader hostname bound to the snapshot-loaded archive | cloudflare-workers-implementer | INFRA | 5 | A |
| CIR-004 | Archive-mode origin resolver: `/d/<token>` reads the archive instead of the device tunnel | nextjs-implementer | FEATURE | 8 | B |
| CIR-011 | Oversize-body detection: an unloadable document reads oversize, never missing | mastra-implementer | INFRA | 2 | B |
| CIR-002 | The circulating-link check: baseline comparison, withdrawn handling, figure checksums, exit codes | mastra-implementer | FEATURE | 5 | C |
| CIR-005 | Origin attribution header naming the archive on every archive-mode response | nextjs-implementer | FEATURE | 2 | C |
| CIR-006 | Figure bytes from R2 through the token-gated route | nextjs-implementer | FEATURE | 5 | C |
| CIR-007 | Withdrawn-page parity: a withdrawn token and a never-minted token answer the same page | nextjs-implementer | FEATURE | 3 | C |
| CIR-008 | Edge-cache correctness: the withdrawn page and the failure shell are never cached as a document | cloudflare-workers-implementer | FEATURE | 3 | D |
| CIR-009 | The full link verification suite: 67-token parity, figures, withdrawn and never-minted | nextjs-implementer | FEATURE | 8 | D |
| CIR-010 | The phone sample: the same page and figures to a phone as to a desktop | nextjs-implementer | FEATURE | 3 | E |

**Points:** 47 total. **Waves:** A(2) → B(2) → C(4) → D(2) → E(1) — 5 waves.

**Dark tasks:** CIR-011 (infra probe that no gate step exercises; required by CIR-002's oversize reporting, exercised indirectly at step 12).

## Source Coverage

- 08-uc-migr.md — UC-MIGR-02 (AC-1..AC-4)
- 12-e2e-testing-criteria.md — T-MIGR-006, T-MIGR-007, T-MIGR-008, T-MIGR-009, T-ARCH-004
- 11-technical-requirements/02-system-components.md — public reader origin and archive binding
- 11-technical-requirements/04-api-design.md — `/d/<token>` and figure routes
- 11-technical-requirements/07-ui-infrastructure.md — reader rendering and caching
- 11-technical-requirements/11-e2e-testing.md — link-check evidence
- 10-team-contributions.md — a never-minted token gets the withdrawn page byte for byte
- CAP-MIGR-01, CAP-SHAR-01, CAP-CUT-01

## Blocks

- Sprint 08 (the switch) waits on this sprint's dated all-green link check.
- Sprint 11 (the Library names the writer) reads the same archive-mode reader path.
- No sprint may send readers to the new archive until this gate passes.

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-11-06T02:32:21Z

- TASK-CIR-001.md
- TASK-CIR-002.md
- TASK-CIR-003.md
- TASK-CIR-004.md
- TASK-CIR-005.md
- TASK-CIR-006.md
- TASK-CIR-007.md
- TASK-CIR-008.md
- TASK-CIR-009.md
- TASK-CIR-010.md
- TASK-CIR-011.md
