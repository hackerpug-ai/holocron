# Web verification failed at d5c80faa9ffc

The Worker built. Four steps passed, one failed and ten could not run. The live reader returned HTTP 200 with its canary marker. The release remains on hold. No production change was made.

## V-1 concerns the check

The check removed all credentials and required both commands to name CANARY_TOKEN. Promotion named CANARY_TOKEN and status named HOLO_KEY_MCP. Both exited 1 with empty stdout and directed the operator to Doppler holocron/dev.

The judge marked step 3 as a product failure against the literal expectation. I set that expectation too narrowly. RDR-004 AC-2 requires the command to identify a missing variable and gives no order. There is no confirmed reader defect here. The original failure stands in the ledger. Check each command with only one required value missing, or accept the first missing variable when several are absent. Do not require status to name CANARY_TOKEN ahead of HOLO_KEY_MCP.

## What remains

- Steps 6–7 and 10–11 need the original migration share record and restored snapshot, the corresponding rehearsal archive with PublicReader, and the rehearsal web Worker. Cloudflare returned 10007 for that Worker. No link parity, figure, withdrawal, rollback or abandonment result is available.
- Steps 8–9 need an archive preview running this revision, a signed-in Library and the approved writer fixtures. The preview version dates from November 8, before the writer changes.
- Steps 12–14 need a supervised drill, an alert read address and the approved rehearsal inputs. The three migration files were absent or empty here. Door compatibility, revocation, rollback, alert delivery and recovery remain unproven.
- Step 15 needs the operator’s Mac and phone the day after the drill, after 15:00 UTC.

The linked promises about surviving, moved and retired tool names and revoked keys all wait on step 14. No older promise was established as already broken. No holdout selection was found. All four outcomes stay landed. No fixes were made in this session.

## Review notes

- oc-links-open-on-cloud-archive has no open red-hat notes.
- oc-library-names-writer has no open red-hat notes.
- oc-archive-way-back has no open red-hat notes.
- oc-updates-and-trouble has no open red-hat notes.

## Evidence limits

The judge used terminal captures from this session. Its shell policy prevented direct execution. The web driver is a draft. The service verifier and gate recomputation both found the failed third step. The standalone gate was in the records checkout and the final shell verifier could not resolve it in the separate clean checkout. That verifier flags each skipped step as missing judgment and a result mismatch. The service verifier reports these ten steps as blocked. The assembled evidence cannot support a pass.

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/web` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/web` to prove `packages/web/verify/` and remove its Draft label.
