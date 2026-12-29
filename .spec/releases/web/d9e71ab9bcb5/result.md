# Failed · Web d9e71ab9bcb5

The independent judge reported BLOCKED overall and listed no product defect. The required recomputation returned FAIL because the ledger marks the S8 timing check as failed. The Worker build passed. Six steps passed, S8 failed and eight were incomplete. Web remains at `005539951e36`. The release request stays pending.

The Library now labels document kinds explicitly. The [search and filtering check](comparison.json) passed. Both searches matched the archive, paging showed all 52 matching documents and combining filters reduced the list to three. The writer header check did not finish successfully.

## V-4 · Writer header and archive read

The Winter report header timed out and the archive read after unsharing returned Cloudflare error 1042.

On a disposable preview, save Winter report as laptop, edit it as fulcrum, unshare the private record and read it through the archive. Open the document from the signed-in Library and inspect its header. Compare the result with Orchard, saved by fulcrum and edited by laptop.

**Expected behavior**  The archive read, Library row and document header identify the original writer after editing and withdrawal.

**What happened**  The Winter report row and edited document read showed laptop. The subsequent read after unsharing returned HTTP 404 with workers_dev_script_not_found. The browser timed out after 18 seconds waiting for the header. Orchard showed fulcrum on the row and header. The legacy document retained its label after editing. No incorrect writer was observed.

The judge classified S8 as timing. The preview route also returned 1042 on the first request after laptop revocation. The header timeout has no captured network response, so its relationship to the routing error is unknown. The likely cause is in the check or its environment. See [the browser and archive captures](observations/S8.txt) and [the Library list](images/list8.png).

**Next verification**  Confirm the run-owned preview is serving before exercising the writer journey. Preserve the first response for each read and capture the page and network response if a header times out. Keep routing failures distinct from writer mismatches.

## Remaining observations

The migration operator needs the original share record, known answers and approval, matching snapshot and load receipt, distinct home inventory, circulating and withdrawn links with figures, and restored and partial copies. The writer check needs a formerly public sample approved for withdrawal. The release operator needs a supervised update, incident and restore window with an approved alert receiver, its read address and before and after tool fixtures.

The operator needs to run `pnpm -C packages/monitor run status` on their own Mac the day after a successful supervised restore, after 15:00 UTC, and confirm that day’s “holocron-monitor alive” message on their phone. No qualifying restore or first-contact observation was available.

- `oc-links-open-on-cloud-archive` remains landed pending S6, S7. No open red-hat notes.
- `oc-archive-way-back` remains landed pending S10, S11. No open red-hat notes.
- `oc-updates-and-trouble` remains landed pending S12, S13, S14, S15. No open red-hat notes.
- `oc-library-names-writer` remains landed pending S8. No open red-hat notes.

The judge skipped S6, S7, S10, S11, S12, S13, S14, S15. No holdouts were selected. No previously broken promises were identified or set aside. [Rehearsal details](rehearsal.md) include [cleanup evidence](hosted/absence.json). See [all gate results](GATE-RESULTS.md).

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/web` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/web` to prove `packages/web/verify/` and remove its Draft label.
