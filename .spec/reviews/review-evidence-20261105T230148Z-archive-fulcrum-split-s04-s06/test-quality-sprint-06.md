# Test-quality seat — Sprint 06 "Ship updates without readers noticing and hear about trouble"

**Provenance:** This seat report is an extract of the test-quality material produced by the same
independent agent pass that wrote `domain-sprint-06.md` (the oracle-strength and negative-path
judgments in §1.2, §2 and §3, plus the zero-finding note in §6). It is reproduced here as its own
raw report so the review contract's standing seat has a distinct file. The agent assessed both
seats in one isolated pass; the two seats were not separate processes. That is disclosed in the
final report's Limits.

**Mode:** planning. No runtime results exist. Every assessment is a planning assessment.

## Oracle strength — does the observation discriminate correct from broken?

Strong: MON-002's round-trip AC asserts 3 modes (ok/wrong/down), sink round-trip, unkeyed 401 and
post-teardown absence; MON-003's seven ACs each name exactly-once counts and time bounds (1 message
≤300s, single failed probe raises none, first ok after incident sends exactly one RECOVERED,
refused POST retried and delivered once, each failure class its own title); SHIP-001's three ACs
assert refusal text, candidate-door checks, unchanged deployments, and one-command rollback with
exit 1; SHIP-002's forward-only check asserts refusal text and exit 1; DPRB-001's tool-count
comparison plus "a probe that returns ok:true without calling the door also fails"; DPRB-002's
"refused before any request"; RDR-001's "only when" health oracle; RDR-002's content check;
RDR-003's no-traffic refusal and "only version serving".

Weak or unenforced: MON-005's contract carries one AC (poll 503) while its MUSTs require four
journey legs and exact sink counts — nothing enforces the journey (R-3). The Goal claims the poll
proves the broken archive upload's safety while step 21 says it does not (R-4). Step 9's heartbeat
assertion is time-dependent (R-7). Step 15's poll parameters do not exist in today's script (R-9).
Step 33's required exports are absent (R-10).

## Fixture reality — do planned fixtures use real dependencies and meaningful state?

Strong: real Workers on the operator's account (MON-002, MON-003), real cron (nothing fired by
hand), real deployed preview door + MCP SDK 1.30.0, real `wrangler versions upload --env preview`,
real preview D1 bindings, real `bin/holo clients issue|revoke`, real production hive for the drill.
The drill's Before records real production URLs and deployment ids. These are not stubbed fixtures.

Risky: the drill depends on an unanswered owner-named alert receiver (steps 2, 8, 35, 39, 42) and
on owner permission for five production operations. The plan's wave schedule ignores those open
questions (R-8). Whether Sprint 03 lands as `kamino` or `inference1` is unresolved (R-2).

## Negative paths — would the planned test notice rejection failures and wrong side effects?

Well covered: DPRB-001's false-ok negative control; DPRB-002's refusal-before-request and
drift-refusal; MON-003's single-failed-probe and refused-POST retry; MON-004's SILENT and
missing-secrets controls; SHIP-001's refused-promotion, failed-check rollback and one-command
reversal; SHIP-002's drop/rename/retype refusal; RDR-003's broken-candidate refusal with no traffic.

Gaps: the wrong-content and door-only legs have no contract-level negative assertion outside
`J-OPERATE` (R-3); "withdrawn links stay withdrawn" and "finished research not lost" have no drill
step (S-2 PARTIAL); steps 1–13 and 43 have no automated coverage row (R-5).

## Findings (test-reality lens)

R-3 (HIGH) — MON-005's contract promises a four-leg journey but carries one AC; the journey's legs
and sink counts have no AC/TC. Source-traced; HIGH. Fix: add AC-2 with TCs per leg and the counts.
R-4 (MEDIUM) — Goal over-attributes the poll's proof; step 21 disclaims it. Source-traced; HIGH.
R-5 (MEDIUM) — coverage table omits steps 1–13 and 43. Source-traced; HIGH.
R-7 (MEDIUM) — step 9's heartbeat assertion fails after 15:00 UTC; start time unconstrained.
Source-traced; HIGH. Fix: constrain start before 14:00 UTC or accept either heartbeat state.
R-9 (MEDIUM) — step 15's poll parameters do not exist in today's script. Reproduced; HIGH.
R-10 (LOW) — step 33 needs `HOLO_KEY_MCP`/`CANARY_DOCUMENT_ID` with no earlier export. Source-traced;
HIGH. Fix: add both exports with a where-to-get-it note.

## Coverage and limits

No runtime exists. Production URLs were not re-fetched; `archive-door.yml`'s trigger was not read.
The drill's start time is unconstrained, so time-dependent steps were assessed as planned only.
