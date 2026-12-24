# packages/monitor — the watch

Where code goes in this repo: [`docs/code-quality/profile.md`](../../docs/code-quality/profile.md).

## The probe comes from outside

`wrangler.jsonc` declares no `services` binding, no `routes` and no custom domain, `workers_dev`
stays `false`, and `global_fetch_strictly_public` stays in `compatibility_flags`. An inside probe
would stop proving that a reader can reach the page, and without the flag a same-zone fetch answers
error 1042 while a local lane stays green.

The three Worker secrets are named — and never valued — in the root `AGENTS.md` § Secret index.

## Two lanes, two configs

`vitest.config.ts` is the Node lane (`pnpm test:e2e`, `tests/integration/**`); `vitest.workers.config.ts`
is the in-workerd lane (`pnpm test:workerd`, `tests/integration/workerd/**`). Neither retries a failure.

## Verification

The monitor's verification system, `monitor`, covers `packages/monitor/**`. Its runbook is
[`verify/system.md`](verify/system.md) and its driver is `verify/driver`. The Stage 5 proof is in
[`verify/create-record.json`](verify/create-record.json).
To read a local monitor, use
[`status --local`](verify/features/status-command.md#how-to-get-to-it) with its state folder and
secret names. Omitting `--local` reads the deployed monitor.
