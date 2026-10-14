# Parent adjudication traces

All 18 retained findings have HIGH confidence in the documented planning defect. Severity concerns the potential consequence; runtime behavior was not reproduced. No source defect was repaired.

## F-001 — Requested deliveries lack request identity and an atomic terminal transition

- Trigger: Two claims for one request finish with different deliveryIds, or cancel/report races delivery.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L22-24`
- Primary trace: Claim has a lease; report has requestId but no claim generation; delivery has deliveryId but no requestId. The schema deduplicates deliveryId only, while distinct lease-expiry attempts are promised one result. The stated D1 batch omits the request terminal transition.
- Parent check: API:L22-24,L46-48 -> schema:L24-25 -> capability chain:L18-27; cancel/delivery race sidecar:L13. Parent source passages confirm the missing association.
- Impact: The protocol cannot associate the results, select exactly one terminal outcome, or prevent stale reports from replacing it.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-002 — Running cancellation never completes its client-initiated control path

- Trigger: A hive at capacity runs a long request while the operator cancels at the archive.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L21-23`
- Primary trace: Cancellation changes a D1 row and flags appear in claim responses. No active-run control polling, report-response cancellation, local cancellation-latch update, or stopped acknowledgement is defined. Existing local research checks only the local session latch.
- Parent check: API:L21-23 -> T-RSCH-007 -> existing research/workflow/round.ts:L225-232,L269-276,L359-388,L708-717. Parent inspected the local cancellation checks.
- Impact: The archive may report cancellation while local compute continues.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-003 — Acknowledged saves have no durable embedding recovery or freshness bound

- Trigger: Embedding/upsert errors or exceeds the post-response allowance after a successful save.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md:L109-121`
- Primary trace: Content commits before a waitUntil embedding/upsert; the declared schema has no durable embedding intent or retry consumer. Failure policy addresses parity/provider rebuilding, not individual failed saves. Tests refer to a stated freshness bound that is absent. Cloudflare cancels unfinished post-response waitUntil work after its 30-second budget.
- Parent check: CAP-EMBD:L109-121 -> schema:L23-27 -> T-ARCH-013/T-HIVE-007; primary Cloudflare Context documentation checked live. Runtime not run.
- Impact: A committed document can remain absent from meaning search indefinitely.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-004 — Per-save fallback conflicts with the pinned provider and vector index

- Trigger: Primary embedding service fails after the primary index is serving.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md:L57-63`
- Primary trace: The constitution pins a 1024-dimensional primary or 1536-dimensional scripted-rebuild fallback before creating one fixed-dimensional index. FLOW-ARCH03-embedding-fallback instead requires an immediate OpenAI 1536-dimensional fallback save to match the already pinned primary index.
- Parent check: Posture:L57-63 -> schema:L41-45 -> FLOW-ARCH03-embedding-fallback:L13 versus FLOW-MIGR01-dimension-pinned:L13. Parent read both conflicting sidecars.
- Impact: The scenario cannot pass under the selected model/index contract; mixing model spaces would also corrupt semantic meaning.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-005 — Rollback to the read-only copy can lose new writes and revive withdrawals

- Trigger: The new archive accepts a save, withdrawal or revocation, then readers revert to the retained origin.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md:L66-77`
- Primary trace: The only delta sync is old-to-new before promotion. Rollback is then one flip to an old read-only copy retained for 30 days, with no post-flip reconciliation policy. The old public origin authorizes from its own share_token/is_public state. The real-writes rollback scenario refers to a stated rule that is absent.
- Parent check: CAP-CUT:L70-77 -> CAP-SHAR:L94-103 -> rollback-with-real-writes sidecar:L13 -> packages/platform/src/http/article.ts:L40-72. Parent verified the old authorization predicate.
- Impact: New content disappears from the serving copy and previously withdrawn public document/asset bytes can return.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-006 — Hive status lacks reported activity, capacity and dated outbox counts

- Trigger: The disconnected hive completes work after its last archive contact.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md:L23-25`
- Primary trace: Client-key use supplies contact time and reports supply request progress, but no hive snapshot supplies activity/capacity/outbox counts or a disconnect threshold. Outbox state is local. T-HIVE-015 expects two offline completions in the cockpit without describing a prior report or stale/unknown value.
- Parent check: Schema:L23-25,L39 -> API:L22-23,L70 -> T-HIVE-014/015 -> disconnected-detail sidecar:L13. Parent traced all values and the client-only boundary.
- Impact: The cockpit cannot truthfully present the current waiting count or the requested idle/busy state; seeded tests can invent that knowledge.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-007 — The Fulcrum survivor map omits dependencies of retained research

- Trigger: The listed modules move and the old database shrinks to only the stated survivors.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md:L37-51`
- Primary trace: The cut retires ETL and assigns archive content tables to D1, but retained research publishes into local documents/passages through ETL, writes citations, and Fulcrum binding code reads/writes sources and claims. The declared local survivor map never assigns this evidence/document substrate or its publishing replacement.
- Parent check: workflow/commit.ts:L191-208 -> publish-report.ts:L8,L55-81,L118-130 -> citation-writer.ts:L63-111; binding-capture/attempts/measure -> db/schema/evidence.ts:L39-115. Parent independently read all paths.
- Impact: Standalone research can lose required tables/imports or be forced to call the archive mid-run, violating offline completion.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-008 — Five-minute probes requiring two failures cannot meet five-minute alert receipt

- Trigger: Page, MCP-only or wrong-content failure starts immediately after a healthy scheduled probe.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md:L25`
- Primary trace: Monitor probes every five minutes and waits for two consecutive failures; T-ARCH-021/022 and the page/door scenarios require operator receipt within five minutes. Failure just after a healthy tick is detected near ten minutes later before webhook latency.
- Parent check: Components:L25 and posture:L75-78 -> T-ARCH-021/022 -> health-alert-pages/door-probe-alert sidecars:L13. Source schedule arithmetic establishes the conflict.
- Impact: The specified implementation cannot meet its stated notification acceptance bound.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-009 — Every-write attribution overwrites the original writer

- Trigger: Another named client edits a document, or any client edits a pre-split document.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L38-39`
- Primary trace: API and key capability chain prescribe writer stamping on every write. The same plan retains update_document and a holdout requiring client A to remain writer after B edits. Null pre-split attribution is also required to stay historically honest.
- Parent check: API:L18,L38-39 -> CAP-KEY:L37-39 -> FLOW-CLIENT02-writer-survives-edit:L13; parent read the opposite prescriptions.
- Impact: Creation provenance and Fulcrum filtering become wrong; pre-split rows gain invented writers.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-010 — The overlapping revocation holdout omits its state baseline and cleanup timing

- Trigger: Different test authors capture state before admission, after completion, or after cleanup.
- Location: `.spec/scenarios/uc-client-01/FLOW-CLIENT01-revoked-mid-write.scenario.md:L13`
- Primary trace: The holdout revokes during an in-flight delivery and replays, then requires unchanged count and no orphan objects without specifying baseline, which request is observed, or cleanup time. The targeted follow-up withdrew the stronger policy-contradiction interpretation: admitted work may complete under the coherent next-request policy.
- Parent check: Exact holdout:L11-13 -> API:L35-36 -> CAP-KEY:L37-41 and failed staging:L27. One source-only follow-up resolved the baseline assumption.
- Impact: The same correct next-request implementation can receive different acceptance verdicts.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-011 — Client management and direct archive route admission lack an authority contract

- Trigger: Issue/revoke through CLI, or address archive API/Mastra paths directly instead of the BFF.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L26-34`
- Primary trace: The named scope set has no management authority; operator-cli scope or direct account-authorized D1 mechanism is not specified. One Worker serves public MCP, origin API and Mastra routes after CF Access retirement, without a method/path/tool admission map for those surfaces.
- Parent check: Scope set posture:L39 -> API:L28-34 -> components:L16-18; parent checked existing scoped-key.ts:L79-127 and private asset session-first route:L47-51.
- Impact: Implementers must invent key-management authority and private route admission; no current bypass is alleged.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-012 — Upstream archive-key refusal is conflated with browser sign-in failure

- Trigger: A valid signed-in browser reaches a revoked or misconfigured web-to-archive credential.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/07-ui-infrastructure.md:L24-26`
- Primary trace: The UI rewords the unauthorized branch as sign-in trouble while retaining the origin auth/unreachable taxonomy. Current origin auth_failed includes missing binding and origin 401/403; its server-to-origin key is separate from the browser session. The sole planned auth negative only invalidates the browser cookie.
- Parent check: UI:L24-26 -> status.ts:L17-21,L64-70,L87-91 -> env.server.ts:L101-105 -> T-ARCH-007. Parent independently traced both credentials.
- Impact: The operator is sent to sign in again although browser authentication cannot repair the failing server credential.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-013 — Raw-vector compatibility guards dimension but cannot identify the old model space

- Trigger: An unchanged legacy raw-vector client sends an old-model 1024-element embedding after migration.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L57-58`
- Primary trace: search_vector is preserved with a dimension-only guard. Old Qwen3 and the new primary both use 1024 dimensions, while the current tool input carries only embedding and limit, with no model provenance. Re-embedding the corpus changes its coordinate space despite the same vector length.
- Parent check: API:L57-58 -> provider pin posture:L57-63 -> CAP-EMBD:L115-118; parent read tools/schemas/search.ts:L16-19 and search/rrf.ts:L20.
- Impact: Foreign-space vectors can receive plausible results instead of a meaningful refusal; address/key-only caller compatibility is false for this path.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-014 — Replay/echo gates and optional live smoke do not establish real provider acceptance

- Trigger: Real provider request/response or tool-selection wiring breaks while recorded fixtures continue to satisfy the engine.
- Location: `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md:L27-38`
- Primary trace: Archive chat uses recorded/echo responses and hive runs use fixture replay. The hive spike accepts that lane; real smoke proves router path once, is nightly/probe-gated, and SKIPPED-FLEET is not failure. This omits candidate-bound real offline completion and real Chats tool dispatch, contrary to the supplied no-stubbing rule.
- Parent check: Harness:L27-38,L51-53,L63-64,L91-94 -> T-HIVE-001/T-RSCH-001/004 -> no-cloud-inference sidecar:L13; parent checked the exact planned gate substitutions.
- Impact: Acceptance can close the research split while its required service path is unverified.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-015 — Hybrid hits and vector cardinality can pass without working semantic retrieval

- Trigger: Vector querying is disabled or incorrect passage IDs are indexed while lexical search returns the expected document.
- Location: `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L39`
- Primary trace: The semantic tests observe a hybrid hit, embedding provider telemetry and vector counts. They do not prove the vector query supplied the hit or that indexed passage identities equal expected identities; lexical search can mask a broken semantic branch. Freshness is also undefined, addressed by F-003.
- Parent check: T-ARCH-013/T-HIVE-007/T-MIGR-004/005 -> hybrid components:L23-24 -> harness:L36-38,L102-105 -> semantic-find sidecar:L13; parent verified the observations do not isolate the vector leg.
- Impact: The promised meaning-search capability can be absent while planned result/count assertions pass.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-016 — Preview metadata equivalence does not prove the unchanged chat-app card

- Trigger: The preview endpoint returns a changed image at the old URL or the real chat app cannot render it.
- Location: `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L18`
- Primary trace: T-ARCH-002 compares title, description and image URL and only requires some image bytes. The preview sidecar allows chat-app observation or metadata fetch. Same URL with changed image bytes, or failed actual chat rendering, can satisfy this API check.
- Parent check: T-ARCH-002 -> UC-ARCH-01/AC2 -> FLOW-ARCH01-preview-card:L13; parent checked the image-content and real-app observation omissions.
- Impact: Recipients see a changed or missing preview while the stated criterion passes.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-017 — Human gates skip desktop sign-in and omit concrete local entry points

- Trigger: A person follows only the gate from a signed-out desktop browser or fresh local terminal.
- Location: `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L26`
- Primary trace: The full cockpit criterion includes sign-in but its gate starts already signed in and counts only the five following actions. Local queue/status gates refer to a CLI view without concrete command or startup entry, although new client-management CLI commands are named elsewhere.
- Parent check: T-ARCH-005 setup -> UC-ARCH-02/AC1; T-HIVE-010/016 versus harness:L22,L54-56. Parent checked the unnamed entries and prepared-session shortcut.
- Impact: Prepared sessions can pass while ordinary sign-in or local startup/discovery fails.
- Disposition: retained planning defect; no current deployed failure claimed.

## F-018 — Atomicity tests do not exercise the real R2 and D1 failure boundaries

- Trigger: A genuine storage operation fails after a valid request is received.
- Location: `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L96`
- Primary trace: The whole-or-nothing test kills the transfer connection; malformed/oversize sidecars test ingress refusal. The protocol stages R2 then commits D1 and names failed-commit orphans, but no planned negative fails R2 after a partial upload or the D1 batch after upload.
- Parent check: T-HIVE-005 and whole-or-not-at-all sidecar:L13 -> API:L24 -> CAP-DELIV:L18-27; parent checked the absent named storage-boundary tests.
- Impact: Ingress tests can pass without demonstrating the complete cross-store visibility promise.
- Disposition: retained planning defect; no current deployed failure claimed.

## Material counterevidence

S-003 source does not establish a pre-delivery baseline or rejection of admitted work. The parent requested one targeted evidence reading; the reviewer withdrew that stronger subclaim in boundary-followup-S003.md. F-010 retains only the unambiguous omission of baseline/scope/cleanup timing.

Sidecar coverage was credited: cancellation race, post-flip writes, writer survives edit, semantic paraphrase, and no-cloud inference are explicitly present. The retained findings concern conflicting/missing contracts or nondiscriminating observations, not absent scenario names.

Basic Mastra-on-Workers and D1 batch support is documented by primary sources; hosting is an accepted constraint. D1 transaction guarantees are SQL-only and do not prove the full R2 visibility/retry protocol.

