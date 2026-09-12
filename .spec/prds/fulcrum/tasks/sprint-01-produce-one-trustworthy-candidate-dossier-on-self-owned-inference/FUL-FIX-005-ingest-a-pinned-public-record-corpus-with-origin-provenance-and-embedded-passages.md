# FUL-FIX-005: Ingest a pinned public-record corpus with origin provenance and embedded passages

> Status: Backlog
> Assignee: mastra-implementer · Reviewer: mastra-reviewer
> Priority: P0 · Points: 5 · Wave: RC1
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-005
TYPE:                 FEATURE
POINTS:               5
WAVE:                 RC1
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json` writes provenance-bearing `sources` rows (https url, dev-revenue ladder domain, capture-time `retrieved_at`, full `normalized_text`, bound `content_hash`) and 1024-dim embedded `passages`. `holo fulcrum` retrieval then finds real corpus evidence that the admission gate can classify, and the dossier can cite an https source.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- Gate step 1 failed with `MISSION_RETRIEVE_EMPTY` on 2026-09-12. `rrfHybridSearch` reads only `passages` (`packages/platform/src/search/rrf.ts:106-133`); `holocron_nonprod` held 0 passages, 0 sources, and 19 E2E seed documents.
- `holo seed:e2e --reset` truncates every public table outside an 11-entry exclusion list: `drizzle_migrations`, `data_plane_ponr`, `candidates`, and the eight tables migration 0043 guards against TRUNCATE (`packages/platform/src/db/seed-e2e.ts:989-1012`). It removes `sources`, `passages`, and `claims`, and seeds documents without passages. Web-client sprint-06 task FIX-GATE06-5 owns narrowing that reset to the tables the seed writes.
- `holo etl:vectors` cannot run there: it needs a succeeded `etl_runs` row (`packages/platform/src/etl/latest-run.ts:41-43`) and the table is empty.
- MCP `store_document` → `ingestDocument` → `writeDocumentCorpus` writes `sources.url = holocron://document/<id>` with a document-id-salted hash and no `normalized_text`, `source_domain`, or `retrieved_at` (`packages/platform/src/etl/corpus-write.ts:72-73,121-133`). A hit from that path has no https URL (gate step 2) and no ladder domain, so admission records `domain_unclassified` and never `admitted` (`packages/platform/src/fulcrum/gate/admission.ts:124-127`).
- Sprint 04 already parses a sha256-pinned capture manifest and writes provenance `sources` rows (`packages/platform/src/fulcrum/binding-capture.ts:215-245`, schema `packages/platform/src/fulcrum/binding-contract.ts:169-187`), but it marks them self-sourced and writes no passages.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Parse the manifest with `BindingImportManifestSchema` (`packages/platform/src/fulcrum/binding-contract.ts:169-187`). Do not define a second manifest schema.
- MUST: Normalize bytes the way `binding-capture.ts:223-224` does and store `content_hash = sha256(normalized_text)`; the `sources_content_hash_binds_text` CHECK enforces it (`packages/platform/src/db/migrations/0046_fulcrum_sources_byte_safe_hash.sql`).
- MUST: Store `retrieved_at` exactly as the manifest capture time and refuse a future time. Admission measures age from it (`packages/platform/src/fulcrum/gate/admission.ts:128`); under dev-revenue demand (window 90 days, floor 0.3) a sec.gov capture stops admitting after 63 days.
- MUST: Require an `https://` sourceUrl whose host equals sourceDomain or ends with `.` + sourceDomain. Refuse anything else with `FULCRUM_CORPUS_PROVENANCE_MISMATCH`.
- MUST: Write the documents row, the provenance sources row (`source_kind` `document`, `self_sourced` false), and the passages bound to that source in one transaction, and embed every new passage through the embed role before commit, checking each vector length is 1024. Any failure rolls back the whole manifest.
- MUST: Be idempotent on content_hash. An artifact already present is reused, not re-inserted or re-chunked.
- NEVER: Fetch the network during ingest. The manifest pins bytes captured once by a real HTTP GET when the corpus is authored; record each capture (URL, time, sha256) in the task evidence.
- NEVER: Commit captured text that is not a US federal government work (sec.gov, irs.gov). Those are public domain.
- NEVER: Insert corpus rows with hand-written SQL in tests, set `fulcrum.allow_ledger_reset`, or truncate any table.
- STRICTLY: `writeDocumentCorpus` default behavior stays byte-identical for its existing callers (MCP `store_document`, `etl:vectors`).

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/src/fulcrum/corpus-ingest.ts (NEW)
- packages/platform/src/cli/commands/fulcrum-corpus-ingest.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY — one `fulcrum:corpus-ingest` case, its usage line, and adding the command to the existing `--manifest` flag condition at holo.ts:1216-1218 only)
- packages/platform/src/etl/corpus-write.ts (MODIFY — optional caller-provided provenance source; default behavior unchanged)
- packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json (NEW)
- packages/platform/src/fulcrum/missions/dev-revenue/corpus/*.txt (NEW — captured artifacts)
- packages/platform/tests/fixtures/fulcrum-corpus/unreachable-embed/** (NEW — one captured irs.gov page and its manifest, used only by AC-3 and AC-4)
- packages/platform/tests/integration/fulcrum-corpus-ingest.test.ts (NEW)

**WRITE-PROHIBITED**
- packages/platform/src/fulcrum/binding-*.ts (import only)
- packages/platform/src/db/seed-e2e.ts
- packages/platform/src/db/migrations/**
- packages/platform/src/mission/**
- packages/platform/fleet/** and packages/platform/deploy/fleet/**

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Step 1: gives `rrfHybridSearch` a non-empty corpus whose sources carry ladder domains, so retrieval stops returning `MISSION_RETRIEVE_EMPTY` and admission can classify the evidence.
- Step 2: gives the dossier an https source URL.
- Gate pre-step for the rerun: `bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json`.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): Ingesting the shipped dev-revenue manifest makes the gate goal retrievable from provenance-bearing, embedded corpus rows
- [ ] AC-2: Re-ingesting the same manifest creates nothing
- [ ] AC-3: A manifest that fails integrity or provenance checks writes nothing
- [ ] AC-4: An unreachable embed role commits nothing
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: Ingesting the shipped dev-revenue manifest makes the gate goal retrievable from provenance-bearing, embedded corpus rows [PRIMARY]
  GIVEN: holocron_nonprod reachable, the fleet router on 127.0.0.1:4545 serving the embed role, and the shipped manifest at packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json
  WHEN:  the operator runs `bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json --json`
  THEN:  every artifact has a sources row with its https url, a dev-revenue ladder domain, the manifest retrievedAt, the full normalized_text and a bound content_hash; at least one passages row with a 1024-dim embedding; and hybrid search for the gate goal returns a hit from those sources

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545 embed role
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod FLEET_URL=http://127.0.0.1:4545/v1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-corpus-ingest.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545 embed role
    NEGATIVE_CONTROL: would fail if the ingest reuses writeDocumentCorpus's document-id-salted hash, so the CHECK rejects the row or the stored hash differs from sha256(normalized_text); retrieved_at is set to the ingest time instead of the manifest capture time; passages are left with NULL embeddings for the background backfill job while the command exits 0; source_domain is copied from the manifest without checking it against the URL host
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: shipped_dev_revenue_manifest
        ACTOR:     cli_user
        STEP:      run `bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json --json` as a child process
        STEP:      for each artifact, SELECT url, source_domain, retrieved_at, length(normalized_text), content_hash = encode(sha256(convert_to(normalized_text,'UTF8')),'hex') FROM sources WHERE content_hash = the sha256 of that artifact's normalized text
        STEP:      for each source id, SELECT count(*), min(vector_dims(embedding)), count(*) FILTER (WHERE embedding IS NULL) FROM passages WHERE source_id = that id
        STEP:      call rrfHybridSearch for 'Assess whether usage-based AI support automation can sustain 70% gross margin' against the same database
        MUST_OBSERVE:     exit code 0
        MUST_OBSERVE:     1 sources row per manifest artifact, each url starting `https://`
        MUST_OBSERVE:     every source_domain is one of the 8 dev-revenue ladder domains and matches its URL host
        MUST_OBSERVE:     every retrieved_at equals the manifest retrievedAt for that artifact
        MUST_OBSERVE:     every content_hash check reads true
        MUST_OBSERVE:     every manifest source has at least 1 passages row, min vector_dims = 1024, and 0 NULL embeddings
        MUST_OBSERVE:     at least 1 returned hybrid-search hit belongs to a manifest source
        MUST_NOT_OBSERVE: a sources row for a manifest artifact whose url starts with `holocron://`
        MUST_NOT_OBSERVE: a passages row with a NULL embedding for a manifest source
        MUST_NOT_OBSERVE: 0 hybrid-search hits

AC-2: Re-ingesting the same manifest creates nothing
  GIVEN: AC-1's manifest already ingested
  WHEN:  the same command runs again
  THEN:  it exits 0, reports created=0 and reused equal to the artifact count, and documents, sources and passages counts for the manifest are unchanged

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod FLEET_URL=http://127.0.0.1:4545/v1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-corpus-ingest.test.ts -t 'AC-2'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod
    NEGATIVE_CONTROL: would fail if a second run inserts a duplicate documents row for an artifact already ingested; passages are re-chunked into new ids on every run; the reported counts are printed from constants rather than from the rows written
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: shipped_dev_revenue_manifest
        ACTOR:     cli_user
        STEP:      record documents, sources and passages counts for the manifest content hashes
        STEP:      run the ingest command a second time with --json
        STEP:      record the same counts again
        MUST_OBSERVE:     exit code 0
        MUST_OBSERVE:     the JSON reports `created` = 0 and `reused` = the manifest artifact count
        MUST_OBSERVE:     all three counts are identical before and after
        MUST_NOT_OBSERVE: any count increased
        MUST_NOT_OBSERVE: `created` greater than 0

AC-3: A manifest that fails integrity or provenance checks writes nothing
  GIVEN: temp-dir manifests, each with exactly one defect, whose only not-yet-ingested artifact is the unreachable-embed fixture page
  WHEN:  the operator runs the ingest command on each manifest
  THEN:  each run exits 2 with a named error code and no documents, sources or passages rows change

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod + real filesystem temp manifests
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod FLEET_URL=http://127.0.0.1:4545/v1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-corpus-ingest.test.ts -t 'AC-3'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod + real filesystem temp manifests
    NEGATIVE_CONTROL: would fail if the hash check runs after earlier artifacts are inserted, leaving them behind; a sourceDomain of sec.gov is accepted for a URL whose host is contentfarm.example; an http:// URL or a future retrievedAt is accepted
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: tampered_bytes_manifest
        ACTOR:     cli_user
        STEP:      build a temp manifest listing the unreachable-embed fixture artifact first and a copy of one shipped artifact with one byte changed but its original sha256 declared
        STEP:      record documents, sources and passages counts
        STEP:      run the ingest on the temp manifest with --json
        MUST_OBSERVE:     exit code 2
        MUST_OBSERVE:     errorCode `FULCRUM_IMPORT_FILE_HASH_MISMATCH`
        MUST_OBSERVE:     documents, sources and passages counts unchanged
        MUST_OBSERVE:     0 sources rows with the fixture artifact's content hash
        MUST_NOT_OBSERVE: exit code 0
        MUST_NOT_OBSERVE: a sources row for the fixture artifact
      - START_REF: provenance_mismatch_manifests
        ACTOR:     cli_user
        STEP:      build three single-artifact manifests from the fixture page: sourceDomain `sec.gov` with an `https://contentfarm.example/` sourceUrl; an `http://` sourceUrl; a retrievedAt one day in the future
        STEP:      run the ingest on each with --json
        MUST_OBSERVE:     each run exits 2
        MUST_OBSERVE:     each errorCode is `FULCRUM_CORPUS_PROVENANCE_MISMATCH`
        MUST_OBSERVE:     0 sources rows with the fixture artifact's content hash
        MUST_NOT_OBSERVE: exit code 0 for any manifest
        MUST_NOT_OBSERVE: a sources row whose url host does not end with its source_domain

AC-4: An unreachable embed role commits nothing
  GIVEN: the unreachable-embed fixture manifest (packages/platform/tests/fixtures/fulcrum-corpus/unreachable-embed/manifest.json, one captured irs.gov page no other test ingests) and the embed role pointed at a closed loopback port
  WHEN:  the operator runs `FLEET_URL=http://127.0.0.1:9/v1 bin/holo fulcrum:corpus-ingest --manifest packages/platform/tests/fixtures/fulcrum-corpus/unreachable-embed/manifest.json --json`
  THEN:  the run exits non-zero with ROLE_UNAVAILABLE and writes no documents, sources or passages rows

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-corpus-ingest.test.ts -t 'AC-4'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9
    NEGATIVE_CONTROL: would fail if the ingest commits rows with NULL embeddings and exits 0, deferring embedding; the embed call falls back to a non-loopback or cloud endpoint; the error is reported but the transaction is not rolled back
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: unreachable_embed_manifest
        ACTOR:     cli_user
        STEP:      record documents, sources and passages counts for the fixture artifact's content hash
        STEP:      run the command with FLEET_URL=http://127.0.0.1:9/v1; if the embed client ignores FLEET_URL, point FLEET_MANIFEST_PATH (packages/platform/src/fleet/manifest.ts:45) at a copied manifest whose embed endpoint is 127.0.0.1:9
        STEP:      record the same counts again
        MUST_OBSERVE:     a non-zero exit code
        MUST_OBSERVE:     errorCode `ROLE_UNAVAILABLE`
        MUST_OBSERVE:     0 documents, sources and passages rows for the fixture artifact's content hash
        MUST_NOT_OBSERVE: exit code 0
        MUST_NOT_OBSERVE: a passages row with a NULL embedding created by this run

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: none. External: the corpus-ingest gate pre-step requires web-client FIX-GATE06-5 on main; until it lands, a web-client reset can erase this task's integration-test rows mid-run.
- Blocks: FUL-FIX-006 (needs a corpus; holo.ts merge order), FUL-FIX-022, FUL-PLAT-006, FUL-PLAT-011 (also edits corpus-write.ts)
- Waits for sprint 04: holo.ts — land before sprint-04 FUL-PLAT-024 starts, or rebase after FUL-PLAT-027 merges

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "shipped_dev_revenue_manifest": {
      "description": "packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json (BindingImportManifestSchema v1) with at least 3 sha256-pinned captures of US federal public-record pages, at least 1 on sec.gov, each with an https sourceUrl, each mentioning gross margin together with usage-based pricing, AI agents, or customer-support automation, each captured by a real HTTP GET no more than 30 days before review",
      "seed_method": "cli",
      "records": [
        "manifest schemaVersion 1 with at least 3 artifacts",
        "at least 1 artifact with sourceDomain sec.gov",
        "every artifact sha256 matches its file bytes"
      ]
    },
    "tampered_bytes_manifest": {
      "description": "temp manifest built by the test from the fixture page and one shipped artifact with one byte changed",
      "seed_method": "cli",
      "records": [
        "declared sha256 differs from the tampered file bytes"
      ]
    },
    "provenance_mismatch_manifests": {
      "description": "three single-defect temp manifests built by the test from the fixture page",
      "seed_method": "cli",
      "records": [
        "domain/host mismatch",
        "http:// sourceUrl",
        "future retrievedAt"
      ]
    },
    "unreachable_embed_manifest": {
      "description": "packages/platform/tests/fixtures/fulcrum-corpus/unreachable-embed/manifest.json with one captured irs.gov public-record page that no other test ingests",
      "seed_method": "cli",
      "records": [
        "0 sources rows with the artifact's content hash before and after every test run"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545 embed role",
        "negative_control": {
          "would_fail_if": [
            "the ingest reuses writeDocumentCorpus's document-id-salted hash, so the CHECK rejects the row or the stored hash differs from sha256(normalized_text)",
            "retrieved_at is set to the ingest time instead of the manifest capture time",
            "passages are left with NULL embeddings for the background backfill job while the command exits 0",
            "source_domain is copied from the manifest without checking it against the URL host"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shipped_dev_revenue_manifest",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json --json` as a child process",
                "for each artifact, SELECT url, source_domain, retrieved_at, length(normalized_text), content_hash = encode(sha256(convert_to(normalized_text,'UTF8')),'hex') FROM sources WHERE content_hash = the sha256 of that artifact's normalized text",
                "for each source id, SELECT count(*), min(vector_dims(embedding)), count(*) FILTER (WHERE embedding IS NULL) FROM passages WHERE source_id = that id",
                "call rrfHybridSearch for 'Assess whether usage-based AI support automation can sustain 70% gross margin' against the same database"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "1 sources row per manifest artifact, each url starting `https://`",
                "every source_domain is one of the 8 dev-revenue ladder domains and matches its URL host",
                "every retrieved_at equals the manifest retrievedAt for that artifact",
                "every content_hash check reads true",
                "every manifest source has at least 1 passages row, min vector_dims = 1024, and 0 NULL embeddings",
                "at least 1 returned hybrid-search hit belongs to a manifest source"
              ],
              "must_not_observe": [
                "a sources row for a manifest artifact whose url starts with `holocron://`",
                "a passages row with a NULL embedding for a manifest source",
                "0 hybrid-search hits"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod",
        "negative_control": {
          "would_fail_if": [
            "a second run inserts a duplicate documents row for an artifact already ingested",
            "passages are re-chunked into new ids on every run",
            "the reported counts are printed from constants rather than from the rows written"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shipped_dev_revenue_manifest",
            "action": {
              "actor": "cli_user",
              "steps": [
                "record documents, sources and passages counts for the manifest content hashes",
                "run the ingest command a second time with --json",
                "record the same counts again"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "the JSON reports `created` = 0 and `reused` = the manifest artifact count",
                "all three counts are identical before and after"
              ],
              "must_not_observe": [
                "any count increased",
                "`created` greater than 0"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod + real filesystem temp manifests",
        "negative_control": {
          "would_fail_if": [
            "the hash check runs after earlier artifacts are inserted, leaving them behind",
            "a sourceDomain of sec.gov is accepted for a URL whose host is contentfarm.example",
            "an http:// URL or a future retrievedAt is accepted"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "tampered_bytes_manifest",
            "action": {
              "actor": "cli_user",
              "steps": [
                "build a temp manifest listing the unreachable-embed fixture artifact first and a copy of one shipped artifact with one byte changed but its original sha256 declared",
                "record documents, sources and passages counts",
                "run the ingest on the temp manifest with --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 2",
                "errorCode `FULCRUM_IMPORT_FILE_HASH_MISMATCH`",
                "documents, sources and passages counts unchanged",
                "0 sources rows with the fixture artifact's content hash"
              ],
              "must_not_observe": [
                "exit code 0",
                "a sources row for the fixture artifact"
              ]
            }
          },
          {
            "start_ref": "provenance_mismatch_manifests",
            "action": {
              "actor": "cli_user",
              "steps": [
                "build three single-artifact manifests from the fixture page: sourceDomain `sec.gov` with an `https://contentfarm.example/` sourceUrl; an `http://` sourceUrl; a retrievedAt one day in the future",
                "run the ingest on each with --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "each run exits 2",
                "each errorCode is `FULCRUM_CORPUS_PROVENANCE_MISMATCH`",
                "0 sources rows with the fixture artifact's content hash"
              ],
              "must_not_observe": [
                "exit code 0 for any manifest",
                "a sources row whose url host does not end with its source_domain"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9",
        "negative_control": {
          "would_fail_if": [
            "the ingest commits rows with NULL embeddings and exits 0, deferring embedding",
            "the embed call falls back to a non-loopback or cloud endpoint",
            "the error is reported but the transaction is not rolled back"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unreachable_embed_manifest",
            "action": {
              "actor": "cli_user",
              "steps": [
                "record documents, sources and passages counts for the fixture artifact's content hash",
                "run the command with FLEET_URL=http://127.0.0.1:9/v1; if the embed client ignores FLEET_URL, point FLEET_MANIFEST_PATH (packages/platform/src/fleet/manifest.ts:45) at a copied manifest whose embed endpoint is 127.0.0.1:9",
                "record the same counts again"
              ]
            },
            "end_state": {
              "must_observe": [
                "a non-zero exit code",
                "errorCode `ROLE_UNAVAILABLE`",
                "0 documents, sources and passages rows for the fixture artifact's content hash"
              ],
              "must_not_observe": [
                "exit code 0",
                "a passages row with a NULL embedding created by this run"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
