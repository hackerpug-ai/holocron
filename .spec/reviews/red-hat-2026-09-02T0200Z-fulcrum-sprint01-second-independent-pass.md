# Red-Hat Review Report — Fulcrum Sprint 01 (second independent pass)

**Report Date**: 2026-09-02T02:00:00Z
**Target**: Fulcrum Sprint 01 — Produce one trustworthy candidate dossier on self-owned inference
**Path**: `.spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/`
**Reviewed By**: mastra-reviewer, devops-engineer (infra lens), security-reviewer, test-quality-reviewer
**Test-reality lens**: ran — mixed mode (4 implemented tasks probed with **15 mutants, 6 survived**; 55 planning-only ACs audited)
**Prior pass**: `red-hat-2026-09-01T2000Z.md` (~6h earlier). This panel was held **blind** to it.

---

## Why this pass exists, and how it was kept honest

A red-hat review of this sprint ran six hours earlier with the same four seats. Nothing in the
sprint changed in between. Re-running the same panel on unchanged input would normally be waste.

So this pass was run as a **blind replication**: every reviewer was explicitly forbidden to open any
file under `.spec/reviews/`, and told to derive findings from code, specs and live probes only. Where
this panel agrees with the prior one, the agreement is now two independent derivations rather than
an echo. Where it disagrees or goes further, that is new information.

**Independence held, with two disclosed leaks.** Both the platform and infra seats reported that the
*task files themselves* already carried inline annotations from the prior panel — unavoidable, since
those files are the artifact under review. Both derived their own verdicts first, preserved the
prior text verbatim behind a marker, and flagged disagreements explicitly. The infra seat also saw a
prior commit *subject* in `git log` (finding counts, no content). That handling is correct and is
recorded rather than hidden.

---

## Executive Summary

**Verdict: needs-revision.** Not because the sprint is careless — the opposite. Its core is real:
the append-only barrier is stricter than asked, the admission gate genuinely verifies a claim against
an independent column, and 9 of 15 mutants were killed, including every one aimed at the gate's
centre. The problem is narrower and worse: **the sprint reproduces, in its own verification layer,
the exact anti-pattern it was created to eliminate.**

Fulcrum's stated promise is that agents produce claims and a deterministic module judges them —
*"nothing self-certifies."* Six controls in this sprint are oracles that cannot fail, four of them
because they derive from the very thing they judge.

The six surviving mutants share one shape, and the test-reality seat named it better than I could:
**the AC states a general guarantee and the test asserts one specific instance of it.**
"Append-only ledger" → 3 of 9 tables checked. "Both version stamps" → 1 of 2. "No outbound web tool"
→ 1 tool name. "Excludes judge" → a schema tautology. "Exact mode only" → line mode never exercised.

Three further problems are structural rather than test-depth. Six ACs across three wave-C tasks are
specified against wave-B contracts that shipped differently — different column types, different
component names, different table mutability — so they cannot be built as written. **Two of the human
gate's five steps have oracles that cannot do their job**: step 2's literals are forgeable by the
content it judges, and step 4's budget cap can never fire because Fulcrum runs local while the cost
meter only counts cloud escapes. And the column the whole evidence chain verifies against is mutable
after a claim is admitted — demonstrated live, not inferred: an admitted claim kept
`passes_gate=true` and the reason `admitted_quote_verified` after its evidence was rewritten out
from under it.

Separately and urgently: **FUL-INFRA-001's provisioning removed the model backing the operator's own
coder fleet.** That is live impact today, independent of whether this sprint ships.

Nothing found by the prior pass had been remediated at the time of this review.

---

## Gate Pre-Check (skill-emitted — deterministic, not agent opinion)

| Check | Result |
|---|---|
| Executability | **PARTIAL** — `which holo` → **not found**. It resolves only as a repo bin (`package.json:7` → `./bin/holo`), and SPRINT.md has no pre-steps section. A stranger typing step 1 verbatim gets `command not found`. Every task `VERIFY` line uses `bun packages/platform/src/cli/holo.ts` instead — gate and ACs disagree on the entrypoint |
| Oracle provability (ownership) | **PASS** — every gate literal is owned by ≥1 task AC |
| Oracle provability (integrity) | **FAIL** — see below. This is a correction to my own earlier verdict |
| Oracle fireability | **FAIL** — gate step 4's budget cap can never fire on this substrate (H-10) |
| Non-empty result / evidence | **DORMANT** — sprint does not claim complete (2/15 by its own table) |

**Correction to this skill's own pre-check.** I initially passed oracle-provability on ownership
grounds: every literal the gate greps for is named by some task AC. That test is too weak, and I am
recording the failure rather than letting it ride as agent opinion.

FUL-PLAT-010's CRITICAL CONSTRAINTS (task file:66-80) require rendering `Admission:`,
`Verified quote:`, `Belief score:` as literals into a Markdown file, **and** rendering the stored
quote byte-for-byte, with an explicit `NEVER: Never re-truncate or re-normalize the stored quote
text`. No fencing or escaping appears anywhere in the file. Gate step 2's verdict is `grep -q` for
exactly those literals in exactly that file.

So the content under judgment can emit the judgment. **An oracle can be properly owned by an AC and
still be forgeable by the artifact it judges.** Ownership is not integrity. The pre-check should test
both.

The 2026-08-31 all-fail gate run remains the correct, honest RED baseline for an incomplete sprint
and is not a finding. `gate-verification.json` independently recomputed that `fail`.

---

## Delta vs. the prior pass

### Nothing was remediated (verified independently, not assumed)

| Prior finding | State now |
|---|---|
| Router split (`:4545` vs `:4547`) | **Persists exactly.** 10 task files verify against `:4545`; only INFRA-002/003 use `:4547` |
| `gate1-fulcrum-file-5-passed.log` | **Persists.** Still reads `Tests 5 skipped (5)` |
| `holo db seed:e2e` fixtures | **Persists.** 7 occurrences across 4 files; `holo seed:e2e` appears 0 times |
| `--refuting` / `mission resume` injection doors | **Persists.** 0 mentions across all 15 task files |
| Three-way tracker drift | **Worse.** All 15 files say `STATUS: Backlog`; SPRINT.md says 2 complete; git shows 4 |

### What this pass adds that the prior one did not have

1. **The mutable-oracle finding** — a direct refinement of the prior pass's *headline positive*.
2. **A second skip-to-green suite** — the prior pass found one and prescribed a one-file fix.
3. **Three landed-vs-planned collisions** that make wave-C tasks unbuildable as written.
4. **The allowlist-is-its-own-oracle mutant** (`jina_read_url` walks through where `exa_search` does not).
5. **The `weight_version` half of a "both stamps" claim having no oracle.**
6. **Live operational damage to the coder fleet.**
7. **A generalization**: four controls share one defect class, and it is the sprint's own stated enemy.

---

## The through-line: four oracles that judge themselves

This is the most useful output of the review. Each row is a control that passes green while the
property it names is absent, because its oracle derives from the thing it measures.

| Control | Oracle derives from | Consequence |
|---|---|---|
| `verify-quote.ts:14` exact mode | a boolean literal no test exercises | `allowLines: true` → suite green; stitched quotes verify |
| `FULCRUM_CORPUS_TOOL_IDS` | the constant imported from the file under test | any outbound tool but `exa_search` passes |
| `forbidden_role_hits` (FUL-INFRA-001 AC-5) | two sets the loader already proved disjoint | structurally always `0` |
| FUL-PLAT-008 AC-5 "executed ⊆ granted" | a subset of *observed* executions | a run executing zero tools satisfies it |

**How to spot it**: the assertion names a prohibition ("no outbound tool", "judge is forbidden",
"exact mode only") but is written in terms of a value that moves with the code being judged.

**The assertion shape that kills it**: pin the prohibited set literally, not by reference. For the
allowlist that is one line — `expect([...FULCRUM_CORPUS_TOOL_IDS]).toEqual(['hybrid_search',
'search_fts','search_vector','search_research','get_research_session','get_document'])` — and it
kills the entire mutant class rather than one tool name.

This matters beyond Sprint 01: the same generator produced the sprint's other task files.

---

## HIGH Confidence Findings

### H-1. The gate's evidence oracle is mutable after admission — DEMONSTRATED
**Severity: CRITICAL · Confidence: HIGH** (security-reviewer inferred it; test-quality-reviewer **proved it by live probe**; orchestrator-verified)

> **This was upgraded from inference to demonstration during the review.** The test-reality seat ran
> the admission suite (10/10 green), took the admitted claim
> `01a05feb-6408-767d-8caa-859905028eb0` (`passes_gate=true`, `qualifying_grade=0.92`, quote at
> offset 473), then rewrote the artifact **as `holocron_app`, the ordinary product role**:
> `UPDATE sources SET normalized_text = 'the quote is gone; this artifact no longer supports any
> admitted claim'` → `UPDATE 1`. Re-reading the claim: `quote_offset` 473 → **0** — the quote is
> nowhere in the artifact — while the claim still reads **admitted**, `passes_gate=true`,
> `qualifying_grade=0.92`, and its persisted reason still says **`admitted_quote_verified`**.
> Nothing in the suite notices, because nothing in the suite looks: the only `UPDATE sources` in
> `fulcrum-admission.test.ts` is fixture seeding at :249-259, which runs *before* any admission.
> The dossier's `Verified quote: true` would still render. An admitted claim can outlive the
> artifact that justified it.

The sprint's central guarantee is that a claim is verified against an independent persisted column.
That is true — **at decision time only**.

```
0007:16  GRANT SELECT, INSERT         ON TABLE claims  TO holocron_app;   -- immutable ✅
0007:10  GRANT SELECT, INSERT, UPDATE ON TABLE sources TO holocron_app;   -- mutable  ❌
sources in 0041's append-only trigger list: 0 occurrences
```

`claims.quote_text` is genuinely INSERT-only, exactly as `admission-writer.ts:11-13` claims. But
`sources.normalized_text` — the oracle it is verified *against* — sits on no append-only table, and
nothing enforces `content_hash = sha256(normalized_text)`. A later UPDATE can rewrite the evidence
under an already-admitted claim while `claims.passes_gate` stays frozen at its decision-time value,
and nothing re-verifies.

**Orchestrator addition — this is stronger than the grant analysis suggests.** The runtime does not
connect as `holocron_app`. `packages/platform/config/secrets.yaml` sets `DATABASE_URL` to a
`mortal_context` role (credential redacted, not read into this report). As table owner it holds
UPDATE on `sources` by ownership regardless of any GRANT. The finding does not depend on the grant
at all.

**FIX** — one constraint makes the hash a real binding, and gives H-4 a principled anchor:
```sql
ALTER TABLE sources ADD CONSTRAINT sources_content_hash_binds_text
  CHECK (normalized_text IS NULL OR content_hash = encode(sha256(normalized_text::bytea),'hex'));
```

### H-2. Three landed-vs-planned collisions make wave-C tasks unbuildable as written
**Severity: HIGH · Confidence: HIGH** (mastra-reviewer + security-reviewer, both orchestrator-verified)

Wave-C tasks were specified against wave-B contracts that shipped differently. Each is cheap to fix
in spec today and a failed acceptance later.

**(a) FUL-PLAT-003 AC-1 (PRIMARY) — two independent blockers, found by two different seats.**

- *Unique index*: the fixture `syndicated_triplet` (task file:673-681) requires *"3 `sources` rows"*
  where *"all 3 rows share 1 identical `content_hash` digest."* The landed
  `uniqueIndex('sources_content_hash_uidx')` (`evidence.ts:63`) forbids it — and FUL-PLAT-001 AC-4
  *asserts that violation fires*. One AC requires the insert to fail; another requires it to succeed.
- *Append-only*: AC-1's WHEN clause persists groups "onto `sources` **and**
  `claim_evidence_bindings`". The fixture seeds sources and admitted claims first, so bindings
  already exist and the write must be an UPDATE. Proven live:
  `UPDATE claim_evidence_bindings SET provenance_group='g1'` → `ERROR: TABLE_APPEND_ONLY` (`0041:259`).

  Recoverable only by moving group assignment to binding-insert time — a spec change, not an
  implementation choice.

**The security weight is in the resolution path.** An implementer told "make AC-1 build" has one
obvious move: change `content_hash` to hash something that differs per row. That is a one-line edit
that turns AC-1 green and **silently destroys syndication collapse** — three copies of one wire story
then carry three hashes, three groups, and corroborate a claim three times. The AC's own negative
control names that outcome without noticing the fixture forces it.

Add `MUST_NOT_OBSERVE: content_hash differs across the three syndicated rows` so the dangerous
resolution goes RED.

**(b) FUL-PLAT-003 AC-3 — a same-migration type split.**
`0041:164` declares `claim_evidence_bindings.self_sourced` as `integer`; `0041:174` declares
`sources.self_sourced` as `boolean DEFAULT false NOT NULL`. Same name, same meaning, ten lines apart.
AC-3 asserts `self_sourced = 1`; proven live → `ERROR: operator does not exist: boolean = integer`.
Second defect: `DEFAULT false NOT NULL` makes the `MUST_NOT_OBSERVE: self_sourced is NULL` a dead
negative control.

**(c) Admission-reason vocabulary is two disjoint closed unions.**
`AdmissionReasonSchema` (`gate/admission.ts:18-25`) has six values and no `source_independence`.
FUL-PLAT-003:794 requires *"the 'pricing' claim reason reads `source_independence`"* — in a file its
own `writeProhibited` list does not grant it. Separately `AdmissionDecisionSchema` caps status at
`admitted|provisional` while `claims_status_check` (`0041:194`) permits four, and FUL-PLAT-003 needs
`contested`.

**FIX**: one exported `FULCRUM_CLAIM_REASONS` const — the same pattern `FULCRUM_CORPUS_TOOL_IDS`
already uses in the same directory to prevent exactly this drift — and grant FUL-PLAT-003 write
access to it.

### H-3. A quote can forge the gate's own verdict literals
**Severity: HIGH · Confidence: HIGH** (security-reviewer, orchestrator-verified; prior pass concurred independently)

FUL-PLAT-010 AC-1 puts the verdict literals and byte-for-byte model/corpus text in **one Markdown
file**, with re-normalization explicitly forbidden (constraint line 75) and no fencing anywhere.
Gate steps 1 and 2 assert by chained `grep -q`. A corpus document containing the line
`Admission: admitted` yields a claim that verifies legitimately — it *is* verbatim in
`normalized_text` — and renders that literal into the file even when the real admission reads
`provisional`. FUL-PLAT-010's `MUST_NOT_OBSERVE` list checks for empty values and `Admission: none`,
never for a literal appearing twice.

**Second hop**: FUL-PLAT-011 publishes the dossier into the corpus. `self_sourced` removes it from
*independence* counting only; nothing removes it from *quote verification*. Two cycles launder model
output into verifiable evidence.

**Third vector, unresolved**: FUL-PLAT-008 AC-2 has the convergent role emit
`proposedTitle`/`proposedQuestion` bounded only to "at least 3 characters", populating
`candidates.title`/`question`. FUL-PLAT-010's ACs name them neither way. **This single question
decides whether the sharpest vector is live — resolve it explicitly in the spec.**

**Severity note, stated rather than argued.** The security seat rated this CRITICAL; I carry it HIGH.
Exploitability today is low: both routes into `documents` are operator-initiated, so there is no
attacker-controlled corpus ingest. But the *oracle* half is broken now, independent of any attacker,
and the gate is this sprint's entire done-bit. It blocks either way.

**FIX**: emit the verdict as machine-readable front matter and repoint the gate steps at *that*;
render model/corpus strings inside a generated fence (byte-for-byte round-trip preserved — the bytes
survive, they stop being structural); add `MUST_OBSERVE: 'Admission:' appears exactly once outside
any fenced block`; add a holdout fixture whose corpus body contains `Admission: admitted`.

### H-4. Corpus-only is declared in three places and enforced in none
**Severity: HIGH · Confidence: HIGH** (security-reviewer + test-quality-reviewer, orchestrator-verified)

1. **Never read at execution.** Exhaustive grep of `src/` finds only compile-time consumers of
   `toolGrants`. The retrieve executor (`runtime.ts:866-943`) calls `rrfHybridSearch` hardcoded.
   There is no tool-dispatch loop that consults grants at all. Inert today — no generic dispatcher
   exists — and live the moment FUL-PLAT-008 builds the SENSE tool loop.
2. **The compiler's validator is routed around.** `contract-compile.ts:129` hands
   `compileMissionTemplateDefinition` an empty list, so `assertNoUnsupportedToolGrants`
   (`registry.ts:953-957`) never sees the real grants; they are re-attached at `:135` and
   `definitionHash` recomputed at `:141` over the mutated object. The persisted row's hash attests a
   definition the compiler never approved. Honest debt — commented and gated on FUL-PLAT-008 — but
   single-point-of-failure debt on a trust boundary.
3. **The one remaining check is tested for one string.** See the through-line table above.

**FIX**: literal allowlist assertion (one line, kills the mutant class); one guard where all tool
calls will route through in FUL-PLAT-008; and, until then, re-run `isFulcrumCorpusToolId` over
`registration.definition.toolGrants` after `:144`.

### H-5. Two live injection doors, neither tested
**Severity: HIGH · Confidence: HIGH** (security-reviewer, orchestrator-verified; prior pass concurred)

Gate step 5 tests `--claims`. Two siblings reach the identical sink and appear in **no** AC or gate
step:

- `holo.ts:7316` — `const fixturePath = args.claimsPath ?? args.refutingPath;` — `--refuting <file>`,
  same command, same sink.
- `holo.ts:7955-7960` — `mission resume <runId> --claims <file>` → `runtime.ts:4261-4299`, which
  UPDATEs a run's `args_json` and re-queues every stage, with `args.instantiation='fulcrum'` intact.

What gets through any door: `researchEvidence` is `EvidenceGateInputSchema`, so the caller supplies
grade, entailment, quote **and `sourceText`** — the quote is checked against the caller's own text.
Complete self-certification through a documented flag.

If the refusal is implemented where FUL-PLAT-012 is most likely to put it — at the CLI, keyed on
`args.claimsPath` — **step 5 goes green and `--refuting` still injects.** That is the exact shape of
a gate that passes while the hole stays open.

**FIX**: one guard at the convergence point, `runtime.ts:879`, keyed on
`args.instantiation === 'fulcrum'` — never on a flag name or call site. Already inside FUL-PLAT-006's
`writeAllowed`.

### H-6. Skip-to-green is a class, not an instance
**Severity: HIGH · Confidence: HIGH** (security-reviewer + infra seat, orchestrator-verified)

| Suite | Task | Posture |
|---|---|---|
| `fulcrum-admission.test.ts` | FUL-PLAT-002 | HARD-THROW ✅ |
| `fulcrum-ledger-contract.test.ts` | FUL-PLAT-001 | HARD-THROW ✅ |
| `fulcrum-mission-contract.test.ts` | FUL-PLAT-005 | **SKIP-GATED** ❌ |
| `fulcrum-substrate-roles.test.ts` | FUL-INFRA-001 | **SKIP-GATED** ❌ |

The two skip-gated suites back the two tasks whose evidence does not hold up. Under the default
pre-commit `vitest run`, all five FUL-PLAT-005 ACs report skipped-green — including AC-3, the
tool-grant refusal, the single check standing between a contract and an unregistered grant.

`fulcrum-mission-contract.test.ts:40` imports `ensureRedTestEnvironment` — the repo's own anti-skip
helper, whose body throws `"refusing skip-to-green"` — and line 133 guards around it with
`if (!PLATFORM_IT) return;` *before* the call. The safety mechanism is imported and stepped over.

The prior pass caught FUL-INFRA-001 and prescribed a one-file fix. It is two files, and one of them
backs a task that pass treated as landed-and-verified.

### H-7. The ledger is one statement from empty, using the runtime's own credentials
**Severity: HIGH · Confidence: HIGH** (security-reviewer, orchestrator-verified)

The append-only barrier is real for UPDATE/DELETE — `0041:212-260`, statement-level, unconditional
`RAISE`, fires for every role including the owner, even on a zero-row UPDATE. That property holds.

TRUNCATE does not fire row triggers, and the eight ledger tables have no TRUNCATE guard. The repo
**already knows this**: `0031_data_plane_ponr_truncate_guard.sql:3` states it verbatim and installs
a `BEFORE TRUNCATE FOR EACH STATEMENT` guard — scoped to exactly one table.

Demonstrated, not theorized: `fulcrum-mission-contract.test.ts:85` and `fulcrum-admission.test.ts:166`
truncate nine append-only tables on ordinary connections, in committed code, with a header comment
treating the hole as settled fact.

`0041:210`'s "sanctioned owner-only ledger reset" does not bind — the runtime connects as the owner
(see H-1). **I initially moderated this as documented-and-informational and was wrong**: a comment
describing an intent is not a constraint, especially when the enforcing pattern exists ten migrations
earlier and was not applied.

**Corroborated by the review itself.** The test-reality seat's own restore step hit this: its
`DELETE FROM belief_scores WHERE domain_tier_version IS NULL` was refused by the append-only trigger,
aborting the transaction — so it completed the restore with `TRUNCATE` + `SET NOT NULL`, precisely
because *"TRUNCATE does not fire a BEFORE DELETE statement trigger."* An independent party needing to
undo a change reached for the hole within minutes of encountering the barrier. (Disclosed by that
seat unprompted; final nullability verified to match the pre-probe capture on all 9 columns.)

**FIX**: eight `BEFORE TRUNCATE` triggers reusing `enforce_append_only()`, with an explicit session
GUC opt-in for the two suites that legitimately need the reset. Add FUL-PLAT-001 AC-6.

### H-8. FUL-INFRA-001's provisioning degraded the live coder fleet
**Severity: HIGH · Confidence: HIGH** (infra seat, orchestrator-verified by live probe)

Read-only probe, 2026-09-02:

```
inference1:8003                  inference2:8003
Muse-Glimmer-30B-4bit            Muse-Glimmer-30B-4bit
Qwen3-Embedding-0.6B-4bit-DWQ    Qwen3-Embedding-0.6B-4bit-DWQ
Qwen3.5-9B-MLX-4bit              Qwen3.8-27B-8bit
Qwen3.8-27B-8bit
Qwen3.8-27B-MLX-8bit
```

`Qwen3.6-35B-A3B-MLX-8bit` is gone from both minis. `packages/platform/fleet/manifest.json` binds
four roles to that exact `modelRevision` (lines 9, 26, 43, 101), and it is the `implementer` model in
the operator's coder fleet. `:4545` still *advertises* `reviewer / implementer / orchestrator /
qwen-coder / verifier`; the backend behind the 35B-A3B roles is not being served — matching the
2026-08-31 gate note that the router "was up but 0/17 endpoints healthy."

FUL-INFRA-001 clears coder weights to fit the Fulcrum role set. Its `writeProhibited` list protected
the manifest **file**, not the backend the file points at.

This is live impact on the operator's daily tooling and is independent of whether the sprint ships.

### H-9. Three-way tracker drift, unremediated and now wider
**Severity: HIGH · Confidence: HIGH** (all four seats hit it independently)

| Source | Says |
|---|---|
| All 15 task files | `STATUS: Backlog` — including every task with merged code |
| `SPRINT.md:119-120` | 2 completed, 13 pending |
| `git main` | ≥4 tasks with merged implementation work |

Three seats independently flagged that a reviewer or runner trusting the table would skip
security-relevant landed code. It is a precondition to resuming waves, not a cleanup item.

### H-10. The human gate's budget step can never fire on this substrate
**Severity: HIGH · Confidence: HIGH** (mastra-reviewer, orchestrator-verified)

Gate step 4 runs `--budget-usd 0.000001 --fresh --json` and expects `"status":"budget_exceeded"`.
The check *is* implemented — `runtime.ts:2381`, `if (budget.cost > 0 && usage.cost >= budget.cost)`.
The problem is where `usage.cost` comes from: it is summed from `budget_ledger`
(`runtime.ts:3272-3282`), which is the **cloud-escape** ledger — its own header reads
*"check_type='escape', tokens/cost from real Anthropic usage"* and its pricing table is
*"Haiku-class rough list pricing"* (`inference/budget-ledger.ts:5-6,149`).

Fulcrum runs entirely on local oMLX behind the image-local router **by design** — ADR-008,
CAP-INFER-01 — so it writes no escape rows. Verified live:

```
SELECT count(*), count(*) FILTER (WHERE cost > 0) FROM budget_ledger;  →  0 | 0
```

`usage.cost` stays 0, `0 >= 0.000001` is false, and the cycle completes normally. **Gate step 4 plus
FUL-PLAT-008 AC-4, FUL-PLAT-009 AC-4 and FUL-PLAT-012 AC-3 are unsatisfiable as specified.**

Tokens and wall-clock *are* metered and enforced (`runtime.ts:2363-2379`), so `--budget-tokens`
would work today. **FIX**: re-specify the gate step and the three ACs on the token budget, or give
local inference a cost model. This is the second of the gate's five steps to have an oracle that
cannot do its job.

### H-11. Five of nine append-only tables have no oracle at all
**Severity: HIGH · Confidence: HIGH** (test-quality-reviewer, mutation-proved)

The sprint claims a nine-table append-only ledger. AC-2 covers `belief_scores`; AC-2b covers
`weight_components` and `domain_tiers`. Dropping the guards on the other five —
`weight_versions`, `domain_tier_versions`, `claim_evidence_bindings`, `probes`, `touches` — and
granting UPDATE/DELETE leaves the suite **green, 7 passed**.

`weight_versions` and `domain_tier_versions` are precisely the rows a belief score points at, so
published scoring history can be rewritten under a stamp that still reads "version 1."

The mechanism is sound and only the coverage is short: the identical mutation applied to
`belief_scores` alone went **red** (1 failed). **FIX**: loop AC-2b over all nine — the
`FULCRUM_TABLES` constant already exists at `fulcrum-ledger-contract.test.ts:56-66`.

### H-12. The landed FUL-PLAT-002 suite is not green as a file
**Severity: HIGH · Confidence: HIGH** (mastra-reviewer, four runs, reproducible)

Four runs today against real Postgres and the live fleet, no code change between them:
3-suites-together **14 pass / 8 fail**; admission alone **5 pass / 5 fail**; admission alone again
**10 / 0**; then 3-suites twice more, **14/4** and **12/7**.

Root cause: all three Fulcrum suites `TRUNCATE` and re-seed the same append-only ledger tables under
the same `mission_id = 'dev-revenue'` (`fulcrum-admission.test.ts:166-167`), and vitest runs files
in parallel by default. Each AC's `VERIFY` line uses `-t 'AC-N'` — one test, one file, passes. The
task's Gate 1 is `pnpm test:integration` — the whole lane. **Only the weaker bar has ever been met**,
and nine more Fulcrum suites are planned against the same tables.

Reproduced independently by the test-reality seat on the two DB suites, same commit, no code change:
`run 1 → EXIT=1, Tests 2 failed | 10 passed` (`AC-1 expected 1 to be +0`, `AC-2 expected 2 to be 1`);
`run 2 → EXIT=0, 12 passed`.

**The flakiness was already known and papered over rather than fixed.** FUL-PLAT-005's suite ships
`compileResilient` (`fulcrum-mission-contract.test.ts:62-82`), a retry wrapper around
`immutable mission template conflict|fleet_manifest_path`. Someone met this contention and built a
retry instead of isolating the state.

That matters beyond flakiness: CI runs `pnpm test:integration` across ~159 files with parallel
workers, so a real Fulcrum regression gets triaged as "the known Fulcrum flake." A flaky suite is a
weak oracle in the worst way — it trains the team to ignore its reds.

**FIX**: per-suite `mission_id` (e.g. `dev-revenue-it-${runId}`), or serialize the Fulcrum lane.

### H-13. Four incompatible component vocabularies
**Severity: HIGH · Confidence: HIGH** (mastra-reviewer, orchestrator spot-verified)

| Source | Components |
|---|---|
| Landed `dev-revenue` contract | `demand, competition, reachability, operator_judgment` |
| FUL-PLAT-002/003/004 fixtures | `demand, pricing` |
| FUL-PLAT-004 AC-5 | `buildability` |
| FUL-PLAT-010 AC-2 | `regulatory_pressure` |

`pricing`, `buildability` and `regulatory_pressure` appear in no shipped contract. Compounding it,
FUL-PLAT-004 AC-5 requires a judgment component to render the neutral prior `0.5` and explicitly
forbids `UNKNOWN`, while FUL-PLAT-010 AC-2 requires the fourth component to render `UNKNOWN` — two
ACs demanding opposite renderings of the same contract slot. Weights, windows and half-lives disagree
too (0.5 vs 0.4, 365 vs 90, 180 vs 45).

### H-14. Strong disconfirmation crashes the cycle
**Severity: HIGH · Confidence: HIGH** (mastra-reviewer)

`belief_scores_score_range_check CHECK (score >= 0 AND score <= 1)` is landed. FUL-PLAT-004's
arithmetic has no clamp and no AC for refutation exceeding support: a refuter graded ≥0.45 at
multiplier 2 drives the factor negative → CHECK violation → FUL-PLAT-009's single transaction rolls
back the entire cycle. The sprint's own disconfirmation feature can abort the commit it belongs to.


---

## MEDIUM Confidence Findings

- **M-1. Contract publication is not atomic.** `contract-compile.ts:137`
  `registerCompiledMissionTemplate` commits on its own connection *before* `sql.begin()` opens at
  `:149`. A ladder-append failure leaves a registered, grant-carrying template version with zero
  ladder rows — and the ladder *is* the evidence allowlist, so every claim then grades
  `domain_unclassified` rather than failing closed with a named error. The docstring's "a refused
  compile leaves 0 ladder rows" is true and narrower than it reads. **FIX**: reorder — ladder INSERTs
  inside the transaction first, register last. No signature change.
  *(security-reviewer, orchestrator-verified)*

- **M-2. `weight_version` has no oracle.** FUL-PLAT-001 AC-3 is titled *"Belief score requires **both**
  version stamps."* Dropping `NOT NULL` on `domain_tier_version` → suite red (killed). Dropping it on
  `weight_version` → **exit 0, 7 passed** (survived). AC-3b looks like it covers the gap but inserts
  both stamps as literals and asserts they read back — Postgres echoing the test's own input, not a
  constraint check. *(test-quality-reviewer)*

- **M-3. `candidateId` becomes a path segment with no validation AC.**
  `.holocron/fulcrum/dossiers/{candidateId}.md`, AC-3 mandates in-place overwrite, FUL-PLAT-012 AC-5
  accepts the id from the operator. `belief_scores.candidate_id` is `text NOT NULL` (`0041:68`), not
  `uuid`. **FIX**: `z.string().uuid()` + `resolve()`-prefix assert + a traversal negative control.
  *(security-reviewer)*

- **M-4. FUL-INFRA-001 AC-2 proves correlation, not causality.**
  `provision-fulcrum-roles.sh:160-166` unconditionally rebinds `--model-dir` to a 3-symlink
  directory, so `coder_basenames_served=0` is produced with `--clear-coder-weights` **off** too. On
  inference1 the flag retired nothing ("already clear" for both roots) yet the AC passed.
  *(infra seat — reported RED against the live fleet today: `coder_basenames_served=2`)*

- **M-5. FUL-INFRA-001's stored verification commands no longer resolve.** Every `verify` string in
  `verification-summary.json` points at `services/platform/…`, a path removed in the package rename.
  None of the 12 re-run as recorded. This is a second evidence-integrity defect on the task,
  independent of the skipped-test log. *(infra seat)*

- **M-6. Untrusted-host matching is unspecified.** FUL-PLAT-007 AC-4's only negative case is
  `http://127.0.0.1:9999/v1`, which `apiBase.includes('inference1')` satisfies — and which also
  accepts `http://attacker.example/?h=inference1.tail011a51.ts.net`. **FIX**: exact
  `new URL(apiBase).host` equality against the two literals already in `fulcrum-roles.json`, plus a
  look-alike-host negative control. *(security-reviewer)*

- **M-7. The corpus/network boundary is prose, not an AC.** FUL-PLAT-006 states corpus-only at line 74
  with no AC asserting it, while its own vocabulary points the other way: `FetchArtifact { url,
  fetchedAt, raw }`, `courtesyDelayMs` documented as "enforced before any host is touched"
  (`contract.ts:71`), and a reading list pointing at a jina/exa provenance record with `finalUrl`.
  If resolved toward fetching, the spec supplies no scheme allowlist, host denylist, redirect policy,
  size cap or timeout — and the bytes land in `sources.normalized_text`, the sole quote oracle.
  **FIX**: add AC-6 asserting zero `fetch`/`undici`/`node:http` imports in the module tree, mirroring
  FUL-PLAT-010 AC-5, which already establishes that pattern in this sprint. *(security-reviewer)*

- **M-8. Cross-mission tier-ladder contamination.** `admission-writer.ts:64` —
  `WHERE ${missionId}::text IS NULL OR dtv.mission_id = ${missionId}` — the null arm matches every
  mission's ladder and takes the global max version. **FIX**: return the empty Map when `missionId`
  is null; fails closed, and is one line *shorter*. *(security-reviewer; prior pass concurred)*

- **M-9. FUL-PLAT-008 AC-3 is internally contradictory.** AC-1 pins stage order
  `… challenge → map → gate → commit`; AC-3 requires the MAP stage row's `beliefScoreId` to equal the
  id written by the **gate** stage of the same run. MAP cannot reference a row the gate has not yet
  written. *(mastra-reviewer)*

- **M-10. FUL-PLAT-004 AC-1 case 2 asserts on a fixture that cannot produce it.** The case declares
  `start_ref: four_graded_support_claims` and asserts *"the single gold claim yields a support factor
  of 1.0"*, *"the five weak claims yield 0.5"*, *"the 1-claim factor exceeds the 5-claim factor."*
  That fixture is **4 admitted support rows graded 1.0/0.9/0.8/0.7 on the single component `demand`**
  — no 1-claim component, no 5-claim component, no 0.5 grade. Unseedable as written, so the
  implementer either invents a fixture inline (making the `START_REF` fiction, and the reviewer's
  start-state check meaningless) or satisfies it from in-memory inputs — which is exactly the
  `computeScore returns a fixed components list regardless of the ledger` failure the AC's own
  `would_fail_if` names. **FIX**: add a `one_gold_vs_five_weak` fixture and repoint case 2 at it.
  *(test-quality-reviewer)*

---

## Claims this orchestrator checked and CORRECTED

Reviewer output is evidence, not verdict. These were run down rather than relayed.

| Claim | Source | Verdict |
|---|---|---|
| FUL-PLAT-001's `Commit: 4b41c3ca…` returns `fatal: bad object` | mastra-reviewer | **FALSE — dropped.** `git log -1 4b41c3ca78e…` resolves fine: *"FUL-PLAT-001 (GREEN): migration 0041 + fulcrum schema turn all 7 RED tests green"*. The provenance line is intact and was not reported to the user as broken |
| FUL-INFRA-001 AC-5 is a flat FAIL | prior pass | **Corrected to PARTIAL.** The infra seat probed both clauses live: injecting a `judge` key yields `FULCRUM_SUBSTRATE_INVALID … unrecognized_keys: ["judge"]`, exit 1 — clause 1 genuinely bites. Emptying `forbidden_role_names` to `[]` produces output **byte-identical** to the shipped manifest, exit 0 — clause 2 genuinely cannot. The manifest-vocabulary guard is real; the forbidden-name tally is not |
| `gradeEvidence` should be deleted | prior pass | **Corrected to rename.** FUL-PLAT-002 AC-4 pins its `0.89`; deleting it fails an AC. Rename to `gradeByHalfLife` so it cannot be reached for `gradeByRecencyWindow` |
| FUL-PLAT-003 needs a `contested` value it cannot express | prior in-file note | **Corrected by the mastra seat.** AC-2 demotes to `provisional`, which the two-value schema expresses. Nothing in Sprint 01 writes `contested` or `refuted` |
| `sources.self_sourced` is `boolean DEFAULT false` | mastra-reviewer, first report | **Self-corrected to `boolean DEFAULT false NOT NULL`.** This *strengthens* the finding: the `MUST_NOT_OBSERVE: self_sourced is NULL` in both FUL-PLAT-003 AC-3 and FUL-PLAT-011 AC-3 is structurally impossible, not merely unlikely |
| Gate step 1 is executable as documented | **this skill's own pre-check** | **Corrected to PARTIAL.** `which holo` → not found |

### Two more evidence-integrity defects on FUL-INFRA-001

- **The recorded verify manifest cannot be replayed.** All **12 of 12** `verify` strings in
  `.spec/evidence/task-gates/FUL-INFRA-001/verification-summary.json` point at
  `services/platform/…` — a path removed in the package rename (`ls -d services` → no such file;
  `git ls-files services/` → 0). The commit claims "12/12 manifest verifies green"; not one re-runs.
  The failure mode is the dangerous one: vitest collects nothing from a nonexistent path, so the
  grep comes back empty — **the same empty output a genuinely failing run produces.** A
  re-verification cannot distinguish "path is stale" from "product regressed."
- **29 planned verify commands drop `DATABASE_URL`.** Every requirement in FUL-PLAT-007 through 012
  (and both remaining INFRA tasks) runs `PLATFORM_IT=1 pnpm vitest … -t "AC-n"` with no
  `DATABASE_URL` and no `FLEET_URL`, while declaring `verification_service: real Postgres
  holocron_nonprod`. `resolveDatabaseUrl` (`db/connection.ts:151-156`) then falls back to
  `postgres://127.0.0.1:5432/holocron` — which is in `PROD_LIKE_DATABASE_NAMES` (line 19). Run
  verbatim, these exercise the wrong database. The five tasks with a landed test all set both.

### The provisioned fleet state is not durable

Two launchers own `:8003` on each mini and nothing arbitrates: `provision-fulcrum-roles.sh` binds
`--model-dir ~/models/fulcrum` (3 symlinks); the operator's `~/start-omlx-node.sh` binds `~/models`.
inference1 currently serves **5** ids against a 3-entry bind because the operator launcher restarted
last. So the Fulcrum substrate does not survive a normal `fleet start` — and both FUL-INFRA-002 AC-3
and FUL-INFRA-003 AC-4 *restore* using the operator launcher, asserting against a served set their
own restore step silently changed.


---

## LOW Confidence Findings

- **L-1. `Verified quote: true` is a 12-character bar.** `MIN_QUOTE_CHARS = 12` measured after
  space-stripping; a 12-char phrase substring-matches a long artifact readily. Inherited, not new.
- **L-2. Provenance grouping is byte-exact**, so a republish differing by one byline buys a second
  independence group. Combined with H-2(a), the syndication-collapse feature has a very narrow
  reachable input domain: identical bytes are refused by the unique index, and near-identical bytes
  never group.
- **L-3. `cloud_hosts_contacted=0` rests on a three-literal denylist**; a fourth provider passes
  silently.
- **L-4. oMLX backends bind `0.0.0.0` unauthenticated**, making the router's loopback binding
  cosmetic. Matches existing fleet practice; not a regression this sprint introduced.
- **L-5. FUL-PLAT-002 AC-5's model-free scan proves absence of a substring, not of a call.** An
  aliased import or a fourth file passes. All three modules are genuinely clean today.

---

## OVER-ENGINEERING (scoped to the artifact)

- `FUL-PLAT-006:310-750` and `FUL-PLAT-001:331-672`: **`delete`** — ~800 lines of character-shredded
  "Notes:" (one character per bullet: `- T`, `- h`, `- e`, …). FUL-PLAT-006's block is 440 lines
  encoding two sentences. These are files the implementer is *required* to read, so this is
  comprehension debt on the critical path. Severity: MEDIUM.
  **FIX**: replace with the reconstructed prose, and fix the generator or it recurs every sprint.
  *(Notably, the decoded FUL-PLAT-006 text independently states that the corpus-only guard belongs in
  the runtime rather than the CLI — the spec author had already reached H-5's fix location, and it is
  buried in shredded text nobody can read.)*

- `gate/grade.ts`: **`debt`** — two grading curves on one trust boundary. `gradeEvidence` (half-life,
  `:29-40`) has no production caller; `gradeByRecencyWindow` (`:48-56`) is what sets
  `qualifying_grade`. Similar names, different semantics, one live caller. Severity: MEDIUM.
  **FIX**: rename to `gradeByHalfLife` / `gradeByRecencyWindow` so neither can be reached for the
  other. Do **not** delete — FUL-PLAT-002 AC-4 pins `gradeEvidence`'s `0.89`. *(Note: the prior pass
  recommended deleting it; that conflicts with AC-4 as written. Renaming is the non-breaking fix.)*

- `admission-writer.ts:64`: **`shrink`** — the null-mission branch is one clever query doing two jobs.
  Failing closed is safer *and* shorter. Severity: LOW. Cross-referenced as M-8; counted once.

- `fulcrum-admission.test.ts:901-903`: **`delete`** — `fulcrumFilesPush`, a named wrapper around one
  `Array.push`, called once. Severity: LOW.

Otherwise lean in artifact scope. `verify-quote.ts` is 15 lines that correctly delegate to the
existing canonical matcher instead of re-implementing it — the right rung. 69 points for one dossier
is defensible: the deterministic evidence gate *is* the product, and YAGNI does not apply to the job.

---

## The reusable method: matched-pair mutation

Worth carrying to every future sprint, because it is cheap and it changed this review's conclusions.

Probe the *same* control twice with two values of the same kind — one that a test hardcodes, one that
it does not:

| Pair | Result |
|---|---|
| Add `exa_search` to the corpus allowlist | **KILLED** (AC-3 hardcodes that literal) |
| Add `jina_read_url` instead | **SURVIVED** |
| Drop `NOT NULL` on `domain_tier_version` | **KILLED** |
| Drop it on `weight_version` | **SURVIVED** |

A single mutation on either control would have reported PASS, and the review would have written it up
as a strong oracle. The pair is what separates *"this control is tested"* from *"this one string is
tested."*

**Recipe**: pick any control whose test names a concrete literal, then re-run with a second value of
the same kind. If the second survives, the AC states a general guarantee that the test does not check.


---

## What is actually good (verified, not assumed)

A review that lists only defects misrepresents this sprint.

- **The append-only barrier is stricter than asked** — statement-level, fires on a zero-row UPDATE,
  binds every role including the owner. Mutating it goes red.
- **The admission gate genuinely reads two independent columns.** `gate/admission.ts:112` verifies
  `claims.quote_text` against `sources.normalized_text`, sourced separately at
  `admission-writer.ts:87-105`. The self-citation anti-pattern SPRINT.md admits at
  `runtime.ts:342-398` is genuinely shut *in this module*. `fulcrum-admission.test.ts:674` is a real
  negative control, not theatre.
- **10 of 14 mutants were killed**, including the ones that matter most: `verifyQuote` always-true,
  the self-verify anti-pattern, dropping `persistDecision`, `DROP TRIGGER
  belief_scores_append_only_guard`, adding `exa_search` to the allowlist, and dropping `NOT NULL` on
  `domain_tier_version`. The gate's core is defended.
- **FUL-INFRA-001 AC-1/AC-3/AC-4 pass against real hardware** — separate per-node model arrays, a real
  transport error for a stopped node, and a genuinely restricted oMLX on `inference2:8013` whose id
  list is asserted from a direct fetch before the check runs. AC-4's negative control is a real
  service state, which is rare and good.
- **FUL-PLAT-003 AC-4 is the best-specified control in the sprint** — derive the group from persisted
  `content_hash`, ignore the caller's label, with a dedicated negative control passing `g1/g2/g3`.
  The design is right; only its fixture is broken.
- **FUL-PLAT-009 AC-1/AC-3 are strong** — real SIGKILL on a real child process, explicit bans on
  simulating the crash and on autocommit connections.
- **Secret hygiene is clean.** Full scan of `.gate-evidence/**` and `deploy/fleet/**` for key/token/
  password/PEM/`AKIA`/`sk-` patterns: zero matches. Captured logs record paths, exit codes and
  literal greps only.
- **The sprint does not lean on the human gate for its negative paths.** Both flagged gate steps have
  real task-level AC backing (step 4 → FUL-PLAT-008/009 AC-4; step 5 → FUL-PLAT-006 AC-3). The
  negative-path design is sound; the defects are in the oracles, not in the coverage intent.
- **9 of 15 mutants were killed**, every one aimed at the gate's centre: `verifyQuote` always-true,
  always-`admitted`, dropping the grade rounding, deleting `persistDecision`, removing the grant
  refusal, breaking append-only on `belief_scores`, pointing a role at an unserved model. Turn the
  core off and the suite catches you immediately. **This is not a fake-green suite.**
- **The self-citation flaw is genuinely not inherited.** `runtime.ts:369-379` really does set
  `quote = sourceText.slice(0,280)` against `sourceText` itself — a tautology. The Fulcrum gate does
  not inherit it: `admission-writer.ts:114-123` feeds the persisted `sources.normalized_text`, and
  AC-3 case 2 proves the artifact does not contain the 280-char RRF slice *before* asserting
  `quote_unverified`. Mutation M1 killed that test, so the control has teeth. Earned, not claimed.
- **The gate evidence is honestly RED.** No fabricated pass anywhere; the recorded failures match
  SPRINT.md's own remediation table, and `gate-verification.json` independently recomputed the `fail`.

---

## Agent Contradictions & Debates

| Topic | Position A | Position B | Resolution |
|---|---|---|---|
| FUL-INFRA-001 AC-5 | Prior pass: **FAIL** | Infra seat: **PARTIAL** | **PARTIAL.** The infra seat probed both clauses live: clause 1 (`.strict()` rejects an injected `judge` key) genuinely bites; clause 2 (`forbidden_role_hits`) is a tautology — emptying `forbidden_role_names` still yields `hits=0 / exit 0`. More precise than a flat FAIL |
| `gradeEvidence` | Prior pass: **delete** | This pass: **rename** | **Rename.** FUL-PLAT-002 AC-4 pins its `0.89`; deleting it fails an AC |
| H-3 severity | security-reviewer: CRITICAL | Orchestrator: HIGH | **HIGH, blocking.** Oracle is broken now; exploitation needs a corpus-ingest path that is operator-only today |
| Skip-to-green scope | Prior pass: one file | This pass: **two files** | **Two.** FUL-PLAT-005's suite has the identical defect |

---

## Recommendations by Category

1. **Do first, outside the sprint** — decide what to do about the coder fleet (H-8). It is degraded
   now and unrelated to whether Fulcrum ships.
2. **Gaps** — add the guard at `runtime.ts:879` (H-5) and the `sources` hash-binding CHECK (H-1).
   Both are small, both close whole classes rather than instances.
3. **Contradictions** — reconcile the three landed-vs-planned collisions (H-2) *in spec, now*, before
   an implementer resolves them the dangerous way. The `content_hash` resolution is the one to guard
   explicitly.
4. **Risks** — reconcile the router endpoint (`:4545` vs `:4547`) before wave B; every downstream
   VERIFY line inherits it and FUL-PLAT-007 attests it.
5. **Test reality** — pin the allowlist literally, make `fulcrum-mission-contract.test.ts` fail closed
   like its siblings, and add the `weight_version` omission case. Three small edits that between them
   kill the dominant defect class.
6. **Process** — reconcile the three-way status drift (H-9) before resuming waves.
7. **Over-engineering** — decode the shredded Notes blocks and fix the generator.

---

## Metadata

- **Confidence framework**: HIGH (3+ agents, or agent + independent orchestrator verification),
  MEDIUM (2 agents), LOW (1 agent).
- **Independence**: all four seats blind to `.spec/reviews/`; two disclosed leaks via in-file
  annotations and one commit subject, handled by deriving first and flagging disagreements.
- **Seat constraints, stated plainly**: the security seat had **no Bash and no Write** — its verdicts
  are read-derived, it ran no tests, and it could not annotate task files (its annotation text is
  preserved in its §9 for application). The test-reality seat **declined to probe FUL-INFRA-001
  AC-1/2/3/4** because those ACs delete coder model weights and `pkill` oMLX on the operator's live
  fleet; those four ACs are **unverified-by-probe, not passed**. That was the right call.
- **Orchestrator-verified independently**: H-1 (grants, role identity), H-2 (all three collisions),
  H-3 (render constraints), H-4 (allowlist self-reference), H-5 (`--refuting` sink), H-6 (suite
  posture), H-7 (TRUNCATE guards), H-8 (live fleet probe), H-9 (tracker drift).
- **Orchestrator corrections to its own work**: gate pre-check oracle-provability upgraded from PASS
  to FAIL on integrity grounds; TRUNCATE moderation withdrawn; one reviewer re-briefed mid-flight
  after an incorrect mixed-mode brief.
- **dropped_out_of_scope**: 0 over-engineering findings dropped by the scope lock.
- **Mutation probe**: 15 mutants, **6 survived, 9 killed**. Worktree removed; primary checkout verified
  clean at exit.
- **Next steps**: Remediate H-1 through H-9. H-2, H-5 and H-9 are spec edits available today, before
  an implementer writes a line — which is the cheapest this will ever be.
