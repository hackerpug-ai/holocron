# Gate report — sprint 12

**Verdict: FAIL**

24 of 33 steps passed on their final attempt. Nine failed: S4, S7, S8, S12, S21, S24, S26, S28, S32.

**blind:** false. The harness cannot restrict read tools. I did not open the repository (no product source, no task files, no tests, no human-flows). I used this run directory, the evidence logs, and the screens the steps opened.

## First contact

| | |
|---|---|
| Command | Open everyday Google Chrome to `https://docs.holocrnlib.com/library`, window 1600 px wide. No private window. No `127.0.0.1` window. |
| Machine | `id -un` = justinrich. `hostname` = Justins-MBP-2.lan. `HOME` = /Users/justinrich. |
| Session | Already signed in as justin@hackerpug.com. The e2e password was not typed into production. |
| What I did | Opened "Interviewing for and Identifying Product Requirements" (`cab94cad-09f3-4733-8f46-e40b097c11ac`). The switch labelled `Public link` was off. Turning it on showed `https://docs.holocrnlib.com/d/mcp-080105e4-eea2-4014-8914-dbf73bb5ff43` in full, with no `...` and no `preview`, and the operator URL stayed on `/library/`. Copy link showed `Link copied`. Pasting into the address bar matched that URL; Escape did not navigate. Open opened a new tab at that same URL. The recipient page said "Shared from Holocron" and the same title. I did not see figures on that page. The switch was turned off. Reload said "This document is no longer shared." |
| Screenshot | `step-S33-1.png` (window 11391). Copy: evidence `step33.png`. |
| Promise | A document is toggled public, its canonical link is copied in one action, and the same control opens the real public URL so the operator sees the recipient's exact page - figures included - before sending it. One document, one link. |
| Verdict | pass |

## Steps

| Step | Action | Expected | Observed | Verdict | Screenshot |
|---|---|---|---|---|---|
| S1 | Clear ports 8788 and 14112 | no output from either `lsof` | Final lsof printed no lines (exit 1). Stopped pgids 33126, 30549, 37264, and 26700. Left postgres 55412, port 4111, and pgid 20356. | pass | step-S1-1.png |
| S2 | Start private Postgres | last line `holocron_nonprod:55412` | exit 0; last line `holocron_nonprod:55412` | pass | step-S2-1.png |
| S3 | Apply local D1 migrations | exit 0 and `No migrations to apply` or `0001_auth_tables.sql` | exit 0; `No migrations to apply!` | pass | step-S3-1.png |
| S4 | Hold the stack | worker `http://127.0.0.1:8788`, origin `http://127.0.0.1:14112`, seed JSON with 19 / 6 / seed_version 19 | Attempt 2: worker is `http://127.0.0.1:8788` and origin is `http://127.0.0.1:14112`. Seed line is `e2e-web: seed gate passed in 1.0s (documents=19 document_assets=6)`. It does not contain `"documents": 19`, `"document_assets": 6`, or `seed_version`. Services ready: `e2e-web: services ready — origin http://127.0.0.1:14112 (pid 41162), worker http://127.0.0.1:8788 (pid 41418)`. | fail | step-S4-2.png |
| S5 | Unique share-token index | index definition, duplicate-key error, count `0` | Index line matched. `ERROR: duplicate key value violates unique constraint "documents_share_token_live_unique"`. Count printed `0`. | pass | step-S5-1.png |
| S6 | Three document shapes | the two pipe rows and `share-e2e-figures` | Both rows and `share-e2e-figures`, exit 0. | pass | step-S6-1.png |
| S7 | Share, unshare, then psql | shareUrl starts `https://docs.holocrnlib.com/d/mcp-`, then `f\|NULL` | Attempt 2: share printed `"shareUrl":"https://docs.holocrnlib.com/d/share-e2e-revoked"` (not `mcp-`). Unshare grep was empty. psql printed `f\|NULL`. | fail | step-S7-2.png |
| S8 | Unsigned then signed-in share | `401`, then signed-in `NOT_FOUND`, never `BAD_GATEWAY` or 502 | Attempt 2: unsigned printed `401`. Browser sign-in HTTP 200, then share status 400 `BAD_REQUEST` (Zod: id required, unrecognized key `json`). No `NOT_FOUND`. No `BAD_GATEWAY`. No 502. | fail | step-S8-2.png |
| S9 | BFF share mutation tests | exit 0 and `0 fail` | Attempt 2: exit 0, `6 pass`, `0 fail`, 178 expect() calls. | pass | step-S9-2.png |
| S10 | Share mutation boundary tests | exit 0 and `0 fail` | Attempt 2: exit 0, `4 pass`, `0 fail`. No `Location`. No `stack frame`. | pass | step-S10-2.png |
| S11 | Unshare document 7 | the unshare JSON line and `f\|NULL` | `tools/call unshare_document via POST /mcp -> {"documentId":"00000000-0000-4000-8000-b00000000007","isPublic":false}`. psql `f\|NULL`. | pass | step-S11-1.png |
| S12 | Core Playwright flow | `1 passed`, exit 0 | exit 1, `1 failed`. Doc 7 token none (wanted `share-e2e-legacy`). Doc 19 token none (wanted `share-e2e-revoked`). | fail | step-S12-1.png |
| S13 | Read record line 1 | navigations 0, url after 1, canonical true | that exact line, exit 0 | pass | step-S13-1.png |
| S14 | Read record line 2 | rendered URL equals postgres, 70 chars, not truncated | that exact line, exit 0 | pass | step-S14-1.png |
| S15 | Read record line 3 | clipboard matches, `Link copied` | that exact line, exit 0 | pass | step-S15-1.png |
| S16 | Read record line 4 | new tab equals rendered URL, not a preview, 3 figures | that exact line, exit 0 | pass | step-S16-1.png |
| S17 | Read record line 5 | `Public link`, not inside the column | that exact line, exit 0. No `Share publicly`. | pass | step-S17-1.png |
| S18 | Reading-column parity | `1 passed`, exit 0 | `1 passed (2.0s)`, exit 0. No `Share publicly`. | pass | step-S18-1.png |
| S19 | Document-state tests | exit 0 and `0 fail` | exit 0, `5 pass`, `0 fail`. No `Share publicly`. No `expected 0 to be 1`. | pass | step-S19-1.png |
| S20 | Look at the flow screenshot | two panels, switch labelled `Public link` | Two panels. Left has `Public link`, Copy link, and Open. Right is the public page with three pictures. | pass | step-S20-1.png |
| S21 | Edge Playwright flow | `1 passed`, exit 0 | exit 1, `1 failed`. Same missing doc 7 and doc 19 tokens as S12. | fail | step-S21-1.png |
| S22 | Read edge record line 1 | two share surfaces, six routes, zero on chats | that exact line, exit 0 | pass | step-S22-1.png |
| S23 | Read edge record line 2 | five non-document kinds at 0 | that exact line, exit 0 | pass | step-S23-1.png |
| S24 | Token record plus live count | record says one token, psql prints `1` | Record line matched. psql printed `0`, not `1`. | fail | step-S24-1.png |
| S25 | Look at `/chats` | no share control on the conversation page | After local sign-in, `http://127.0.0.1:8788/chats` showed Chats, Library, and a composer. No share switch, dot, Share menu, Copy link, Open, or public URL. | pass | step-S25-1.png |
| S26 | Reseed and check three tokens | JSON `ok` / 19 / 6 / seed_version 19, and the three tokens | `tail -1` printed only `}`. psql printed `share-e2e-legacy`, `share-e2e-figures`, and `share-e2e-revoked`. | fail | step-S26-1.png |
| S27 | Stop the hold and Postgres | no output from either `lsof` | ctrl+c returned the prompt (`exit 130`). pg_ctl and both lsof commands printed nothing. Postgres 55412 is down. pgid 20356 still alive. | pass | step-S27-1.png |
| S28 | Live probe plus the archived RED file | probe answered 404; file records both 404s and the 401 with a timestamp | Live probe: `share-procedures-deployed: PASS`, status 401, not 404. Archived file: FAIL at `2026-09-24T14:18:20.360Z`, two 404s and one 401. | fail | step-S28-1.png |
| S29 | Deployment list and deploy.json | a `(100%)` version and `previousWorkerVersionId` | Newest `(100%)` `8cb9e9fd-a30f-4ade-8a24-dac804dc1845`. Previous `(100%)` and `previousWorkerVersionId` are both `61ed0562-e7fb-4cc2-b648-5ff543328631`. | pass | step-S29-1.png |
| S30 | Read the deploy record and secret names. Do not deploy. | version ids and the four secret names | Deploy was not run. `workerVersionId` `8cb9e9fd-a30f-4ade-8a24-dac804dc1845`. `previousWorkerVersionId` `61ed0562-e7fb-4cc2-b648-5ff543328631`. Secrets: `BETTER_AUTH_SECRET`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `HOLO_KEY_WEB`. | pass | step-S30-1.png |
| S31 | Production share probe again | `PASS`, exit 0, 401 `UNAUTHORIZED`, `cache-control: private, no-store` | exit 0. `share-procedures-deployed: PASS`. Each probe status 401, message `UNAUTHORIZED`, `cache-control: private, no-store`, `set-cookie count: 0`. | pass | step-S31-1.png |
| S32 | Five cache samples of an unknown `/d/` URL | `cf-cache-status: MISS` and `cache-control: public, max-age=60, s-maxage=60` | t+0, t+3, t+15, t+65, t+90 all printed `cache-control: private, no-store` and `cloudflare-cdn-cache-control: max-age=60`. No `cf-cache-status`. | fail | step-S32-1.png |
| S33 | First contact on production | the Promise, `Public link`, `Link copied`, window-scoped capture | See First contact. | pass | step-S33-1.png |
