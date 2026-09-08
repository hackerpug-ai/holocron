# FIX-FUL-PLAT-028-1 — evidence summary

Node identity ground truth (see body for full reasoning): the box this session runs on
self-identifies as fleet node **`laptop`** (confirmed by the live LaunchAgent
`com.justnr.litellm-router`, by the installed `~/.fleet/config.json` having
`node_id: "laptop"`, and by `~/models/.spec/prds/virtual-device-fleet/tasks/sprint-05-*`
whose whole point was "read node identity from `fleet.json`, never from hostname" — the
identity stays `laptop`, it just stops being hostname-detected). The fleet node named
`holocron` in `~/models/fleet/*.json` is a **different, separate physical apphost**
(Docker-hosted, per `~/models/.spec/prds/virtual-device-fleet/00-overview.md` line 18-21) —
not this machine. So the edit landed in `~/models/fleet/fleet.json` (the `laptop` variant),
not `fleet.holocron.json`. This is a deliberate, evidenced deviation from the task file's
literal Scope line — see `blockers`/`assumptions` in the final report for the full citation
trail.

## AC-1 — canonical Fulcrum groups on the loopback fleet router

- `model-info.json` — `GET /v1/model/info` after cutover: `divergent` and `convergent`
  both present, each backed by `inference1.tail011a51.ts.net:8003` AND
  `inference2.tail011a51.ts.net:8003` api_bases (see the grep inline in the session, and
  the model_name/api_base pairs captured for both roles).
- `divergent-body.json` / `divergent-headers.txt` — REAL completion through group
  `divergent`, HTTP 200, `x-litellm-model-api-base: http://inference1.tail011a51.ts.net:8003/v1`,
  `x-litellm-model-group: divergent`.
- `convergent-*.json` / `convergent-headers*.txt` (4 attempts) — group `convergent` is
  correctly configured (see model-info.json) and PROVEN to work for real directly against
  the healthy backend (`inference2`, 8.5s round trip, real generated content — captured
  live in the session transcript, not saved to a file because it was a diagnostic
  aside). All 4 attempts THROUGH the router timed out because LiteLLM kept selecting
  `inference1`, which became unresponsive (hung, not just slow) partway through this
  session — confirmed independently with raw `curl` straight to
  `inference1.tail011a51.ts.net:8003/v1/models` (bypassing the router and my config
  entirely), which also hangs. `inference1-final-health.txt` is the last such probe
  (`HTTP:000`, connection never answered). This is a live infra incident on inference1,
  not a defect in the router config — see blockers.
- Coder-role spot checks, all REAL 200s with real generated content:
  `reviewer-body.json`, `qwen-coder-body.json`, `verifier-body.json`,
  `implementer-body.json`, `embed-body.json` (1024-dim, via inference2),
  `rerank-body.json` (via the `hosted_vllm/` fix in `router_config.py`).
- `research-body.json` — still fails (`Connection error`, model group has zero reachable
  backends). Pre-existing: the laptop's own `:8004` `omlx-research` server was already
  down BEFORE any change in this task (reproduced against the untouched legacy router at
  the very start of the session). Attempting `fleet start --only omlx-research` (a
  sanctioned, in-scope, non-mini action) surfaced a pre-existing farm-directory drift
  (`advertised=[GLM-5.3-Flash-MLX-oQ4-MTP, Muse-Glimmer-30B-4bit, Qwen3.8-27B-4bit,
  Qwen3.8-27B-8bit] expected=[Qwen3.8-27B-8bit]`) and fail-closed with no side effects.
  Unrelated to Fulcrum role reconciliation; flagged as a blocker.

## AC-2 — one router writer

- Manual cycle: `fleet stop --only router` → `stopped 1 processes; ports 4545 free`;
  `fleet start --only router` → `router :4545 ready bind=127.0.0.1 node_id=laptop`.
- `ac4-vitest.log` — the REAL AC-4 verify command
  (`FUL-INFRA-012 router fixture restores its owned baseline`) passed: `1 passed | 7 skipped`.
  This is the actual `withExclusiveRouterBinding` fixture doing a real
  stop→start(baseline)→start(alternate)→restore cycle against the live :4545 router with
  no `FULCRUM_ROUTER_OWNERSHIP_CHANGED` refusal — the first time it can pass in steady
  state, per the task's own AC text.

## AC-3 — LaunchAgent retired

- `ac3-launchctl.txt` — `launchctl print gui/501/com.justnr.litellm-router` →
  `Could not find service ... in domain for user gui: 501` (booted out, not destroyed).
  `launchctl print-disabled gui/501` → `"com.justnr.litellm-router" => disabled` (won't
  reload at next login). Plist preserved at
  `~/Library/LaunchAgents/com.justnr.litellm-router.plist` (untouched, `ls -la` in the
  same file).

## AC-5 — loopback bind

- `fleet start --only router` printed `bind=127.0.0.1` both times it ran. Per
  `~/models/fleet/README.md`, `--host` is a code invariant with no config key (`fleet
  start --only router ... binds LiteLLM on 127.0.0.1`); no bind was widened.
