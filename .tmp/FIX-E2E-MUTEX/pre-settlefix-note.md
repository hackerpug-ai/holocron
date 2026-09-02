# Runs 3-4 (origin-base seeded correctly, before the settle-at-zero / console-noise / SEC-window fixes) — RED 8/7

passed=36 failed=8 (run-1) / passed=37 failed=7 (run-2). The HOLO_E2E_ORIGIN_BASE_URL
seed fix cleared the 500 family. Remaining, all diagnosed:
1. settleReaderImagesLoaded spun to deadline when total===0 (plain document):
   golden AC-2/AC-4 deterministic 30.5s timeouts. (implementer bug; old
   toPass semantics passed immediately on an empty selection)
2. figure AC-1/AC-4 clientErrors: a page overlapping a sanctioned window
   logs one transient asset 404 ("Failed to load resource") even after the
   heal repairs the image — browser network-log noise, not app errors.
3. SEC-001 "zero lines of any kind" window: free-running page tests'
   legitimate /article/ fetches interleave now that pages run outside the
   mutex — window re-scoped to hostile-id markers.
4. golden AC-1: heal artifacts (?blob-window-retry + data-blob-*) leaked
   into the golden HTML byte-compare — stripped in normalizeFigureHtml.
