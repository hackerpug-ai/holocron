# MCP-005 — cycle-1 RED/GREEN evidence

## RED (`red/`)

- `MCP-005-drivers.red.log` — full wrapper run before the drivers existed:
  - **AC-4 / TC-5**: file-absence RED (sanctioned by the task for driver ACs) —
    `Cannot find module .../mint-e2e-share-link.mjs`, spawn exit 1, assertion fails on
    status/expected lines.
  - **AC-6**: VALUE-level RED — the un-flagged driver ignored `--document-id/--token`
    and revoked `…b00000000013` while the case named `…b00000000012`
    (`Expected to contain: tools/call unshare_document …b00000000012` /
    `Received: …b00000000013`), exactly the drift the task names at lines 47-48.
    The case's finally-equivalent `pnpm seed:e2e --reset --json` restored the corpus.
  - **AC-5**: passed pre-lift (1 pass) — recorded deliberately as the
    characterization baseline: the untouched driver and the untouched Sprint-05
    parser agree BEFORE the helper lift; the case must keep passing after it. It did.
- `MCP-005-lockstep.baseline-run.log` — an early run of the lockstep file during
  authorship (failing on test-development bugs: description-origin regex anchors).
  HONEST LIMIT: the task's planned RED for AC-1 ("run it before MCP-004 lands") is
  NOT reproducible — MCP-004 landed on trunk before this task started, so the served
  description already derives from `SHARE_DOCUMENT_DESCRIPTION` and no honest
  assertion-level drift failure exists without mutating WRITE-PROHIBITED platform
  source. The three cases stand as the permanent no-drift guard; their
  negative_controls are documented in the task file.

## GREEN (`green/`)

- `MCP-005-lockstep.full.log` — `PLATFORM_IT=1 … vitest run --project integration
  packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` →
  `PASS (3) FAIL (0)` (`Tests  3 passed (3)`), string-only, no request to
  docs.holocrnlib.com.
- `MCP-005-drivers.local-green.log` — full wrapper on a FRESH origin boot:
  4 pass / 0 fail (AC-4, TC-5, AC-5, AC-6). AC-7/TC-9 skip without production
  `VERIFY_ORIGIN_URL`.
- `MCP-005-mint-driver-gate.log` — `HOLO_KEY_MCP=e2e-revoke-mcp-key node
  packages/web/scripts/mint-e2e-share-link.mjs` → exit 0, verdict + shape + both
  grammar acceptances + `mint-e2e-share-link: PASS`.
- `MCP-005-revoke-default-gate.log` — default revoke gate run, four records
  byte-identical (authoritative byte-for-byte proof: the UNTOUCHED Sprint-05 parser
  run inside AC-5 — 4 pass / 0 skipped).
- `MCP-005-revoke-targeted-gate.log` — targeted revoke:
  `post-revocation GET /article/share-e2e-long -> 404`, exit 0.
- `MCP-005-tc9-access-403-halt.log` + `MCP-005-fetchlive-403-halt.log` — TC-9 live:
  with `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` stripped, the production
  origin really answers 403 and `--fetch-live` halts BEFORE creating anything
  (exit 1, the exact policy-attachment halt line, 0 `store_document` lines).
  The HOLO_KEY_MCP value is irrelevant to this path: the halt precedes any /mcp call.
- `MCP-005-lockstep.all-pass.log` — first full-lockstep pass capture (cycle 1).

## Environment preconditions used

- Origin: `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
  HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun
  packages/platform/src/index.ts` (port 4111).
- The seed CLI resolves its database from `DATABASE_URL` and fail-closes on
  non-allowlisted databases; test runs pair it with the origin's database.
- AC-5 freshness recipe: the Sprint-05 parser pins `2 article line(s)`, satisfied
  only on the first driver run after a fresh origin boot — the wrapper checks the
  log and names the reboot remedy instead of failing opaquely.
- `seed:e2e --reset` can deadlock transiently against the running origin's pool;
  the wrapper retries it 3x with backoff.
