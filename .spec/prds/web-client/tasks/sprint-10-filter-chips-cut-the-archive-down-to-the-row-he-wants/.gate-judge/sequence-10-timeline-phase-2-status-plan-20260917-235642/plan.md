# Plan — An operator clicking the deep-research category chip on /library narrows the archive to exactly the set Postgres reports (1 row, `E2E Document 2 (deep-research)`); chips combine with a query server-side (35 -> `20 documents` -> `7 documents`), everything clears in exactly one click to the bare /library URL with `50 of 200 documents`, the device refuses unknown filter keys, and both sprint-09 locked flows still pass on the changed search world before the full-seed hold reports `documents=19 document_assets=6`.

- Surface: web · driver `browser-driver` · base URL `http://127.0.0.1:8788` · environment disposable
- Budget: 60 actions, 3 attempts per step

## Preconditions

| id | kind | how | source |
|---|---|---|---|
| P1 | app_running — operator web worker at http://127.0.0.1:8788 | `pnpm e2e:web --no-playwright --hold` → ready `http://127.0.0.1:8788` |  |
| P2 | app_running — origin/health at http://127.0.0.1:14112/health | `pnpm e2e:web --no-playwright --hold` → ready `http://127.0.0.1:14112/health` |  |
| P3 | app_running — local LLM fleet router (embed role) at http://127.0.0.1:4545 | `fleet-start` → ready `http://127.0.0.1:4545/v1/models` |  |
| P4 | data — 200-document search world in private db holocron_test_s10_gate | UI steps: established for real by step S3 (E2E_SEED_MODE=search hold re-run from scratch) |  |
| P5 | auth — operator account operator@holocron.local / holocron-e2e-operator | UI steps: performed by step S15 on the real /sign-in page |  |

## Steps

- [ ] 1. Wait for `` — exit code 0; a JSON body listing at least one model whose id contains `embed`
      (blocking · risk safe)
- [ ] 2. Wait for `` — the last line printed is `holocron_test_s10_gate`; three `<name> exists` lines come first
      (blocking · risk destructive)
- [ ] 3. Wait for `` — e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6); e2e-web: services ready — origin http://127.0.0.1:14112; worker http://127.0.0.1:8788; e2e-web: holding
      (blocking · risk destructive)
- [ ] 4. Wait for `` — exactly `104|68|35|26|174|1`
      (blocking · risk safe)
- [ ] 5. Wait for `` — exactly `deep,quick,web|archived,draft,published`
      (blocking · risk safe)
- [ ] 6. Wait for `` — "totalCount":1
      (blocking · risk safe)
- [ ] 7. Wait for `` — exactly one line, `"totalCount":174`
      (blocking · risk safe)
- [ ] 8. Wait for `` — exactly one line, `"totalResults":7`
      (blocking · risk safe)
- [ ] 9. Wait for `` — exactly two lines, `"isError":true` and then `Unrecognized key: \"shareState\" at filters`
      (blocking · risk safe)
- [ ] 10. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
      (blocking · risk safe)
- [ ] 11. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
      (blocking · risk safe)
- [ ] 12. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
      (blocking · risk safe)
- [ ] 13. Wait for `` — exit code 0; a summary line reading `0 fail`
      (blocking · risk safe)
- [ ] 14. Wait for `` — exit code 0; a summary line reading `0 fail`
      (blocking · risk safe)
- [ ] 15. Open `http://127.0.0.1:8788/sign-in` — the count beside the search box reads `50 of 200 documents`; 50 rows are listed; four groups in this order: Category, Research type, Status, Share state; the Category group includes a `deep-research` chip, and its chips wrap onto more than one line inside the chip bar; the page has no horizontal scrollbar
      (selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 16. Click `text=deep-research` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=deep-research`; the count reads `1 document`; exactly one row is listed, titled `E2E Document 2 (deep-research)`
      (fallback `css=[href*='category=deep-research']` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 17. Click `text=research` on `/library` — `50 of 104 documents` at URL `http://127.0.0.1:8788/library?category=research`; `50 of 68 documents` at URL `…?category=research&type=deep`; `35 documents` at URL `…?category=research&type=deep&status=published`; 35 rows listed at the end
      (fallback `css=[href*='category=research']` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 18. Enter `latency` into `css=input[type=search]` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`; the `research`, `deep`, and `Published` chips are still pressed; the count reads `20 documents`
      (fallback `css=input[name=q]` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 19. Click `text=Shared` on `/library` — the address bar ends with `&q=latency&share=shared`; the count reads `7 documents`; 7 rows are listed; no row contains the text `undefined`
      (fallback `css=[href*='share=shared']` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 20. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; the search box is empty, no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
      (fallback `role=button[name="Clear filters"]` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 21. Open `http://127.0.0.1:8788/library?category=deep-research&share=unshared` — the `deep-research` and `Unshared` chips are pressed; the count reads `0 documents`; no rows are listed; the results panel shows the heading `No matches`; the line `Nothing matches these filters.`; a `Clear filters` button
      (selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 22. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
      (fallback `role=button[name="Clear filters"]` · selector INFERRED (not found in code) · blocking · risk safe)
- [ ] 23. Wait for `` — exit code 0; the summary line reads `1 passed`
      (blocking · risk safe)
- [ ] 24. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 25. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 26. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 27. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 28. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 29. Wait for `` — exit code 0; the summary line reads `1 passed`
      (blocking · risk safe)
- [ ] 30. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 31. Wait for `` — Expected: `1`.
      (blocking · risk safe)
- [ ] 32. Wait for `` — Expected: `present`.
      (blocking · risk safe)
- [ ] 33. Wait for `` — exit code 0; the summary line reads `1 passed`
      (blocking · risk safe)
- [ ] 34. Wait for `` — exit code 0; the summary line reads `1 passed`
      (blocking · risk safe)
- [ ] 35. Wait for `` — e2e-web: exit 130 — received SIGINT while holding; e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6); e2e-web: services ready; e2e-web: holding
      (blocking · risk destructive)
- [ ] 36. Wait for `` — exit code 0; the summary line reads `1 passed`; The default Library still renders its 19 rows through the filter-aware list path
      (blocking · risk safe)

## Completion

- must observe: the deep-research chip narrows the library to `1 document` titled `E2E Document 2 (deep-research)`
- must observe: the combined chip chain counts read `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`
- must observe: everything clears in exactly 1 interaction to `http://127.0.0.1:8788/library` with `50 of 200 documents`
- must observe: the device refuses an unknown filter key by name (`Unrecognized key`)
- must observe: both sprint-09 locked flows re-pass with `1 passed`
- must observe: the full-seed hold reports `documents=19 document_assets=6` and the default Library renders 19 rows
- must NOT observe: a public document leaked into the Unshared list (`"isPublic":true`)
- must NOT observe: the text `undefined` in any listed row
- must NOT observe: a zero-state clear that keeps `q=latency` or leaves any chip pressed
- would fail if: pressing a chip changes the URL but not what is queried (the RED behavior the brief records)
- would fail if: the device silently drops researchType and isPublic so totalResults reads 20 instead of 7
- would fail if: clear filters keeps the query q
- would fail if: totalCount is missing from the device answer so no count can render
- would fail if: an unknown filter key is accepted silently instead of refused by name

## Gate preview

- destructive steps: S2, S3, S35
- manual preconditions: none
- preflight pauses for a human when either list is non-empty (unless --go / --shared), or when --review is set
