# SHELL07-012 cycle 1 — RED deviation record

Contract: TASK-SHELL07-012 AC-1 case 2 scripts the RED as exit 1 with
`PRODUCT_TARGET_MISSING` (and `SURFACE_DRIVER_MISSING`) under the old
`surface.json`.

Observed (shell07-012-red.log, captured BEFORE the finalization edit):
exit 1 with `SURFACE_DRIVER_MISSING` only. `PRODUCT_TARGET_MISSING` did not
fire because the LANDED operator spec (SHELL07-007/SHELL07-010 final) quotes
the seeded title inside the library-leg expect call
(`"Edge Inference Cost Curves is present among the 19 titled rows"`), and
that string sits inside an observation window (expect marker + 6 lines
forward), matching surface.json's `Edge Inference Cost Curves` product
target. Verified empirically via `--emit` (red-reasons.json) and a direct
probe of `source_observation_text` (title-in-window: True).

Disposition: spec-caused and surface.json-caused; both files are
WRITE-PROHIBITED for this task, so the RED stands as captured (exit 1 — the
old policy cannot govern the /sign-in → /library spec, which is the RED's
claim). The scripted reason list is stale relative to the landed spec.
Routed here for the reviewer; spec-side reconciliation belongs to
SHELL07-007/010 owners if they choose to re-anchor the message string.

Finalization edit (policy-finalization.diff): one added
require_product_target_any entry — `getByTestId\(["']library-row["']\)` —
because the landed spec's executable library-row selector is
`page.getByTestId("library-row")` (spec line 437); the bracket form survives
only in the doc comment the checker strips, so the pre-landed bracket-only
regex could never bind executable observation code for that target. All three
governed invocations and the negative probe were re-run AFTER the edit
(gate-step-4.log final line: 0).
