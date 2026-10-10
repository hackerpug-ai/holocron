# Sprint 14 Gate Checklist (44 steps)

**Gate:** An operator unsharing a document from its Library row is told at that moment that its public link stops working within 60 seconds, a stated bound its previously-working public URL keeps by serving the withdrawn page inside it.

**Land gate:** UNBLOCKED (commit 38f1c88df) — verify entries: typecheck, lint, boundaries; test entries: unit

## Local steps (1-34)

- [ ] **S1**: Open two terminals. In BOTH, run `cd /Users/justinrich/Projects/holocron && unset HOLO_KEY_WEB HOLO_KEY_MCP E2E_ORIGIN_M... → no output from lsof on 8788, 14112, 55414
- [ ] **S2**: In terminal 2, create and start THIS gate's private Postgres 18 cluster on port 55414 with one private database: `mkdir ... → last line: holocron_test_s14_gate:55414
- [ ] **S3**: In terminal 2, confirm the local inference fleet is up, because the 200-document world embeds every passage at seed time... → qwen3-embedding
- [ ] **S4**: In terminal 2, apply the operator sign-in tables to this checkout's local D1 once: `(cd packages/web && npx wrangler d1 ... → exit 0; 0001_auth_tables.sql or No migrations to apply
- [ ] **S5**: Run this now, before the stack is held in step 7: it needs only the cluster, and it never touches `holocron_test_s14_gat... → exit 0; Test Files  1 passed (1)
- [ ] **S6**: In terminal 2, read what the lane saw: `jq -c . .tmp/PLAT14-001/permanent-revocation.json`. Expected exactly one line: `... → one JSON line with subject=...b00000000007, unshare.isPublic=false, row_after_unshare=f|NULL, withdrawn_article=404, withdrawn_assets=[404,404,404], reshare_token_shape=mcp-uuid, reshare_token_differs=true, reshare_article=200, reshare_assets=[200,200,200], reshare_asset_bytes_equal=true, private_rows_with_token=0, rows_holding_lane_tokens=1
- [ ] **S7**: In terminal 1, bring up and HOLD the stack on the 200-document world: `E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:we... → e2e-web: seed gate passed in <s> (documents=200 document_assets=6); e2e-web: services ready; e2e-web: holding
- [ ] **S8**: In terminal 2, read the world and the one document this gate may revoke: `"$PG18/psql" "$DATABASE_URL" -Atc "select coun... → 200|26|174; f|NULL; 19|7
- [ ] **S9**: In terminal 2, first prove the sprint-14 lane stays out of every default collection: `pnpm --filter @holocron/web exec p... → 0 (sprint-14/ not in default collection); 1 passed (self-check)
- [ ] **S10**: In terminal 2, run the revocation-bound lane against the held R5 world: `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_U... → 5 pass; 0 fail
- [ ] **S11**: In terminal 2, check for yourself that the number the app states is the number the Worker serves: `B=http://127.0.0.1:87... → sign-in 200; token mcp-<uuid>; {"documentId":"...b000000000c8","isPublic":false,"revocationSlaSeconds":60}
- [ ] **S12**: In terminal 2, with document 200 back at `f|NULL` after step 11, re-run sprint 13's locked edge flow UNMODIFIED on this ... → 1 passed
- [ ] **S13**: In terminal 2, re-run sprint 13's share-invalidation lane UNMODIFIED on the same world, because BFF14-002 rewrites the o... → 2 passed
- [ ] **S14**: In terminal 2, run the core locked flow: `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http:... → 1 passed
- [ ] **S15**: In terminal 2, read the core flow's first record: `sed -n '1p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-boun... → record 1 matches expected JSON
- [ ] **S16**: Read the second record: `sed -n '2p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/UC-SHARE-03... → record 2 matches expected JSON
- [ ] **S17**: Read the third record: `sed -n '3p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/UC-SHARE-03-... → record 3 matches expected JSON
- [ ] **S18**: Read the fourth record: `sed -n '4p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/UC-SHARE-03... → record 4 matches expected JSON
- [ ] **S19**: Read the last record and confirm the world: `sed -n '5p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-... → record 5 matches expected JSON; world end 26|174
- [ ] **S20**: In terminal 2, run the second locked flow: `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=htt... → 1 passed
- [ ] **S21**: Read its first two records: `sed -n '1,2p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/UC-SH... → records match expected JSON
- [ ] **S22**: Read the rest: `sed -n '3,5p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/UC-SHARE-03-the-re... → records match expected JSON
- [ ] **S23**: Now see it yourself on the held world. In terminal 2 run `"$PG18/psql" "$DATABASE_URL" -Atc "select title, is_public, co... → operator sees statement on held world
- [ ] **S24**: Read the statement where the row leaves. Continue from the previous step, with document 200 public again. Go to `http://... → operator sees statement in audit view
- [ ] **S25**: In terminal 2, run the journey: `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0... → 1 passed
- [ ] **S26**: Read legs 1 to 3 and count the chip cell yourself: `sed -n '1,3p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-b... → legs 1-3 match expected
- [ ] **S27**: Read legs 4 to 6: `sed -n '4,6p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/journeys-j-audi... → legs 4-6 match expected
- [ ] **S28**: Read legs 7 to 9: `sed -n '7,9p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/journeys-j-audi... → legs 7-9 match expected
- [ ] **S29**: Confirm every lane above left the world as seeded: `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_... → world seeded: 200|26|174
- [ ] **S30**: Switch to an origin this gate starts itself, so it can be stopped mid-run. This is sprint 08's external-origin recipe: t... → origin stopped by PID
- [ ] **S31**: In terminal 2, run the refusal lane: `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://12... → 2 passed
- [ ] **S32**: In terminal 2, read the refusal records and the row: `sed -n '1,3p' ".tmp/sprint-14-revocation-is-one-click-and-a-stated... → refusal records match expected
- [ ] **S33**: Read the refused unshare. Use the external-origin hold from step 30 (origin started by hand on 14112, pid in /tmp/s14-or... → refusal toast observed
- [ ] **S34**: Tear the local world down. In terminal 1 press Ctrl-D and wait for exit code 0. In terminal 2 run `kill $(cat /tmp/s14-o... → local world torn down

## Production steps (35-42)

- [ ] **S35**: Record the rollback target BEFORE deploying. In a plain shell on this Mac run `cd /Users/justinrich/Projects/holocron/pa... → previousWorkerVersionId recorded from live list
- [ ] **S36**: Deploy the tree with every sprint-14 product task merged. Run `cd /Users/justinrich/Projects/holocron/packages/web && pn... → exit 0; new Current Version ID; deploy.json has 3 keys
- [ ] **S37**: Run the credential-free verifier cases against the literal zone, including the new one. From `/Users/justinrich/Projects... → 8 PASS lines; wrangler secret list: 4 names
- [ ] **S38**: BEFORE the real-zone lane, on this Mac with no local stack, make sure the production canary exists exactly once: `node p... → canary created exactly once
- [ ] **S39**: Still BEFORE the real-zone lane, read the canary's state two ways: `node packages/web/scripts/revocation-canary.mjs stat... → canary status: isPublic=false, link=null
- [ ] **S40**: Prove the real-zone lane refuses to touch production without its flag. From `/Users/justinrich/Projects/holocron` run `e... → count >= 1 (lane refuses without flag)
- [ ] **S41**: Measure the 60-second bound on the REAL zone (T-SHARE-012). Needs your tailnet up, `ssh holocron` and `ssh inference1` a... → 1 pass; 0 fail; perVantage all firstWithdrawnS <= 60
- [ ] **S42**: AFTER the real-zone lane (EDGE14-002) has finished, prove that unsharing an already-unshared document is a no-op on the ... → canary unshare no-op; status: isPublic=false; 0|1 (no dormant tokens)

## Operator-only steps (43-44)

- [ ] **S43** (PERSON-ONLY): PERSON-ONLY, and it writes to your real archive, reversibly. It uses the canary from step 38, never a document anyone wa... → PERSON-ONLY: canary row share/unshare observed
- [ ] **S44** (PERSON-ONLY): First contact — on your own Mac as it is. Open Google Chrome in your everyday profile (not a private window, and none of... → first contact: pre-action statement observed

## Notes

- Steps 1-34 run locally (terminal 2). Step 7 holds the stack (terminal 1).
- Steps 35-42 run against production (docs.holocrnlib.com + real-zone canary).
- Steps 43-44 are PERSON-ONLY (operator's own Chrome + archive).
- The sprint-14 deliverables (packages/web/e2e/sprint-14/) must be built first — dispatch mission mis-web-client-sprint-14-revocation-v3.
- Per VERIFY-01: the operator drives all steps; agents prepare, inspect, and record only.
