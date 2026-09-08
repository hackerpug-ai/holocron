# FUL-PLAT-028 cycle-2 — AC-4 blocked by live fleet health (convergent role)

## Result

Real run against the real `holo` CLI, a real isolated PostgreSQL database, and the
real fleet router (evidence: `.tmp/FUL-PLAT-028/cycle-2/green/run3.log`,
duration 1571.54s):

```
Tests  1 failed | 3 passed (4)
  x AC-4: provider headers establish the actual binding
```

AC-1, AC-2, AC-3 pass for real: sourceDigests match pinned bytes, real emitted
attempts persist (including rejected members), idempotent replay returns the
same captureId/runIds with no new invocation row, a real candidateId gets
created; the zero-emission one-token capture retains exactly one invocation
audit with zero attempts and the real terminal status; the digest-mismatch
request is rejected with `FULCRUM_PACK_DIGEST_MISMATCH` before any invocation
row is created, and the original capture is untouched.

AC-4 fails because no `CHALLENGE` (convergent-role) invocation ever reaches
`status: "completed"` in this fleet state, so `completedChallenge` stays
`undefined` — there is no completed ASSAY/CHALLENGE pair to assert bindings
against. This is real, code-correct behavior (the producer accurately
audits the real provider failure — see AC-2's own contract) responding to a
real, currently degraded fleet, not a defect in the binding-capture producer.

## Root cause (diagnosed against the real live fleet, not guessed)

- `inference1` is confirmed hung during this cycle: `curl -m 15
  http://inference1.tail011a51.ts.net:8003/v1/models` returns
  `curl: (28) Connection timed out` — no TCP-level response at all.
- With `inference1` unreachable, **every** fleet role — `divergent`,
  `convergent`, and every coder role — routes through `inference2` alone.
- `divergent` (`mlx-community/Qwen3.8-27B-8bit`) reliably completes the real
  ~7500-input-token ASSAY prompt (5 real manual captures in this cycle, each
  producing 6–12 real emitted attempts). Observed real wall time per
  successful divergent call: 128s–270s (`inference_telemetry.wall_ms`),
  i.e. far slower than "steady state" but within the router's effective
  budget for that model.
- `convergent` (`mlx-community/Muse-Glimmer-30B-4bit`) never once completed
  a real CHALLENGE call in this cycle (5 independent manual capture
  attempts across ~20 minutes, plus the full 26-minute automated run).
  `inference_telemetry` for every convergent attempt:
  `error_code=MODEL_CALL_FAILED`, `error_message=... AI_APICallError: No
  deployments available for selected model, Try again in 60 seconds ...
  cooldown_list=[<inference1 deployment id>, <inference2 deployment id>]` —
  litellm has marked BOTH configured convergent deployments unhealthy.
- Direct, router-bypassing curl to `inference2`'s own OpenAI-compatible
  endpoint (`http://inference2.tail011a51.ts.net:8003/v1/chat/completions`,
  model `mlx-community/Muse-Glimmer-30B-4bit`) confirms the model server
  itself is alive (small prompt: 1.4–2.2s, HTTP 200, real content) but
  genuinely cannot finish a CHALLENGE-shaped real prompt inside the
  router's configured 20s per-attempt timeout
  (`litellm_params.timeout: 20.0` on both `convergent` deployments, per
  live `GET /model/info`):
  - Full ~7500-token CHALLENGE-shaped prompt: 161s and separately 90s+
    with no completion (curl killed at the -m ceiling with partial bytes).
  - A cold (zero KV-cache-hit) ~2045-token CHALLENGE-shaped prompt: 37.96s
    wall (`usage.total_time=37.89`, `cached_tokens: 0`).
  - A ~2990-token prompt that happened to share a prefix with an earlier
    call (`cached_tokens: 2048`) still took 19.1s — borderline even with a
    cache assist it will not have in a real capture (each CHALLENGE prompt
    embeds freshly-generated `assayItems` JSON, so real captures never get
    this cache benefit).
  - Conclusion: `Muse-Glimmer-30B-4bit` needs roughly 4–8x the router's
    fixed 20s budget to complete a realistically-sized real CHALLENGE call
    on this single degraded node. No prompt-size reduction within the
    legitimate bounds of "send actual extracted claims and source bytes to
    convergent" closes that gap — a genuinely cold ~2K-token prompt already
    blew the budget by ~2x.

## Why this is not a code defect and not something this cycle can fix

- The assigned constraints for this cycle explicitly forbid: restarting
  inference backends, editing the live router config (which owns the 20s
  `litellm_params.timeout`), and editing `~/models`. All three are the only
  real levers that would resolve this (restore `inference1` so `convergent`
  has a dedicated, uncontended node; raise the convergent timeout; or swap
  the served model).
- The binding-capture producer's real behavior here — auditing the failed
  CHALLENGE invocation with `status: "provider_error"`,
  `errorCode: "FULCRUM_PROVIDER_CALL_FAILED"`, a real `telemetryId`, and
  `binding: null` while never fabricating an attempt — is exactly the
  AC-2/AC-4 contract ("never accept... as served-model proof",
  "real rejections remain in the count"). Forcing a fake completed
  CHALLENGE row to make AC-4 assert green would itself be the SUPREME-RULE
  violation this task exists to prevent.

## What was verified this cycle (real, not simulated)

1. Migration renumber 0046→0047 resolves the ordinal collision cleanly:
   `checkMigrationOrdinals` over the real migrations directory reports
   unique, contiguous ordinals 0000–0047; a real `holo db:migrate --json`
   against a fresh database applies all 48 files including
   `0046_fulcrum_sources_byte_safe_hash.sql` then
   `0047_fulcrum_binding_capture.sql` in order.
2. `pnpm typecheck` — exit 0.
3. `pnpm biome check --no-errors-on-unmatched packages/platform/src/fulcrum
   tests/sprint-04` — exit 0 (one pre-existing warning remains in
   `cadence.ts`, outside this task's WRITE-ALLOWED scope, untouched).
4. `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts
   tests/sprint-04/fulcrum-cycle-binding-attribution.test.ts -t
   FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION` — AC-1, AC-2, AC-3 pass
   for real against the real CLI/Postgres/fleet; AC-4 fails for the
   documented live-fleet reason above (evidence: `green/run3.log`).

## Timeouts widened this cycle (and why)

The original fixture's hardcoded per-step CLI timeouts and the shared
`beforeAll` hook timeout (300_000ms) were sized for the router notes'
assumed 22–35s "steady state" per call. Real measurement in this fleet
state shows a single successful divergent call can take up to ~270s, so
those budgets were undersized and produced a `Hook timed out` failure with
zero product-level evidence (see `green/run1.log`, `green/run2.log`) rather
than a real pass/fail signal. Widened to reflect real, directly observed
per-call cost:

- `real_completed_capture`'s `binding-capture run --invocations 5`:
  280_000ms → 1_500_000ms (25 min: 5 sequential ASSAY calls at up to ~270s
  real cost each, plus fast-failing CHALLENGE attempts).
- `real_zero_emission`'s `binding-capture run --invocations 1`: 120_000ms
  → 300_000ms (prefill cost is dominated by input size, not
  `--max-output-tokens`).
- `beforeAll` hook: 300_000ms → 1_800_000ms.
- `afterAll` hook: default 120_000ms (config-level) → explicit 300_000ms
  override (a `DROP DATABASE ... WITH (FORCE)` on a database populated by a
  26-minute real run took over two minutes in this cycle).

These are bounded (well under an hour) and directly evidence-backed, not a
blind widen — see `green/run3.log` for the real 1571.54s total run that
validated them.
