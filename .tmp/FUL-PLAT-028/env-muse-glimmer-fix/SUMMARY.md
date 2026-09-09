# FUL-PLAT-028 — Muse-Glimmer serving fix, evidence summary

## Root cause (differs from the initial "broken chat template" diagnosis)

1. **The chat template is NOT broken.** `chat_template.jinja` on both minis
   (sha256 `114f55eb...` identical on inference1 and inference2) correctly
   implements the model's genuine two-channel ("Onyx ATEM"/Harmony-style)
   response format: the model first emits a self-directed reasoning turn
   (`<|start|>assistant to=self<|message|>...<|eom|>`), then the real answer
   (`<|start|>assistant to=user<|message|>...`). This is the model's trained
   behavior, not something the template injects — confirmed by testing with
   larger `max_tokens` (900) and with no `max_tokens` override at all: the
   model reliably completes to `finish_reason:"stop"` with a correct, on-topic
   final JSON array embedded in the `to=user` segment. See
   `before-diagnosis-inference2.txt`.
2. **oMLX 0.5.7 has no Harmony/channel-splitting support** for this custom
   `model_type: muse_glimmer` architecture — it returns the full raw
   generation (reasoning + final answer) under `content`, with no
   `reasoning_content` split and no `--reasoning-parser` flag (confirmed via
   `omlx serve --help`). A caller using a small `max_tokens` (as the original
   probe evidently did) truncates the response mid-reasoning, before the
   `to=user` segment appears — producing what looks like an "echoed prompt."
   No chat-template edit can fix this without deviating from the model's
   real, verified format (which the task explicitly forbids: "do NOT invent
   a random template").
   **No template file was modified. Verified correct as shipped.**
3. **inference1's oMLX (:8003) was genuinely hung** — but the actual cause
   was **disk full** (494GB APFS container at 100%, ~140MB free), not the
   chat template. The server log showed cascading `OSError: [Errno 28] No
   space left on device` while writing `~/.omlx/stats.json` and rotating
   `~/.omlx/logs/server.log`, coincident with a `Loading model: Qwen3.8-27B-8bit`
   entry at 2026-09-08 01:07:27 — consistent with the process wedging on a
   failed disk write during/after a model load and never recovering.

## Fix applied

- Stopped the hung oMLX process on inference1 (`omlx-bind.sh stop`).
- Cleared `~/.omlx/cache` (11GB) on inference1 — oMLX's own regenerable
  paged-SSD prefix cache (the `--paged-ssd-cache-dir`), not weights, not any
  other project's data. Freed disk from ~140MB to ~14GB available.
- Restarted oMLX on inference1 via `omlx-bind.sh restore --node inference1`
  (the sanctioned path — stop, reinstall the pointer-aware launcher, start).
  inference1 has no `~/models/fulcrum` bind/pointer (unlike inference2) —
  this predates this fix and is out of scope for FUL-PLAT-028 (touching only
  Muse-Glimmer + oMLX lifecycle), so the restart preserved the pre-existing
  `model_dir=$HOME/models` config rather than introducing a new bind.
- inference2's oMLX was already healthy; no restart was required there, only
  verification.
- No weight files, no other models, no router config, no network settings
  were touched.

## Verification (after fix)

- inference1 `/v1/chat/completions` (Muse-Glimmer-30B-4bit, exact probe
  prompt, no `max_tokens` override): HTTP 200, `finish_reason:"stop"`,
  final answer `["Example claim one","Example claim two"]` present in
  `content` after the `to=user<|message|>` marker. See
  `after-inference1-chat.txt`.
- inference2: same probe, HTTP 200, `finish_reason:"stop"`, final answer
  `["The earth orbits the sun","Vaccines cause autism"]`. See
  `after-inference2-chat.txt`.
- `/v1/models` on both nodes: all previously-served basenames still present
  (inference1: Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ,
  Qwen3.5-9B-MLX-4bit, Qwen3.8-27B-8bit, Qwen3.8-27B-MLX-8bit; inference2:
  Muse-Glimmer-30B-4bit, Qwen3-Embedding-0.6B-4bit-DWQ, Qwen3.8-27B-8bit).
  See `after-models.txt`.
- Laptop router `GET 127.0.0.1:4545/v1/model/info`: HTTP 200. See
  `after-models.txt`.
