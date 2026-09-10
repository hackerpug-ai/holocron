# REDHAT remediation evidence — sprint-04 (report red-hat-2026-09-09T2133)

Captured 2026-09-10 by the `/review-remediate` cycle against the red-hat change set.
Every file here is a real transcript, not a replay of the locked flows.

## What is here

| File | Closes | What it proves |
|---|---|---|
| `step12-purge-miss-hit.txt` | F-002 (step 12) | The documented purge-cycle procedure executed: worker stopped, cache state purged, restarted; first card fetch stamps `x-holocron-cache: MISS`, immediate repeat stamps `HIT` (real negative control), body `200 image/png`. |
| `tc9-tc12-outage-run.txt` | F-002 (TC-9/TC-12) | The origin-outage branch executed green against a STOPPED origin: 502, `no-store`, no stamp, no title leak. Previously this branch had zero executed runs. |
| `lane-route-and-head-green.log` | F-002 (steps 3/11/12), F-022 | Green run of `unfurl-head.spec.ts` + `opengraph-image-route.spec.ts` (10 passed) — the lane specs carrying the strong oracles for steps 3/11/12, now wired as the third locked flow in `human-flows.json`. |
| `vinext-check.txt` | F-012 | Real captured `vinext check` output: 91% compatible, no font/renderer issues (the route header comment's claim, now evidenced). |

## Declared substitutions (visible, not silent)

1. **Purge mechanism (step 12).** The gate text names `rm -rf packages/web/.wrangler/state`.
   The Critical-File Guard protects that gitignored directory; the operator approved the
   equivalent — the worker was booted with `--persist-to` pointing at a fresh empty state
   dir, which is the same cold-cache by construction. Transcript header records it.
2. **Steps 13/16 (human-visual claims).** No new attestation was captured. The machine
   oracle that now covers the composition is CHG-004's canvas pixel probe +
   `x-holocron-hero` stamp in `og-card-variants.spec.ts` (mutation-verified). The historical
   GATE-RESULTS.md is unchanged; the next full `/kb-run-human-tests` run should record the
   third locked flow in its verdict.
3. **CHG-011 (foreign absolute asset srcs) — NO-GO, not applied.** The seeded corpus
   deliberately uses two origin-absolute figure URLs (FIX-FIXTURE-REMOTE, seed-e2e.ts:254-274)
   to keep them OFF the reader's `/d/<token>/assets/` route, which the human gate counts at
   exactly 3 requests; a null-for-foreign-hosts rule in `resolveAssetSrc` would break the
   seeded rendering and its pinned contracts. The finding was LOW and inherited; the Sprint 06
   single-origin cutover (`PUBLIC_DOCS_ORIGIN`) is where a same-origin check becomes
   well-defined. Residual risk accepted for a personal, harness-only deployment.
4. **F-021 (non-ASCII title glyphs) — not applied.** The cheapest oracle needs a non-ASCII
   titled seeded document, which requires a seed_version bump; gate step 1 pins
   `"seed_version": 17`. Left as a recorded open item for the next seed-touching sprint.
