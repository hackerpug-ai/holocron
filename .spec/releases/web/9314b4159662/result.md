# Failed · Web 9314b4159662

The Worker build passed. Five steps passed, S9 failed and nine steps remain incomplete. Web stays at 005539951e36. The release request remains pending.

The search fix in 9314b4159662 showed both uncategorized documents without the sleeping-device error. The first 50 and all 52 filtered IDs matched the archive. The [ID comparison](comparison.json) also covers reload, combined filters, clearing and a writerless backend. The judge found a separate problem with the research badge.

## V-3 · Library result badges

The Library displays a “research” badge on documents the Category filter excludes from research.

Save Orchard as Fulcrum and Winter report as laptop on a disposable archive, with no category. In the signed-in Library, select Fulcrum and then Category → research. Clear the filters, select Fulcrum and search for orchard. Compare the badges with the archive results. Set both categories to fixture and repeat the search.

**Expected**  The writer filter must clear on search and the visible results must not mislead the reader. The judge read the research badge as a category.

**Observed**  Both documents appeared with “research” before and after assigning fixture. The research category filter excluded Orchard. Both search responses matched the displayed IDs and the search request omitted writer.

See the [uncategorized search](images/unnamed-category.png), [categorized control](images/with-category.png) and [requests and responses](judge/m9/stdout.log).

The judge classified this as a product bug. The verification session assigns the likely cause to the check and preserves the failed verdict. HYPOTHESIS — The check conflates the three document kinds with the category facet. LIB10-005 specifies categoryToKind for the row and verbatim category values for the filter. Both the deployed baseline and this candidate map missing and unrecognized categories to the research kind. A reader can still mistake that badge for a filter value. See `packages/web/components/library/LibraryData.tsx` lines 44–54 and `components/organisms/LibraryRow.tsx` line 101 in the web package. The implementation driver should review the distinction before changing behavior.

**Next verification**  Compare the IDs and requests for both uncategorized and categorized results. Distinguish the three document kinds from stored category values. Check for misleading writer attribution or filtering independently of the kind badge. Retain both direct screenshots.

## Open work

The migration manager must recover the original ~/holocron-move-share.json, matching later snapshot and load receipt, distinct baseline, approved pre-split and withdrawn samples, restored and partial copies with inventories and files. The operator must supply ~/known-answers.json and ~/known-answers-approval.txt privately for the migration. S8 needs an authorized withdrawal of a formerly public sample. The release and migration operators need supervised update, incident and restoration windows with an approved circulating link, confirmed receiver, process-only ALERT_POLL_URL and before/after tool fixtures.

After a successful supervised S14 restore, the operator must run `pnpm -C packages/monitor run status` on their own unseeded Mac the next calendar day after 15:00 UTC and check their phone for that day’s “holocron-monitor alive” message. No qualifying restore time was supplied. No first-contact command ran.

- `oc-links-open-on-cloud-archive` remains landed pending S6, S7. Open red-hat notes — none.
- `oc-archive-way-back` remains landed pending S10, S11. Open red-hat notes — none.
- `oc-updates-and-trouble` remains landed pending S12, S13, S14, S15. Open red-hat notes — none.
- `oc-library-names-writer` remains landed pending S8, S9. Open red-hat notes — none.

No selected holdouts, earlier broken promises or exclusions in the promise list. [The isolated rehearsal](rehearsal.md) left [zero cloud resources](hosted/absence.json). The independent judge skipped S6, S7, S8, S10, S11, S12, S13, S14, S15. Each skipped step produced a missing judgment and a mismatch in [recomputation](gate-verification.json). The S9 screenshot and ledger were accepted as evidence of the failure. See [all gate results](GATE-RESULTS.md).
