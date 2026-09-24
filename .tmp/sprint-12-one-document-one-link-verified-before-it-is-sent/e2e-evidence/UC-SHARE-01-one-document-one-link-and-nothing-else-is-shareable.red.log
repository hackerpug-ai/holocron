@@RUN-FLOW flow=UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable sprint=sprint-12-one-document-one-link-verified-before-it-is-sent expect=red cmd_sha=ab93c1b4a31db1a30420ca676b1767eb2ff4c51b2c82eaa3c65350991e1a159f head=4615f3e0188e7fe5a42a00fa883bae344974db30+dirty at=2026-09-24T14:57:29Z@@
+ E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts --project=chromium --grep "UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable"

Running 1 test using 1 worker

(node:51010) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✘  1 [chromium] › e2e/sprint-12/one-link-and-nothing-else.spec.ts:209:1 › UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable (2.1s)


  1) [chromium] › e2e/sprint-12/one-link-and-nothing-else.spec.ts:209:1 › UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable 

    Error: a route census threw

    expect(received).toBe(expected) // Object.is equality

    Expected: ""
    Received: "/library?q=inference: page.evaluate: Error: no [data-share-surface] rendered on /library - a page that failed to load must never read as a clean page (fail-closed)
        at collectShareAffordanceCensus (eval at evaluate (:311:30), <anonymous>:5:11)
        at UtilityScript.evaluate (<anonymous>:313:16)
        at UtilityScript.<anonymous> (<anonymous>:1:44) || /chats: page.evaluate: Error: no [data-share-surface] rendered on /chats - a page that failed to load must never read as a clean page (fail-closed)
        at collectShareAffordanceCensus (eval at evaluate (:311:30), <anonymous>:5:11)
        at UtilityScript.evaluate (<anonymous>:313:16)
        at UtilityScript.<anonymous> (<anonymous>:1:44)"

      351 |       .map((sweep) => `${sweep.route}: ${sweep.error}`)
      352 |       .join(" || ");
    > 353 |     expect.soft(sweepErrors, "a route census threw").toBe("");
          |                                                      ^
      354 |     expect.soft(sweeps).toHaveLength(6);
      355 |     expect.soft(vacuous, "vacuous routes").toBe(0);
      356 |     expect.soft(kindSet).toEqual(["document-row", "document-view"]);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:353:54

    Error: vacuous routes

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: 2

      353 |     expect.soft(sweepErrors, "a route census threw").toBe("");
      354 |     expect.soft(sweeps).toHaveLength(6);
    > 355 |     expect.soft(vacuous, "vacuous routes").toBe(0);
          |                                            ^
      356 |     expect.soft(kindSet).toEqual(["document-row", "document-view"]);
      357 |     expect.soft(library.census?.affordances ?? 0).toBeGreaterThan(0);
      358 |     expect.soft(documentView.census?.affordances ?? 0).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:355:44

    Error: chats census returned

    expect(received).not.toBeNull()

    Received: null

      357 |     expect.soft(library.census?.affordances ?? 0).toBeGreaterThan(0);
      358 |     expect.soft(documentView.census?.affordances ?? 0).toBeGreaterThan(0);
    > 359 |     expect.soft(chats.census, "chats census returned").not.toBeNull();
          |                                                            ^
      360 |     expect.soft(chats.census?.affordances).toBe(0);
      361 |     expect
      362 |       .soft(chats.census?.perKind, "conversation kind rendered on /chats")
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:359:60

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: undefined

      358 |     expect.soft(documentView.census?.affordances ?? 0).toBeGreaterThan(0);
      359 |     expect.soft(chats.census, "chats census returned").not.toBeNull();
    > 360 |     expect.soft(chats.census?.affordances).toBe(0);
          |                                            ^
      361 |     expect
      362 |       .soft(chats.census?.perKind, "conversation kind rendered on /chats")
      363 |       .toHaveProperty("conversation", 0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:360:44

    Error: expect(received).toHaveProperty(path, value)

    Matcher error: received value must not be null nor undefined

    Received has value: undefined

      361 |     expect
      362 |       .soft(chats.census?.perKind, "conversation kind rendered on /chats")
    > 363 |       .toHaveProperty("conversation", 0);
          |        ^
      364 |     for (const sweep of [sharedFilter, category]) {
      365 |       expect.soft(sweep.census, `${sweep.route} census`).not.toBeNull();
      366 |       expect
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:363:8

    Error: /library?q=inference census

    expect(received).not.toBeNull()

    Received: null

      368 |         .toEqual(["document-row"]);
      369 |     }
    > 370 |     expect.soft(search.census, `${search.route} census`).not.toBeNull();
          |                                                              ^
      371 |     expect
      372 |       .soft(
      373 |         (search.census?.kinds ?? []).every((kind) => kind === "document-row"),
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:370:62

    Error: conversation

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: null

      376 |       .toBe(true);
      377 |     for (const kind of FORBIDDEN_KINDS) {
    > 378 |       expect.soft(kindCount(sweeps, kind), kind).toBe(0);
          |                                                  ^
      379 |     }
      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:378:50

    Error: collection

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: null

      376 |       .toBe(true);
      377 |     for (const kind of FORBIDDEN_KINDS) {
    > 378 |       expect.soft(kindCount(sweeps, kind), kind).toBe(0);
          |                                                  ^
      379 |     }
      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:378:50

    Error: search-result-set

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: null

      376 |       .toBe(true);
      377 |     for (const kind of FORBIDDEN_KINDS) {
    > 378 |       expect.soft(kindCount(sweeps, kind), kind).toBe(0);
          |                                                  ^
      379 |     }
      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:378:50

    Error: filter-view

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: null

      376 |       .toBe(true);
      377 |     for (const kind of FORBIDDEN_KINDS) {
    > 378 |       expect.soft(kindCount(sweeps, kind), kind).toBe(0);
          |                                                  ^
      379 |     }
      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:378:50

    Error: research-card

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: null

      376 |       .toBe(true);
      377 |     for (const kind of FORBIDDEN_KINDS) {
    > 378 |       expect.soft(kindCount(sweeps, kind), kind).toBe(0);
          |                                                  ^
      379 |     }
      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:378:50

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: "\"surface_kinds_with_share_affordances\": 2, \"kinds\": [\"document-row\", \"document-view\"], \"routes_swept\": 6, \"affordances_on_chats\": 0, \"vacuous_routes\": 0"
    Received: "\"surface_kinds_with_share_affordances\": 2, \"kinds\": [\"document-row\", \"document-view\"], \"routes_swept\": 6, \"affordances_on_chats\": missing, \"vacuous_routes\": 2"

      380 |     expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
      381 |     expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
    > 382 |     expect.soft(lines[0]).toBe(PIN_E1);
          |                           ^
      383 |
      384 |     expect
      385 |       .soft(png.byteLength, "chats screenshot bytes")
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:382:27

    Error: expect(received).toBe(expected) // Object.is equality

    Expected: "\"conversation\": 0, \"collection\": 0, \"search-result-set\": 0, \"filter-view\": 0, \"research-card\": 0"
    Received: "\"conversation\": missing, \"collection\": missing, \"search-result-set\": missing, \"filter-view\": missing, \"research-card\": missing"

      395 |     expect.soft(chatsText).not.toContain("Open");
      396 |     expect.soft(chatsText).not.toContain("https://docs.holocrnlib.com/d/");
    > 397 |     expect.soft(lines[1]).toBe(PIN_E2);
          |                           ^
      398 |
      399 |     expect.soft(first.status, first.raw.slice(0, 400)).toBe(200);
      400 |     expect.soft(second.status, second.raw.slice(0, 400)).toBe(200);
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts:397:27

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-one-link-and-not-5eb3c-d-nothing-else-is-shareable-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-one-link-and-not-5eb3c-d-nothing-else-is-shareable-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-one-link-and-not-5eb3c-d-nothing-else-is-shareable-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-12/one-link-and-nothing-else.spec.ts:209:1 › UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-003/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts --project=chromium --grep UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable
@@GATE-EXIT=1@@
