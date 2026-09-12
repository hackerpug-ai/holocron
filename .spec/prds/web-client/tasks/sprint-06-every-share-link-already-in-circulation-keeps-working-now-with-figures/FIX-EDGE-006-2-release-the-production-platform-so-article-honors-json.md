# TASK: FIX-EDGE-006-2 — Release the production platform image so `/article/<token>` honors `Accept: application/json`

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** B′ (blocks EDGE-007)
> **Status:** ✅ Completed
> **Commit:** 9f5a5eaa3641fb0909db809a003c45a6bbc3c190
> **Priority:** P0 · **Assignee:** mastra-implementer · **Proposed by:** kb-run-sprint driver (from cloudflare-workers-reviewer cycle-1 confirmation on EDGE-006)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

The rewritten reader's origin hop (`packages/web/lib/public-reader/origin.ts:180-181`) fail-closes any origin response whose content-type is not JSON — by design, so the Worker never proxies attacker-shaped HTML from the privileged hop. The reviewer confirmed live that the DEPLOYED production origin predates the platform's JSON content-negotiation branch: `curl` against `https://origin-docs.holocrnlib.com/article/<real circulating token>` with CF Access credentials and `Accept: application/json` returns **200 text/html**, so every document hop fail-closes 502 the moment the hostname moves.

Release the CURRENT platform (main already carries the JSON branch — no product code change is expected) to whatever host actually serves `origin-docs.holocrnlib.com` (the tailnet mini behind the Access-protected tunnel). Discover the real procedure from the repo's runbooks/scripts/service definitions; if none exists, execute the real release by hand (pull current main on the host, install, restart the service) and WRITE the procedure you executed into a runbook so it is repeatable.

## Why

The cutover (EDGE-007) moves 100% of circulating-link traffic onto a Worker whose document hop requires origin JSON. Releasing the platform without this fix converts every share link into a 502. The gap is a stale production image, not missing code.

## How to verify

- **AC-1 (the finding reversed):** with CF Access credentials from the environment (`CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`), `curl -sS -D - -H 'Accept: application/json' -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" "https://origin-docs.holocrnlib.com/article/<a real circulating token>"` returns **200 with `content-type: application/json…`** and a parseable JSON body carrying the document (the same call returned `200 text/html` before the release — capture both as RED/GREEN).
- **AC-2 (HTML clients unchanged):** the same URL without the Accept header still returns the incumbent HTML shape (200 text/html) — the release must not regress the incumbent reader's contract.
- **AC-3 (the deployed version is real):** evidence that the running service is the released build (service status / version output / git SHA of the checkout on the host) — a claim of restart without observed state is not evidence.
- **AC-4 (repeatable):** the procedure you executed is committed as a runbook under `docs/ops/` with the literal commands and their observed outputs.

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT weaken the `origin.ts` JSON fail-close — the fix is the origin's content negotiation, never the client's guard.
- MUST NOT change platform product code for this task: if current main genuinely lacks the JSON branch somewhere, STOP and report it as a blocker with the exact file/line; do not implement platform features inside this task.
- NEVER echo secret values in evidence; redact them to their lengths or names.
- The release is a real production action: capture before/after state and be reversible (record how to roll back to the prior image/build).
- If the host, SSH access, or service manager is unreachable, STOP after concrete attempts and report `blocked` with the exact failure — do not simulate the release.

## WRITE-ALLOWED:

- `docs/ops/**` (NEW runbook documenting the executed release procedure)
- `scripts/**` (only if a release helper script is needed to make the procedure repeatable)
- `.tmp/FIX-EDGE-006-2/**` (evidence)

**WRITE-PROHIBITED:**

- `packages/platform/src/**`, `packages/web/**` — product code
- Any file not explicitly listed in WRITE-ALLOWED

## SPECIFICATION

**Objective.** The production origin serves the platform's JSON content negotiation so the rewritten Worker's privileged document hop can succeed on the real zone.

**Success state.** AC-1's JSON curl returns 200 application/json; AC-2's HTML shape is unchanged; AC-3 names the released build; AC-4's runbook makes the next release a copy-paste.
