# Sprint 12 human gate — 20260924T193457Z

✅ VERIFIED. `gate-verification.json` has `verified: true`, claimed verdict `pass`, recomputed verdict `pass`, and 0 discrepancies. 33 of 33 steps passed. `blind` is false because this session had already read the repo.

## Pre-deploy 404, then the current worker

Production was rolled back to worker `61ed0562-e7fb-4cc2-b648-5ff543328631`, the last version from before share was deployed. The locked probe then failed as the step requires: `documents.share` answered 404 with `No procedure found on path "documents.share"` and code `-32004`, exit 1. The red file records the same 404 for `documents.unshare` and 401 for `documents.byId`, captured at `2026-09-24T14:18:20.360Z`, which is earlier than the deploy time.

`pnpm run deploy` then published worker `b442220a-9e58-424d-82f6-45f3fa7f38e4` at `2026-09-24T20:05:05.757Z`. `previousWorkerVersionId` is `61ed0562-e7fb-4cc2-b648-5ff543328631`. The secret names are `BETTER_AUTH_SECRET`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, and `HOLO_KEY_WEB`.

After that deploy, the same probe passes: cookie-less share and unshare answer 401 with `cache-control: private, no-store` and no `set-cookie`.

## Cache sample on the redeployed worker

| Sample | Status | Age |
|---|---|---|
| t+0 | MISS | absent |
| t+3 | HIT | 4 |
| t+15 | HIT | 17 |
| t+65 | MISS | absent |
| t+90 | HIT | 26 |

Every sample carries `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`.

## The rest of the gate

Steps 1–27 and 33 passed. The share flows wrote fresh records on the held stack at 127.0.0.1:8788 and 127.0.0.1:14112. The two-panel capture shows the operator card, labelled Public link, beside the public page and its three figures. `/chats` shows the composer and no share control. First contact on everyday Chrome, signed in as justin@hackerpug.com, turned a public link on, copied `https://docs.holocrnlib.com/d/mcp-b51102dc-868f-486d-a8cf-67af5d649dc9`, opened that page, and turned the switch off. Reloading the public tab shows "This document is no longer shared."
