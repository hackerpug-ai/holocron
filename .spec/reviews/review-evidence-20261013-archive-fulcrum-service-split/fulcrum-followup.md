# Independent reviewer follow-up after initial report save

The initial report `raw-fulcrum.md` was saved before sharing findings. This follow-up records the owner's new clarification and a source self-check. No other reviewer report was read.

## Owner clarification

Read `user-requirements.md` again after the parent delivered the owner's selection: “Keep useful research; make deep research the standard workflow.” Autonomous and scheduled useful research are retained. FUL-002 and FUL-003 remain relevant. Their proposed repair is preserving useful research through the new service and making deep research the standard workflow; it is not request-only execution or automatic deletion of all non-request paths.

## FUL-004 correction and withdrawal

Withdraw FUL-004 as a supported actionable finding. The initial report conflated two nearby search functions: the mission runtime calls `rrfHybridSearch` (`packages/platform/src/mission/runtime.ts:908`), whose final join is `sources` (`packages/platform/src/search/rrf.ts:209`). The `documents` join at `rrf.ts:480` belongs to the distinct `rrfHybridDocumentSearch` starting at `:264`. That was not the traced mission call. Existing publication/dossier paths do read documents, but the candidate explicitly requires new local artifacts/outbox plus a real survivor-only gate and reusable-ingestion extraction. Those planned changes mean a current direct documents read alone does not establish an unhandled survivor defect.

The parent should disposition FUL-004 as refuted by this counterevidence and not include its alleged runtime→documents dependency or recommend a separate change on that basis. Keep the observed source dependencies as inputs to the workflow inventory (FUL-003), not as an independent gap proved by the flawed trace.

AC adjustment: UC-HIVE-01-AC-1 remains PARTIAL solely for FUL-006's acceptance prerequisite conflict, not FUL-004. U-2 remains PARTIAL for FUL-002. The local survivor/extraction contract itself has an adequate planned failure gate; implementation remains unverified.

## FUL-006 scope clarification

The strongest FUL-006 evidence is the universal prerequisite in `11-technical-requirements/11-e2e-testing.md:60-62` versus Sprint 03→11→13 dependencies. Retain that exact acceptance-cycle finding. Treat the additional Sprint 02 “working” tool observation as a planning concern with an alternative reading: the new contract deliberately returns a queued acknowledgment before a hive is online. A queue acknowledgment by itself is not a separate demonstrated violation of UC-RETR-02. Set UC-RETR-02-AC-1 and UC-RSCH-01-AC-1 to PASS as bounded planning contracts, with runtime and the known chat-ownership prerequisite still pending. Do not use this auxiliary observation as a separate defect.

## Effective result

Five actionable findings: FUL-001 HIGH, FUL-002 HIGH, FUL-003 HIGH, FUL-005 MEDIUM, FUL-006 HIGH. One withdrawn/refuted finding: FUL-004. All 35 ACs remain accounted for with the adjustments above. No runtime acceptance was executed.
