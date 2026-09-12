# FIX-EDGE-006-2 — cycle 2 evidence notes (COMPLETED: production release landed)

Cycle 1 (blocked attempt + rollback + root cause) is preserved under `../cycle-1/`.
Unblock: FIX-EDGE-006-3 merged the mk6 observability lineage into the JSON-capable tree;
worktree HEAD became merge `0cad339bc` (orchestrator-merged, zero conflicts).

All times GMT. Host: `holocron`. Token: `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`.
CF Access creds from `.env` (values never in evidence; set-cookie JWTs filtered live).

## Timeline

| Time | Event | Evidence |
|---|---|---|
| 15:05:33 | RED confirmed still live: `Accept: application/json` → **200 `text/html; charset=utf-8`** | `red/ac1-json-accept-curl.txt` |
| 15:05 | BEFORE state: mastra on `e3db189e`/`b712073c`, 12/12 healthy, `/health` 200; rollback anchor `e3db189e` present in registry (buildx resolves) | `red/host-before-state.txt` |
| 15:06 | Staged `0cad339bc` on host (git archive 167.9 MB → `stageExactRelease`): image `localhost:5000/holocron-platform@sha256:af9c1bf0…`, previous pinned `e3db189e`, compose sha `7dfce783…` (OBS-wired), revision label verified `0cad339bc…` | `host-artifacts/stage.stdout.json`, `release-manifest.json` |
| 15:08 | First apply attempt failed at CLI load: `Cannot find module 'drizzle-orm/postgres-js'` — merged lineage's CLI import graph needs deps in the staged tree (new since cycle 1). Fixed with `npx -y pnpm@9.15.4 install --frozen-lockfile --ignore-scripts` in the staged src (drizzle-orm 0.45.2 resolved; image unaffected — builds its own deps) | runbook "Apply" section documents the step |
| 15:09:21 | **`deploy:apply --authorize` SUCCEEDED**: `authorized=true`, image `af9c1bf0…`, `sourceRevision=0cad339bc…`, 12 services, `volumeDeletions=0`, generation `holocron-7a1ea958…` | `host-artifacts/apply.json` |
| 15:10 | AC-3: 12/12 `healthy`; mastra+scheduler on `af9c1bf0…` / revision `0cad339bc…`; loopback `/health` **200** `status=ok`, `observability.ready=true`, `exportState=ready`, `failing_dependency=null` — the strict gate passes for real | `host-artifacts/after-state.txt` |
| 15:10:37 | **AC-1 GREEN: `Accept: application/json` → 200 `content-type: application/json`**, body parses to `{category, content, createdAt, title, updatedAt}`, title = "The Factory as One Harness Runtime…", content 7556 chars — the reviewer's finding is reversed | `green/ac1-json-accept-curl.txt`, `green/ac1-json-body.json` |
| 15:10:37 | **AC-2 GREEN: no Accept → 200 `text/html; charset=utf-8`**, `<!DOCTYPE html>` incumbent shape | `green/ac2-html-curl.txt`, `green/ac2-html-body.bin` |

## AC-2 byte-delta analysis (shape unchanged, bytes differ — expected, not a regression)

The HTML body is not byte-identical to the pre-release incumbent (13358 → 13548 bytes).
Element-wise diff attributes every delta to already-reviewed main commits released with
this image, none of them this task's doing:

1. **SEC-001 HIGH-1 full entity escaping** (`article.ts` `inlineMarkdown`/description):
   document-derived `'` → `&#39;` and `"` → `&quot;` (stored-XSS hardening; text content
   identical after unescape).
2. **Table markup fix** (`markdownToHtml` table-placeholder restore): old emitted a
   malformed `<p></tbody> </table>` mashup; new emits proper `</tbody>\n</table>`.

Contract checks that matter for the incumbent reader: 200, `text/html; charset=utf-8`,
doctype/layout/meta structure unchanged, same document, same title/description text.
Deeper twelve-link parity is READ06-001's job (next task in the sprint).

## Runbook delta (AC-4)

`docs/ops/release-platform-origin-docs.md` edited this cycle — the merge DID change the
procedure: new mandatory step `npx -y pnpm@9.15.4 install --frozen-lockfile
--ignore-scripts` in the staged src before apply (CLI import graph now includes
drizzle-orm). "Known blocker" section annotated RESOLVED (FIX-EDGE-006-3) with the
cycle-2 success recorded. Everything else in the runbook ran unchanged.

## Rollback posture (unchanged from cycle 1, verified live there)

Rollback = apply the previous lock `~/Projects/holocron/.tmp/releases/b712073c…/out/image-lock.json`
(procedure in the runbook, executed for real in cycle 1, ~1 minute, volumes preserved).
Anchor `e3db189e` remains in the registry. No rollback was needed this cycle.
