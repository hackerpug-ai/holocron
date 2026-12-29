**UNVERIFIED**

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/archive` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/archive` to prove `packages/archive/verify/` and remove its Draft label.

# Archive verification failed at a5a81c2ea8ee

The return rehearsal stopped before the change journal could open. Keep the current system authoritative. This check released nothing, left the release request in place and kept all four outcomes at their existing status.

## What this means for you

In a separate synthetic abandonment test, one client remained active after a failed revocation. The temporary store was disposed of.

The archive could read all 75 live links on the private copy. A separate comparison found the same 1,902 document IDs and no differing fields. The product still exited 4 at the rehearsal archive document comparison and reported zero steps. We could not verify a switch back with all changes intact. See the [return observations](return.json).

The candidate completed the hosted 100-key comparison that previously failed. D1 returned 100 rows and then one. Resume resent no chunks, and after one row changed the importer refused the destination. The new return diagnostic identified the failing phase. The underlying cause remains unknown. See the [import observations](import.json).

## First contact

In the ordinary operator shell, ./bin/holo migrate way-back --json exited 0 and printed the six steps, retained and excluded data, and recovery instructions. No fixture or write was used.

## Independent review

The archive check accepted four forward-only migrations and 24 Worker tests. The judge returned FAIL. Final acceptance returned fail. Out of 17 steps, 8 passed, 4 failed and 5 were blocked. The first judge terminal timed out before its first action. A fresh judge used the unchanged captures and ran the first-contact command directly. The scope hook denied access to a separate availability note. All 17 actions ran with matching before and after identities. Bash 5.3 completed final acceptance after the system shell could not parse the verifier. The [synthetic results](synthetic.json) summarize pagination, the Library, hosted calls, refusals and rollback. The [evidence index](evidence-digests.json) identifies unmodified records kept locally to protect private documents, addresses and operator information.

| Step | Result | Observation and limits |
|---|---|---|
| S1 | pass | The guide explained journaling, pausing, collecting, reconciling, verifying and changing authority, including what happens on failure. |
| S2 | pass | New credentials appeared once. Duplicate requests left access unchanged. Restricted operations were refused. |
| S3 | pass | The revoked client received a named refusal within 60 seconds. The other client retained access and the name could be reissued. |
| S4 | pass | The catalog, document changes, share state, research and figure read-backs were exercised on disposable content. |
| S5 | pass | Moved lookups named hybrid_search. Retired tools explicitly reported retirement. |
| S6 | fail | List pages of two and one matched the full order. One vector call also supplied an unsupported filter. The independent ranking and lease observations were separate. |
| S7 | blocked | A synthetic legacy row and the signed-in header were visible. No approved historical row or public card was available. |
| S8 | fail | The hosted menu showed zero choices against four on the door and later stopped at the share filter. The separate local check matched two choices and all 52 rows. |
| S9 | blocked | The hosted 101-row import matched, resume sent zero chunks and a changed row was refused. The operator’s approved search pairs were unavailable. |
| S10 | blocked | All 75 private paths returned expected bodies with no-store. Separate synthetic readers exercised the comparison controls. Full paired original and rehearsal figure and browser checks remain open. |
| S11 | pass | Synthetic withdrawn and unissued addresses returned the same 404 page and policy. The separate missing figure and outage controls returned 502 with no-store. |
| S12 | fail | The return stopped during document comparison with exit 4 and zero steps. An independent comparison of 1,902 rows found no differing fields or unmatched IDs. |
| S13 | fail | Abandoning the paused private copy preserved the document and link inventory, kept the old authority and left no active client. An earlier local revocation attempt while paused failed before disposal. |
| S14 | blocked | An isolated promotion reached 10%, 50% and 100%. A forced failure at 10% rolled back. No positive public link was authorized. A complete post-rollback tool check was missing. |
| S15 | blocked | Live status and an accelerated receiver were available. No attended external alert drill or elapsed daily interval was observed. |
| S16 | pass | Two separately provisioned archives answered surviving names. The first returned 40 retirement notices, two moved replies and a named 401 before and after recovery. |
| S17 | pass | In the ordinary operator shell, ./bin/holo migrate way-back --json exited 0 and printed the six steps, retained and excluded data, and recovery instructions. No fixture or write was used. |

## Acceptance discrepancies

Each skipped step lacks a judgment. The record marks it blocked and final acceptance counts it as a failure.

- S7 · judgment-missing
- S7 · result-mismatch
- S9 · judgment-missing
- S9 · result-mismatch
- S10 · judgment-missing
- S10 · result-mismatch
- S14 · judgment-missing
- S14 · result-mismatch
- S15 · judgment-missing
- S15 · result-mismatch

## Findings

### V-1 · gate S6

One vector request used an unadvertised filter. The vector call must use only embedding, embeddingSpaceId and limit. I also sent filters on one call. It returned a response, which cannot prove filtering. The separate supported list, score and lease checks retained their results.

Evidence is in [S6](gate-summary.json) and the [ordered cursor comparison](synthetic.json). HYPOTHESIS — check.

### V-2 · gate S8

The hosted Library capture showed zero writer options when the door listed four. The expanded choices must match the same settled inventory. I read the options immediately after the click, without waiting for the menu to populate. Selecting fulcrum then succeeded. The hosted share filter assertion later failed. The judge classified this as a product bug. A timing error in the check remains plausible because the separate local check waited for both options and matched the door. That check cannot settle the hosted discrepancy.

Evidence is in [S8](gate-summary.json) and the [separate local inventory](synthetic.json). HYPOTHESIS — check.

### V-3 · gate S12

The return rehearsal still stops before opening the change journal. This continues V-4 of the earlier repair. On an isolated matching restore, select an existing update document and a live withdrawal, run the local return rehearsal and verify the changed records before switching authority. The door was ready and an independent comparison matched 1,902 rows. The command exited 4 during rehearsal archive document comparison with no steps emitted. Writes were still unpaused and the selected link remained live. The diagnostic identifies the stage but does not establish the cause.

Evidence is in [the private aggregates](return.json) and [S12](gate-summary.json). HYPOTHESIS — product.

### V-4 · gate S13

The incomplete synthetic archive retained one active rehearsal client after abandonment. Issue a local move client, abandon an incomplete copy, check that late writes are refused, revoke the client and count remaining active client records. The archive paused and preserved the original records. Revoking the move client exited 1 and the active count remained one before the temporary store was destroyed. The separate private copy started and ended with zero clients, so it could not demonstrate removal.

Evidence is in [the isolated client count](synthetic.json) and [the private control](return.json). HYPOTHESIS — product.

## Pending work

No promise was removed or established as already broken. No holdouts or post-deployment steps were selected. The owner still needs to approve the search pairs, identify historical and withdrawn samples, authorize a positive reader control and observe the alert drill with an approved receiver. The private snapshot stayed local. The disposable clone and hosted resources were removed.

- `oc-links-open-on-cloud-archive` — blocked. Open red-hat notes — none.
- `oc-archive-way-back` — fail. Open red-hat notes — none.
- `oc-updates-and-trouble` — blocked. Open red-hat notes — none.
- `oc-library-names-writer` — fail. Open red-hat notes — none.

The failed verification stays with repair `archive-4e0bfd9ae553`. No repair or outcome change was made in this session.
