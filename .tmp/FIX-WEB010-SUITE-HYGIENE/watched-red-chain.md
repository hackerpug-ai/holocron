# Watched-RED chain → the two green runs that complete it

## Watched RED (pre-fix, external evidence preserved here)

- **REGATE-WEB-009-R3** (evidence-only commit `44717fd6`, tree `0515e45c` = merged main with
  FIX-E2E-MUTEX landed): two consecutive turnkey runs exit 1 with **48/8/0** and **45/11/0**,
  non-deterministic failing sets (only 4/8 overlap). Full W1/W2/W3 classification with run
  evidence: `watched-red-REGATE-WEB-009-R3-EVIDENCE-README.md` (copy of
  `/Users/justinrich/Projects/holocron/.tmp/REGATE-WEB-009-R3/EVIDENCE-README.md`).
  - W1 signatures: `share_token 'share-e2e-figures' drifted mid-test and the byte-exact restore
    failed ... — another writer is mutating the shared document` (1× run 1, 2× run 2).
  - W2 signatures: `Resolved seeded blob does not exist on the real filesystem`,
    `ENOENT: no such file or directory` mid-rename, asset-serving assertion failures
    (`origin served the asset`, `each of the 3 asset responses is 200 ...`,
    `owning token still serves the asset`) — all caused by reference-flow's rename windows
    running under the LEGACY `.tmp/WEB-006-blob-mutex.lock` lock that no canonical suite takes.

## The fix under test (this task's commit)

- REQ-1 (W2): every reference-flow blob mutation window (AC-2/AC-4 renames) and every fast
  asset-fetch window (AC-3 direct matrix, AC-5 token isolation) migrated to the canonical
  `withBlobMutex` from `canonical-reader-fixture.ts` (`.tmp/e2e-web/locks/blob-mutex`);
  the legacy lock paths + `withBlobMutationMutex` deleted entirely.
- REQ-2 (W1): the fixture no longer rewrites the shared row with a private reconstruction —
  it holds the canonical snapshot (`requireCanonicalFiguresFixture`, 5 nodes / 1 #wide /
  3 assets) and heals via the canonical byte-exact `restoreCanonicalDocumentBody` (verified
  no-op while the digest matches).
- REQ-3: the two consecutive turnkey green runs captured in this directory.

## GREEN (this task): two consecutive turnkey runs at HEAD, back-to-back

- `run-1.log` / `run-1.exit` = 0 — 56 collected, **passed=56 failed=0 skipped=0**, suite green.
- `run-2.log` / `run-2.exit` = 0 — 56 collected, **passed=56 failed=0 skipped=0**, suite green.
- Zero W1 signatures and zero W2 signatures in both logs (machine-checked by
  `verify-req2-byte-exact-restore.mjs` and `verify-req3-two-green-runs.mjs`).
- All 20 WEB-010 seeded-value console lines identical across the two runs
  (`seeded-values-run1-vs-run2.txt`).
- Canonical drift/restore contract observed healthy: **0** drift restores logged, **0**
  restore failures — the canonical suites' afterEach byte-exact restores were verified no-ops
  while reference-flow ran (`reference_drift_restores=0` in the REQ-2 verifier output).

## Discarded run (preserved outcome-keyed, never counted)

- `run-1.env-missing-blobroot.*` — operator omitted `E2E_BLOB_ROOT` (not part of the fix under
  test): 52/4/0, all four failures WEB-006 blob-root resolution from that spec's pre-existing
  off-by-one REPO_ROOT fallback; all 12 reference-flow tests PASSED, zero W1/W2 signatures.
  See `run-1.env-missing-blobroot.NOTE.txt`.
