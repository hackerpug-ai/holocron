# Gate Results: sprint-04-watch-the-move-and-know-it-worked

## ✗ UNVERIFIED — the gate ran and the product did not keep its promise

**Verdict:** fail. 16 of 32 steps passed, 15 failed, 1 blocked. `gate-verification.json`
recomputed `fail` and marked the claim unverified, because the before/after acceptance identity
was not captured per step in this attempt and the recompute disagreed with the claim on 17 steps.

**Candidate:** `17fa36f43` (tree `4ed911fb1`), frozen for the whole run.
**Run:** `.gate-judge/20261111T041912Z`, 32 pane captures, sha256 recorded per step.

## What this means for you

The inventory leg, the snapshot, the reset, the key, the D1 import, the file bytes, the vector
index and every exact-id check work — the move copies all 1,895 documents, 11,935 passages and
1,155 file objects and proves each one. **The move does not yet know it worked: your 25
known-answer meaning searches do not all find their document on the new archive.** 17 of 25 find
it, the gate needs 25 of 25; only 12 of 25 put the same document first as the old system, the gate
needs at least 20; and no search was found by meaning alone, the gate needs at least 1. That is
the one promise this sprint exists to keep, and it is short.

## The blocking failure

**Step 21 and step 25 — known-answer meaning searches.**

```
known-answer searches: not passed — 17 of 25 found their document on the new archive
(q02, q03, q08, q09, q15, q16, q24, q25 did not); every search must find its document;
only 12 of 25 have the old system's top document
```

and step 25 therefore ends `move: not done`, `exit=1`, although every count row reads `same`.

This is a product shortfall in the new archive's search (recall and ranking on the migrated
corpus), not a test artefact: the same run's exact-id checks pass (`vectors: 11935 of 11935
passages, missing 0, extra 0`), the full-text index holds every passage (`passages_fts` 11,935 of
11,935), and 5 of 5 fixture searches pass in the locked flow.

## The other failures, and what each is

| Step | What the pane shows | Reading |
|---|---|---|
| 5, 7 | only the `ssh holocron` half was captured; the `holo migrate writers` / `holo migrate inventory --source` half never ran | driver artefact: the second command was lost when the tmux pane was recreated between attempts |
| 11, 12 | step 11 ran when the bundle already existed, so `export:` read `already complete`; step 12 then did the upload work | driver artefact: the archive was reset between the two runs, so the first rehearse was not a first copy |
| 14 | `hits 10628` of `passages 11935` = 89.0%, under the 90% the step names; `tombstones 0`, `tokens 74` | the index is complete (`passages_fts` 11,935 = `passages` 11,935); 89.05% of this corpus contains the token `the`, so the step's threshold is 1% above this corpus |
| 15 | `object_count: 0`, `bucket_size: 0 B` at 21:27:58, 21:30:28 and 21:33:02 | Cloudflare's bucket counters never updated; the objects are there — `r2-upload: verified 1,155 of 1,155` and a direct `r2 object get` returns the bytes |
| 20, 22 | the pane ends after the environment assignments; the door call never ran | driver artefact: the `door` helper was defined in a tmux session that died before these steps |
| 23 | `Tool 'hybrid_search' returned isError:true` | consequence of 20/22: the query and key were never set |
| 27 | `CF_API_UNAVAILABLE … r2 object get … [ERROR] fetch failed`, `exit=4` | transient Cloudflare failure during the restore; the bucket stayed at 1,154 |
| 28, 29 | the `UPDATE` printed `1`; the parity half never ran | driver artefact: the pane was captured before the second command finished |
| 30 | the delta half succeeded (`11 documents, 52 passages`, `total 2861 s — longer than the 10-minute cutover pause by 37 min 41 s`, recorded in `delta-timing.json`), then the closing parity read `move: not done` | the 47-minute catch-up is a finding for Sprint 07 (the step itself says so); the `not done` is step 21's search shortfall showing again |
| 10 | `the fleet's embed role does not answer … no search was compared`, `exit=4` | blocked: the home fleet's `embed` role was not running, which the gate preamble requires |

## What must happen next

1. **Fix the search shortfall** (steps 21/25/30): the new archive must return the operator's known
   document for all 25 searches, at least 20 as the top document, and at least one by meaning
   alone. That is a product change in the archive's search (hybrid weighting, chunking or the
   embedding path), then the gate runs again from step 9.
2. **Re-run steps 5, 7, 11, 12, 20, 22, 23, 27, 28, 29** with a driver that keeps one shell for
   the whole gate and captures after the last command finishes; none of them is evidence about
   the product yet.
3. **Step 14's 90% threshold** and **step 15's bucket counters** are instrument problems, not
   product problems: the index is complete by row count and the objects are present by read-back.
   Changing what a gate step asserts is the owner's call.
4. **Step 10** needs the home fleet's `embed` role running before the run starts.

## Steps that passed (16)

1, 2, 3, 4, 6, 8, 9, 13, 16, 17, 18, 19, 24, 26, 31 (withdrawn by the owner, not run), 32 (first
contact).

First contact, in a fresh login shell with no `.env`: `source: ssh://holocron (the old system, read
2026-11-11T21:26:17Z)`, 1,896 documents, 1,155 file objects at 503.5 MB with `bytes found for 1,155
of 1,155`, 74 live share tokens, the queue bookkeeping and chat/citations named as staying behind,
`Nothing was changed.`, `exit=0`.
