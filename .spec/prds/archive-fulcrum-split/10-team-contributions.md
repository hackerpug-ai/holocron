# Team Contributions

Specialist consultations for this PRD. Every finding below is staged verbatim in
`.tmp/kb-prd-plan/archive-fulcrum-split/proposals/`; the delivery record is `_ledger.json` in the
same folder.

v1.0.1 contract corrections are in [remediation-ledger.md](./remediation-ledger.md) and
[Planning defaults](./11-technical-requirements/00-planning-defaults.md). Where a sentence below
disagrees with those files, those files are the contract. This chapter remains the 2026-10-12
consultation record. Runtime acceptance is still pending.

## Phase 1 — User Personas

Contributors: product-manager, frontend-designer (both delivered)

- 13 personas defined across both lenses (6 human/machine personas each, overlapping on operator,
  recipient, stranger, terminal agent, Fulcrum); machine clients treated as first-class personas —
  the terminal agent, the Fulcrum hive, the web client backend, and (pre-freeze) the mobile app.
- 40+ needs mapped persona → need → evidence; pain points grounded in verified production facts
  (the six-day outage, embeddings chained to two Mac minis, 34,821 rows of past-migration leftovers,
  writer attribution missing on all 1,825 documents).
- 20 journeys named, 11 of them design-lens journeys carrying the exact surfaces and copy files
  they touch (including `device-status-copy.ts` and its locked flow specs).
- The product lens returned 9 owner questions with recommendations; the settled ones are folded
  into the owner decisions below, and the remaining carried assumptions are listed under Synthesis.

## Phase 2 — Architecture

Contributors: product-manager, mastra-planner, cloudflare-workers-planner, mcp-planner (all
delivered; mastra-planner's first dispatch failed on an API rate limit and was re-dispatched fresh)

- **Product:** 32 functional requirements (FR-01…FR-32) tied to personas and goals G1-G4, plus 5
  product calls (writer attribution cockpit-only; client management CLI-first; last-heard-from
  wording; research tool names frozen; single truth for share changes during the switch).
- **Backend (mastra):** the component split and the Fulcrum cut line through `packages/platform/src/`
  (`fulcrum/`, `research/`, `mission/`, `inference/`, `queue/` leave; HTTP/search/blob/chat are
  re-implemented in the Worker; subscriptions/feeds/whats-new/shop/toolbelt/assimilate/audio die);
  D1 data entities incl. new `client_keys`, `fulcrum_deliveries` (unique delivery id), and
  `research_requests`; the migration pipeline with an 8-step rehearsal→cutover→rollback design and
  8 named failure modes; Mastra-on-Cloudflare answer: `@mastra/deployer-cloudflare` +
  `@mastra/cloudflare-d1` D1Store for memory, no durable workflows needed on the archive side,
  Fulcrum keeps Postgres.
- **Cloudflare hosting:** 3-Worker topology (existing `holocron-web` keeps the public URL space;
  new `holocron-archive` holds the origin-compatible API + MCP door + Mastra; tiny `holocron-monitor`
  cron Worker with heartbeat); D1 ×3 layout (auth/archive/agent-state); Vectorize decided over a D1
  blob scan with the 1536-d cap verified against live docs; R2 layout with token-gated public
  assets; deploy/rollback design (wrangler versions, preview rehearsal stack, CI promotion gate)
  that removes each ingredient of the six-day outage.
- **Client door (mcp):** the MCP gateway rehost on Workers (stateless Streamable HTTP, same tool
  names and result shapes); the named-client key model replacing four env-var keys with capability
  scopes (`archive:read`, `archive:write`, `share:manage`, `research:request`, `research:operate`);
  the Fulcrum delivery contract (all-or-nothing, `DELIVERY_ID_CONFLICT` idempotency, named refusal
  codes); research request intake via the existing `deep_research*` tool names with claim/report/
  deliver tools for the hive; a 14-row breaking-changes table where every retired tool answers
  `TOOL_RETIRED` with a stated message rather than a bare unknown-tool error.

## Phase 3 — UI Infrastructure

Contributors: frontend-designer, mastra-planner (both delivered)

- The UI delta is thin and lands as states on existing routes: the design lens confirmed zero new
  tokens, zero new libraries, and rejected four candidate new routes (`/hive`, `/clients`,
  `/migration`, a routable public error page) — everything is a state of an existing surface.
- Component-by-component disposition (modify `DeviceStatusIndicator`→hive last-heard-from,
  `DeviceUnreachableBanner`→the one archive-failure banner, `EmptyState` device-asleep variant
  retired, `ResearchCard` gains queued/failed states, `LibraryScreen` gains a writer facet) with
  the locked-spec constraint named: sprint-08 flow specs pin the device-status literals and change
  in lockstep with the copy.
- Feasibility lens verified each change against the actual BFF code (the custom `fetch` seam in
  `server/device/mcp.ts` is where the service binding plugs in; the fail-closed row mappers tolerate
  additive fields like `writer` but the filters schema is `.strict()`); surfaced the share/unshare-
  during-pause gap that became UC-MIGR-03's third criterion; flagged that the Chats backend is a
  stub today, so research-status reads must ship independently of chat wiring.

## Synthesis

Contributor: product-manager (delivered)

- **Split recommendation:** one PRD — the pieces meet at a single cutover event on a single data
  set. Sprint sequencing inside it: (1) cloud archive serves reads/search/door with client keys,
  rehearsed, health watch live; (2) migration rehearses end-to-end and cuts over; (3) Fulcrum
  splits out, delivers, and collects requests (the code move can start any time); (4) retirement
  and decommission sweep closes the old system.
- **Product calls** (consolidated, all owner-accepted): writer attribution cockpit-only; client
  management CLI-first; last-heard-from wording; research tool names frozen at the door; single
  truth for share changes; Fulcrum uses the same door as every client; per-capability failure;
  stranger-readable failure copy; device-asleep states deleted rather than redesigned around.
- **Open decisions — all settled by the owner on 2026-10-12:** ask-at-archive research routing
  (Q3); pause-all-writes cutover including share/withdraw (Q8); finished-document-only push (Q4);
  Fulcrum key = push+search+read, never share/withdraw/delete (Q5); health watch in scope (Q7);
  embeddings delegated as "what works best with Cloudflare and Mastra" → Workers AI
  `bge-large-en-v1.5` 1024-d, the only provider (owner ruling 2026-11-09: no OpenAI fallback); bundle
  accepted (chat history and citations stay on the old system (owner question 6 answered 2026-11-05; not ported); retired-workload rows stay in the old copy; improvements
  tools retire; `mcp.holocrnlib.com`; shared MCP key splits per terminal agent; `packages/mobile`
  dormant then deleted after the 30-day rollback window).
- **Carried assumptions, owner-confirmed:** same tool names and result shapes with a one-time
  address/key change; queue bookkeeping and Convex leftovers not moved; withdrawn links stay
  withdrawn; sign-in untouched; meaning search works from the first minute after cutover; the move
  ends when counts match and old links open.
- **One research task stands before the cutover plan is written:** verify that the documents still
  arriving (~2/day) come from terminal agents — the pause message and the writer-attribution
  migration both target those writers, and today nobody can name them.

## Consultation record

| Lens | Phase | State |
|------|-------|-------|
| product-manager | personas, architecture, synthesis, scenarios+criteria | delivered |
| frontend-designer | personas, ui-infra | delivered |
| mastra-planner | architecture, ui-infra, harness constitution | delivered (architecture re-dispatched once after an API 429) |
| cloudflare-workers-planner | architecture | delivered |
| mcp-planner | architecture | delivered |

No lens was skipped, substituted, or authored by the orchestrator.

## v2.0.0 owner decisions (2026-11-02)

This revision is a targeted update from the owner's instruction, not a specialist consultation. No
lens reviewed it. The sprint replan that follows it consults the planning specialists separately.

- **The connection stays one-way.** The owner asked for `inference1` as the main host for local
  inference and confirmed that the archive still never calls home. Nothing in the archive needs a
  local model: chat uses Anthropic and search embeddings use Workers AI.
- **Fulcrum moves to `inference1`.** The owner chose to move the hive and its Postgres there, rather
  than keep them on the holocron device and open the router to the tailnet. This keeps Fulcrum
  ADR-007 (a router listens only on its own machine) and removes the device from the path.
- **Copy survivors, do not shrink in place.** The orchestrator's default, following from the move:
  the survivor tables go to a fresh database and the device's database stays whole for the rollback
  window. Bookkeeping that large does not fit on the host and has no reader there.
- **Only the host's name is new configuration.** The orchestrator's default: the fleet document
  already adds a machine with one node entry, so this PRD adds one setting, `HOLO_HIVE_HOST`, and no
  move command. A `holo hive move` is not built because the owner expects to move hosts rarely.

## v2.0.1 sprint replan consultation (2026-11-02)

The owner approved the replan as proposed: Sprint 03 stays one sprint, and Sprint 19 rehearses the
move. All seven planning specialists delivered, and three checked the merged gates. Their answers are
staged in `.tmp/kb-sprint-plan/archive-fulcrum-split/delta-2026-11-02/proposals/`. v2.0.1 folds in
details they settled:

- **mastra-planner:** three roles only; `local` and `host_not_set`; stop holds through a reboot; the
  corrected role and leftover-stack facts; Sprint 16 reads what the hive registered, because zero run
  counts pass with the retired code still present.
- **mcp-planner:** figure bytes live in Postgres, because a database-only move would otherwise lose
  them; one `fulcrum` key moves with the hive; the outage for the move drill comes from a loopback
  proxy, so the door address never changes.
- **frontend-designer:** a machine name appears only in `holo hive` output, never on a screen or at
  the door.
- **cloudflare-workers-planner:** the device's database files stay on disk at the finish line, and a
  restored backup comes first.

## v2.1.0 holdout review (2026-11-03)

Every sprint now gets holdouts by default. A fresh author turns this PRD's `tier: holdout` scenarios
into each sprint's frozen evaluator pack, and a failed holdout sends a task back as a product defect.
So each holdout must trace to an approved promise, and must fail on an empty or stubbed product.

**Consultation record.** All delivered and staged verbatim in
`.tmp/kb-prd-plan/archive-fulcrum-split/update-2026-11-03/proposals/`:

- **product-manager** (traceability): 20 holdouts with problems, 8 use cases missing an angle, 6
  journeys too thin or stale, and two PRD-internal conflicts.
- **test-quality-reviewer** (oracle strength): 34 holdouts whose outcome an empty, stubbed, or
  generic failure would also satisfy.
- **product-manager** (fusion of both): one edit set. Traceability won every conflict, and each
  dropped clause is recorded with its reason.

**Owner decisions (2026-11-03).**

- Issuing a key under a name another client already has is refused. Added as UC-CLIENT-01 AC-6
  and T-CLIENT-010; `client_keys.name` is unique.
- The cutover write pause lasts at most 10 minutes (Planning defaults § Cutover write pause).
- At the finish line the device's database files stay on disk. UC-MIGR-04 AC-4 and T-MIGR-017 now
  match Planning defaults v2.0.1.

**Settled by an approved source, not reopened.**

- A token that was never minted gets the same withdrawn page, byte for byte, as a revoked one. The
  web-client PRD settles it (UC-READ-06: "with no other outcome on that path"; T-READ-025), so
  `FLOW-MIGR02-unknown-token-plain`, `FLOW-ARCH01-guessable-token-sweep`, and
  `FLOW-MIGR02-exact-token-match` no longer expect a not-found page.
- T-RETR-004 allows additive response fields, as 04-api-design.md already does.
- Three v2.0.1 Planning-defaults promises gained criteria: a stop holds through a reboot
  (T-HIVE-021), an unreachable host prints no counts (T-HIVE-022), and an unset host answers
  `host_not_set` (T-HIVE-023).

## v2.1.2 owner decisions (2026-11-11)

This revision is a targeted update from the owner's instruction, not a specialist consultation. No
lens reviewed it. The sprint replan that follows it consults the planning specialists separately.

- **`kamino` is not part of this project.** A 2026-11-04 roadmap re-plan recorded the hive's host
  as `kamino`, and the Fulcrum work since then was built and gated there. That was wrong. The host
  stays `inference1`, as v2.0.0 set, and no plan, test or gate names `kamino` as a host.
- **The hive's Postgres is a separate native cluster on the host.** `inference1` has no container
  runtime, and the owner chose a native Postgres 18 + pgvector cluster with its own data directory,
  port and launch job over installing one. It is never the leftover `holocron-postgres`.
- **The hive on `kamino` is stopped, not cleaned up.** It is stopped and disabled before a hive
  starts on `inference1`. Its data stays on `kamino` for the owner to remove outside this work, and
  its one waiting gate-test delivery is not carried over.
- **Where the move is planned (binds the sprint roadmap).** A new Sprint 06 brings the hive up on
  `inference1`; the sprints numbered 06 to 18 become 07 to 19. Sprints 04 and 05 do not touch the
  hive and are unchanged.
