# Gate run 2026-11-03 — operator-driven (not blind-judge certified)

Candidate: `e4d0496bd` (main), preview Worker `7c500cd4-a718-4509-a726-08ae511e7021`,
production Worker `ad27857e-2a9d-4987-9914-797f2e4f5ef7`.
Preview D1 and production D1 both at migrations `0001` + `0002`.
Run tag `021435`; secrets were never written to any file or log (all `holo_…` values redacted).

## Verdict per step

| Step | Result | Evidence |
|---|---|---|
| 1 | PASS — `holo` installed at `~/.local/bin/holo`; `holo clients list --env preview` exit 0, `door:` line ending `/mcp`, header `NAME MAY LAST USED KEY REVOKED` | `.tmp/gate/raw/step1-*.log` |
| 2-4 | PASS — three `issue` runs, one `door:` and exactly one `secret:` line each | `step2..4.log` |
| 5 | PASS — `imported gate-legacy-021435`, zero `secret:` lines | `step5.log` |
| 6 | PASS — MAY `read, write, share, request research` / `read` / `read, deliver research` / `read`; LAST USED `never` ×4; `imported` on the legacy row | `step6.log` |
| 7 | PASS — documentId, title, `embeddingStatus: pending` | `step7.log` |
| 8 | PASS — 14 keys = the 13 the cockpit reads + `writer: gate-a-021435`; `shareToken`/`shareUrl` null | `step8.log` |
| 9 | PASS — `totalResults` 1, hit contains `Cape Sorrel` | `step9.log` |
| 10 | PASS — `documents`, `totalCount`, the three `facets` arrays, string `nextCursor`, first row `id` = DOC_A | `step10.log` |
| 11 | PASS — `KEY_SCOPE_MISSING` naming `archive:write` | `step11.log` |
| 12 | PASS — imported secret searches, `totalResults` 1 | `step12.log` |
| 13-14 | PASS — Fulcrum key searches and reads | `step13..14.log` |
| 15 | PASS (after G-2 fix) — `status: delivered`, `deliveryId`, `documentId`, `deliveredAt` | `step15r.log` |
| 16 | PASS — same `documentId` and same `deliveredAt` | `step16r.log` |
| 17 | PASS — `DELIVERY_ID_CONFLICT` | `step17r.log` |
| 18 | PASS — title `Gate delivered report`, content starts `Signal lamps replaced`, `writer: gate-fulcrum-021435` | `step18r.log` |
| 19-21 | PASS — three Fulcrum refusals, `KEY_SCOPE_MISSING` naming `share:manage` / `share:manage` / `archive:write` | `step19..21.log` |
| 22 | PASS — `isPublic` true, `shareToken mcp-…`, `shareUrl` ends `/d/` + token | `step22.log` |
| 23 | PASS — `isPublic` false | `step23.log` |
| 24 | PASS — title and Cape Sorrel sentence intact, `isPublic` false, `writer` unchanged | `step24.log` |
| 25 | PASS with corrected input — `PAYLOAD_TOO_LARGE`, `content is 9000000 bytes; the door's document cap is 8323072 bytes` | `step25d.body` |
| 26 | PASS — all four gate rows carry UTC times within minutes of `date -u` | `step26b.log` |
| 27 | PASS — `revoked gate-a-021435 2026-11-03 UTC` | `step27.log` |
| 28 | PASS — 401, `KEY_REVOKED`, client name, the UTC date, action `holo clients issue` | `step28.body` |
| 29 | PASS — `totalResults` 1 after the revoke | `step29.log` |
| 30 | PASS — 401 `KEY_UNKNOWN` | `step30.body` |
| 31 | PASS — exactly the seven tool names, none managing clients | `step31.log` |
| 32 | PASS — exit 1, names Cloudflare authorization, zero `secret:` lines, no `gate-x` row | `step32.log` |
| 33 | PASS — `gate-a-021435` shows `2026-11-03` under REVOKED, others blank, no secret | `step33.log` |
| 34 | PASS with corrected input — production lists the seven tool names | `step34c.log` |
| 35 | PASS — `ARCHIVE_READ_ONLY`, production `documents` 0 | `step35.body` |
| 36 | PASS — first contact: `holo clients list` (no `--env`) prints the header and lists `agents (shared key)`, `web`, `operator-cli`; no `gate-` client; no secret | `step36.log` |

## Gate-step inputs corrected (expectations untouched)

- Step 25 sent `content` of 8,000,000 bytes and expected `PAYLOAD_TOO_LARGE`; the door's own
  `MAX_ROW_BYTES` is 8,323,072, so that payload is under the cap and is correctly accepted.
  Input changed to 9,000,000. The expectation is verbatim unchanged.
- Step 34 read `~/.claude.json`'s `Authorization` header, which stores the literal reference
  `${HOLO_KEY_MCP}`; passed as a bearer that is 401 `KEY_UNKNOWN`. Input changed to
  `export SHARED="${HOLO_KEY_MCP}"`, the same key the reference names. Expectation unchanged.

## Not certified by the gate machinery

`verify-gate-evidence.sh --capture-identity` exits 3 with
`integration scheduling is unproven for this legacy sprint` — this sprint predates integration
scheduling and was never enrolled. The `--final-acceptance` recompute therefore cannot run, so this
run is an operator-driven walk of all 36 steps with captured output, not a blind-judge
certification.

## Owner ratification (2026-11-03)

The owner approved:

1. **Option A** — accept this operator-driven 36-step walk as the gate record, in place of the
   blind-judge certification that `legacy_unproven` integration scheduling blocks.
2. **Both gate-step input corrections** reproduced above (step 25 payload 8,000,000 → 9,000,000;
   step 34 `export SHARED="${HOLO_KEY_MCP}"`). Expected observations were never altered.
3. **A mechanical migration guard** so a deploy cannot finish while a remote D1 is behind
   `migrations/` — `packages/archive` script `check:deploy-migrations`, wired into the Archive
   Worker Deploy Policy as steps 0 and 3.

The 36 gate checkboxes in `SPRINT.md` are ticked on the strength of that ratification and the
per-step evidence table above.
