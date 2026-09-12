# MCP-005 — cycle-3 (reviewer remediation: AC-7 fetch-live corpus-probe defect)

Reviewer finding: in --fetch-live mode, section 3 probed the LOCAL corpus fixture
(…b00000000013) against ORIGIN_URL — production holds no share-e2e corpus (credentialed
probe -> 404), so the gate could never pass, and a hypothetical production fixture
would have been shared with no revoke. AC-1..AC-6 and TC-9 were approved as-is.

Fix (retarget design): --fetch-live mode now SKIPS the corpus probe/share entirely
and mints the PURPOSE-MADE THROWAWAY as the no-drift return value under test
(tools/list -> store_document throwaway -> share_document throwaway -> compare
served-description origin vs new URL(shareUrl).origin). The corpus probe now lives
ONLY in the non-fetchLive branch (mint-e2e-share-link.mjs: if (fetchLive) {throwaway}
else {get_document probe + fixture share}); --fetch-live --document-id is rejected
outright. Preflight order, throwaway-only sharing, revoke-in-finally on both paths,
and residue printing are unchanged; TC-9 behaviour byte-stable.

GREEN evidence (no production run — the task scopes --fetch-live RUN behind EDGE-007):

- MCP-005-mint-local-pass.log — local mode unchanged: exit 0, no-drift verdict + PASS.
- MCP-005-fetchlive-nonprod-halt.log — --fetch-live with no VERIFY_ORIGIN_URL -> exit 1
  at the forced preflight (silent-fallback refusal), nothing created.
- wrapper preflight case (in MCP-005-drivers.local-green.log) — --fetch-live PINNED to
  loopback -> exit 1 at the production-only guard; stdout has 0 'served description:',
  0 store_document, 0 shareUrl, 0 'does not exist' (the corpus probe never ran);
  --fetch-live --document-id rejected ('mints a PURPOSE-MADE throwaway').
- MCP-005-fetchlive-403-halt.log — production host + stripped creds -> exit 1 at the
  Access probe (exact halt line), 0 creation, byte-stable TC-9 behaviour.
- MCP-005-drivers.local-green.log — full wrapper on a fresh v19 boot: 5 pass / 0 fail
  (AC-4, TC-5, AC-5 with the nested sprint-05 parser at 4 pass / 0 fail / 32 expects,
  AC-6, and the NEW preflight case); AC-7/TC-9 correctly production-gated.
- MCP-005-tc9-access-403-halt.log — TC-9 wrapper case live: 1 pass / 0 fail.

Structural proof: the only get_document wire call sits inside the non-fetchLive else
branch (mint-e2e-share-link.mjs:287-321); the fetchLive branch (line 252) goes
tools/list -> store_document(throwaway) -> share_document(throwaway).

AC-1..AC-6 untouched and green: lockstep 3 passed (3) unchanged from cycle-2 (file
not modified this cycle); local driver behaviour byte-identical.
