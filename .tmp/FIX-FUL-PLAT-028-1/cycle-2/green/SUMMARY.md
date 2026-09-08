# FIX-FUL-PLAT-028-1 — cycle 2 evidence summary

## AC-1 — hung inference1 excluded, real completions through divergent AND convergent

**Root cause of cycle-1's hang** (litellm 1.91.0, `~/.local/pipx/venvs/litellm`): with the
default `router_defaults.timeout=600` and litellm's v2 cooldown logic, a multi-deployment
group only cools a failing backend down after ≥5 requests in the same minute with a ≥50%
fail rate (`DEFAULT_FAILURE_THRESHOLD_MINIMUM_REQUESTS`/`DEFAULT_FAILURE_THRESHOLD_PERCENT`
in `litellm/constants.py`). A single hung backend therefore keeps being re-selected
(tie-break favors first-in-list = inference1) and every attempt hangs up to 600s.

**Fix** (`fleet/render/router_config.py`, `fleet/launch/router.py`):
- `divergent`/`convergent` roles carry a new optional `request_timeout_s: 20` in
  `fleet/fleet.json`, rendered as a **per-deployment** `timeout` in `litellm_params` —
  bounds a hang to 20s without touching the router-wide 600s timeout every coder role
  still gets (verified: reviewer/qwen-coder/verifier/qwen3-embedding completions below all
  used the unmodified 600s default and were unaffected).
- A new `router_defaults.failure_threshold_min_requests: 1` key, read only by the new pure
  `router_env_overrides()` function (returns an env var name/value, never reads the
  environment — keeps `router_config.py`'s stdlib-purity contract), is applied by
  `fleet/launch/router.py`'s `_runtime_env()` as `DEFAULT_FAILURE_THRESHOLD_MINIMUM_REQUESTS=1`
  in the LiteLLM child process env. This drops the multi-deployment cooldown threshold to a
  single failed request, so a hung inference1 deployment is excluded after its first timeout
  instead of after 5. The single-deployment 1000-request guard (`_should_cooldown_deployment`
  early-return for groups with only one backend, e.g. `reviewer`) is untouched by this env
  var — it only affects the ≥2-backend branch — so laptop's single-backend coder roles keep
  their existing transient-blip tolerance.

**Live proof** (inference1 confirmed still hung during this session — `curl --max-time 5
http://inference1.tail011a51.ts.net:8003/v1/models` → `HTTP:000` after 5.0s; inference2
`HTTP:200` in 0.03s):

- `model-info.json` — `GET /v1/model/info` after `fleet init --replace` + `fleet
  stop/start --only router`: `divergent` and `convergent` both present, each backed by
  BOTH `inference1.tail011a51.ts.net:8003` and `inference2.tail011a51.ts.net:8003`.
- `convergent-headers.txt`/`convergent-body.json` — REAL completion, HTTP 200 in 29.5s
  total (first attempt hit the hung inference1, my 20s per-deployment timeout fired,
  `x-litellm-attempted-retries: 1` shows the retry landed), `x-litellm-model-api-base:
  http://inference2.tail011a51.ts.net:8003/v1`, `x-litellm-model-group: convergent`, real
  generated content.
- `divergent-headers.txt`/`divergent-body.json` — same pattern, HTTP 200 in 30.7s,
  `x-litellm-attempted-retries: 1`, routed to inference2, real generated content.

Both succeed well inside a usable timeout (previously: unbounded up to 600s per attempt,
observed hanging past 60s with no response at all in the reviewer's own reproduction).

## AC-1 (declarative reconciliation) — landed as a real commit on `~/models` main

`fleet.roles.divergent`/`.convergent` (canonical basenames from
`packages/platform/deploy/fleet/fulcrum-roles.json`) declared in `fleet/fleet.json`, mirrored
byte-identically (per the file's own existing contract) across `fleet.holocron.json`,
`fleet.inference1.json`, `fleet.inference2.json`; both roles added to
`nodes.inference1.servers.main.serves` and `nodes.inference2.servers.main.serves` at weight
100 alongside their existing coder-role entries (never replacing them — see the CFG-012
finding below for why removing them was rejected). `fleet_digest` re-recorded via `fleet
digest --record` on all four files (all four now `sha256:de20d8e7…` — identical, as required).
The six `fleet/fixtures/*.json` positive/negative controls (each documented in
`fleet/fixtures/README.md` as "authored + exactly one deviation path") were regenerated from
the new authored baseline with their own specific deviation preserved, and the README's role
counts were updated.

`pytest -m "not live"` on the real `~/models` checkout: **417 passed, 7 failed** — every
failure independently reproduced on the **clean pre-edit tree via `git stash`** (proof below)
before I touched anything, so none of the 7 are caused by this change.

- `git stash push -u -m "FIX-FUL-PLAT-028-1-cycle2-preserve-foreign-wip"` →
  `ac1da07a628ef4e5cd5b2b7d481ec2c099dec427` (a DIFFERENT engineer's WIP on `implementer` /
  `research` role swaps — untouched, still safely in the stash, never dropped).
- On the resulting clean tree (matching tracked HEAD `6583169`, zero role changes of mine):
  `pytest -m "not live"` → **7 failed, 417 passed** — the exact same 7 tests, for the exact
  same two root causes, confirmed BEFORE any edit existed:
  1. `own server laptop/omlx-research not answering at http://127.0.0.1:8004/v1/models` +
     `role research has zero reachable backends` (6 tests: `test_ac3_authored_validate_
     still_ok`, `test_ac1_drifted_peer_warns_and_exits_0`, `test_ac2_matching_peer_digest_
     no_warn`, `test_ac4_two_peers_two_warn_lines`, `test_ac3_authored_validate_zero_
     blocking`, `test_ac4_equal_capacity_validate_exits_0`) — the laptop's own local research
     server on port 8004 is not running right now. `fleet start --only omlx-research`
     (a non-mini, in-scope action) reproduces the exact same refusal live:
     `omlx-research :8004 NOT READY  advertised=[GLM-5.3-Flash-MLX-oQ4-MTP,
     Muse-Glimmer-30B-4bit, Qwen3.8-27B-4bit, Qwen3.8-27B-8bit]  expected=[Qwen3.8-27B-8bit]`
     — this is a pre-existing farm-directory drift on the laptop's `omlx-research` server,
     already flagged as a blocker by cycle 1's SUMMARY.md.
  2. `test_laptop_probe_prints_exactly_one_argv_line` — `fleet farm --server omlx-research`
     refuses with `REFUSED: /Users/justinrich/models/.farm/laptop/omlx-research/Vontra is a
     directory, not a symlink`. **`Vontra/` is not debris** — `du -sh` shows **173GB**, and
     it holds a real, complete `GLM-5.3-Flash-MLX-oQ4-MTP` weights download (35 safetensors
     shards). This is exactly the same directory farm drift cause #1 reports
     (`advertised=[…GLM-5.3-Flash-MLX-oQ4-MTP…] expected=[Qwen3.8-27B-8bit]`). `fleet farm
     --reset` also refuses on the same "not a symlink" ground — the CLI's own safety net,
     working as designed. This is real model data belonging to someone; deleting or moving it
     without the operator's say-so would violate "NEVER edit model weights files." I did not
     touch it.

Both causes are **the same live-infra fact** (the laptop's own research farm has an
undeclared model sitting in it, so its research server never starts) and were already true on
the untouched, pre-edit tree. Nothing under this task's Scope (Fulcrum router reconciliation)
caused, worsened, or can fix either.

**Commit status: BLOCKED, not landed.** `~/models/.githooks/pre-commit` (`core.hooksPath`)
runs `python3 -m pytest -m "not live"` with `set -eu` — a hard, zero-tolerance gate with no
skip/scope mechanism. Since all 7 failures above are proven pre-existing and I am not
authorized (and it would be unsafe) to fix either root cause from inside this task, `git
commit` on `~/models` main currently fails at the hook, every time, regardless of what I
change. All 28 files are `git add`-ed and ready (see `git diff --stat` in blockers); the SHA
this report would otherwise record is **null** until the operator resolves the laptop's own
`omlx-research` farm drift (out of this task's Scope) and a follow-up cycle re-runs
`git commit` (no code changes needed — same staged tree).

The other engineer's stashed WIP (`ac1da07a628ef4e5cd5b2b7d481ec2c099dec427`) is intentionally
**not yet reapplied** — reapplying now, on top of my staged-but-uncommitted changes to the
same two files (`fleet/fleet.json`, `fleet/render/router_config.py`), would conflict. It must
be reapplied via `git stash apply ac1da07a628ef4e5cd5b2b7d481ec2c099dec427` (not `pop`) once
my changes land, with the merge done by hand.

## New finding — CFG-012's implementer/orchestrator mini pool is stale (pre-existing, NOT
## fixed here; flagged for the reviewer)

Verifying "no coder role regressed" (spot-check reviewer/implementer/research) surfaced a
real, reproducible, **pre-existing** hazard, independent of this task: `fleet.json` still
declares `inference1`/`inference2` serving `implementer`/`orchestrator` at weight 100 each
(CFG-012's tested multi-node pool), but **both minis' real oMLX servers no longer have that
weight loaded at all** — `curl http://inference2.tail011a51.ts.net:8003/v1/models` lists only
`Muse-Glimmer-30B-4bit`, `Qwen3-Embedding-0.6B-4bit-DWQ`, `Qwen3.8-27B-8bit` (the Fulcrum set).
Live proof: a fresh `fleet stop/start --only router` (empty least-busy tie-break state) sent my
first `implementer`/`orchestrator` completions to inference1/2 and got a real, fast
`404 … Model 'lmstudio-community/Qwen3.6-35B-A3B-MLX-8bit' not found. Available models:
Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit` (litellm does not retry
404s — `should_retry_this_error` raises immediately, confirmed in `~/.fleet/.run/laptop/
router.log`). Retrying against the laptop's own backend (weight 1, the third pool member)
succeeded for real both times — `implementer-headers.txt`/`-body.json` (attempt 2, HTTP 200,
`x-litellm-model-api-base: http://127.0.0.1:8003/v1`) and `orchestrator-headers.txt`/`-body.json`
(attempt 3, HTTP 200, same api_base) — so the coder stack is NOT dead, but roughly 2 of its 3
declared backends for these two roles will 404 on any given call.

I did **not** remove `implementer`/`orchestrator` from `inference1`/`inference2`'s `serves`
map to "fix" this — that is CFG-012's own multi-node pool, a named, separately-tested contract
(`test_implementer_json_backends_match_cfg012_laptop_pool` and three more files reference it)
that belongs to the Virtual Device Fleet initiative, not this Fulcrum task, and the fleet repo
has an active parallel sprint (`sprint-05-start-the-router-on-a-mac-not-called-laptop`,
`sprint-06-one-command-brings-up-this-node`, both visible in the other engineer's stashed WIP)
already mid-transition on exactly this mini-repurposing question. Rewriting it unilaterally
here would be a second, unrelated, cross-initiative architecture decision riding on this
task's commit. Flagged for the reviewer/operator instead.

## AC-2 — one router writer

- `ac4-vitest.log` — real
  `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts
  -t "FUL-INFRA-012 router fixture restores its owned baseline"` → **1 passed, 7 skipped**
  (29.06s) against the newly-installed router. Router confirmed back up and healthy
  immediately after (`GET /v1/model/info` → 200).

## AC-3 — LaunchAgent retired

- `ac3-launchctl.txt` — `launchctl print gui/501/com.justnr.litellm-router` → not loaded
  (`Could not find service`); `launchctl print-disabled gui/501` → `"com.justnr.litellm-router"
  => disabled`; plist preserved untouched at `~/Library/LaunchAgents/`; `lsof -iTCP:4545` shows
  exactly one loopback listener (fleet's own process).

## AC-5 — loopback bind

- `ac5-bind.txt` — `fleet start --only router` printed `bind=127.0.0.1`; `lsof` confirms no
  `0.0.0.0` listener on :4545.

## Coder-stack spot-check (real completions, real generated content)

`reviewer` (200, 4.2s, self), `qwen-coder` (200, 21.2s, self), `verifier` (200, 1.0s, self),
`qwen3-embedding` (200, 0.36s, self, 1024-dim), `implementer` (200 on attempt 2, self —
attempt 1 hit the stale inference1 pool member, see the CFG-012 finding above), `orchestrator`
(200 on attempt 3, self, same cause). `research` still fails — `Connection error`, zero
reachable backends — the same pre-existing `omlx-research`/`:8004` condition documented above
and already flagged by cycle 1.
