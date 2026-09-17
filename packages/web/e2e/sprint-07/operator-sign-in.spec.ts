import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

/**
 * SHELL07-007 — the sprint gate's ONE observable (gate step 2): the operator
 * signs in ONCE through the real form and owns the cockpit for the session.
 *
 * One locked flow, one test:
 * `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
 *
 *   - AC-1: a 0-cookie browser signs in through the real form
 *     (data-testid `sign-in-form`) with the seeded operator credential, the
 *     post-sign-in route is `/chats` (the routing contract's apex redirect),
 *     the browser carries the 2 better-auth cookies the server Set-Cookied
 *     through the form submit, six chats/library destination switches via the
 *     persistent navigation produce zero `/sign-in` visits and zero 401s, and
 *     three hard reloads (chats, library, a document route) all stay
 *     authenticated. `/library` then lists the SEEDED archive in full — all
 *     19 seeded titles present, the rendered count within the list limit
 *     (FIX-S09-SUITE-1: never global exclusivity on the shared holocron_nonprod
 *     database, where an ambient mid-suite insert is real data, not a bug) —
 *     the row test id (`data-testid="library-row"`) and the data behind the
 *     rows land with SHELL07-010 (wave D); until then the library leg is this
 *     flow's designed RED, by that task's own RED contract.
 *   - AC-2: the shell's sign-out affordance hits the REAL
 *     POST /api/auth/sign-out (both cookies epoch-expired on the wire, D1
 *     session row deleted server-side — the curl replay proof is gate step 6,
 *     SHELL07-001 AC-3's), lands on `/sign-in`, a `/chats` revisit is
 *     redirected, and a signed-out deep link `/library/<seeded documentId>`
 *     round-trips its exact path through `/sign-in?callbackURL=…` and a real
 *     sign-in back onto the deep-linked route itself.
 *
 * DECLARED DEVIATIONS (locked in the flow desc, never silent): the archive
 * oracle asserts the seed's 19 documents in full presence, never an exact
 * global count (the seed writes 19; the roadmap's 17 was the category count;
 * FIX-S09-SUITE-1 made the count shared-DB-honest), and AC-2's
 * destination-STATE observables (the Chats draft
 * `pricing tiers question`, the `infrastructure` chip) are NOT asserted — no
 * state container exists yet; Sprint 08 supersedes and asserts them.
 *
 * Stack protocol (no webServer block — see playwright.config.ts): the
 * managed harness (`pnpm e2e:web --hold`) boots the built Worker on
 * E2E_BASE_URL with the real Hono origin and the seeded archive behind it,
 * and bootstraps the operator credential through BetterAuth's real sign-up
 * endpoint (exported to this lane as E2E_OPERATOR_EMAIL /
 * E2E_OPERATOR_PASSWORD — the harness literals are the fallback so the gate's
 * bare terminal invocation works unchanged). This spec reads the base URL
 * from the environment, never assigns it. Nothing is intercepted, stubbed,
 * or replayed: no addCookies, no route interception, no storageState — the
 * session cookie arrives ONLY through the real form submit and BetterAuth's
 * own Set-Cookie, and sign-out is the real POST before any routing.
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/**
 * The seeded operator (harness Gate 6b bootstraps it through the real
 * sign-up endpoint; the harness exports the credential to this lane, with
 * the same run-scoped local-dev literals as the committed fallback).
 */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/**
 * The seeded document id behind the hard-reload and deep-link legs — a
 * literal mirror of `packages/platform/src/db/seed-e2e.ts`'s exported
 * constant (the auth-gate lane's precedent: never a cross-package import of
 * platform sources).
 */
const SEEDED_DOCUMENT_ID = "00000000-0000-4000-8000-b00000000013";

/** The title the library leg asserts among the seeded rows (documents 12 and 18). */
const SEEDED_TITLE = "Edge Inference Cost Curves";

/**
 * FIX-S09-SUITE-1 — the 17 category literals the seed cycles through
 * documents 1-17. A literal mirror of seed-e2e.ts's E2E_DOCUMENT_CATEGORIES
 * (the SEEDED_DOCUMENT_ID precedent: never a cross-package import of
 * platform sources), so the library oracle derives the seeded titles through
 * the SAME formula the seed writes them with.
 */
const SEEDED_CATEGORIES = [
  "research",
  "deep-research",
  "business",
  "technical-analysis",
  "patterns",
  "general",
  "academic",
  "factual",
  "platforms",
  "libraries",
  "competitive-analysis",
  "ai-roi",
  "cli",
  "framework",
  "service",
  "database",
  "tool",
] as const;

/** The locked-scenario title overrides (seed documents 11 and 12). */
const SEEDED_TITLE_OVERRIDES: Readonly<Record<number, string>> = {
  11: "Usage-based billing rollout",
  12: "Edge Inference Cost Curves",
};

/**
 * All 19 seeded document titles, derived exactly as the seed derives them:
 * the 17 category-cycled loop rows (overrides at 11/12) plus the explicit
 * long-form document 18 and revocable document 19 seeded outside the loop.
 * Documents 12 and 18 deliberately share SEEDED_TITLE.
 */
const SEEDED_TITLES: readonly string[] = [
  ...SEEDED_CATEGORIES.map(
    (category, index) =>
      SEEDED_TITLE_OVERRIDES[index + 1] ??
      `E2E Document ${index + 1} (${category})`,
  ),
  "Edge Inference Cost Curves", // document 18 (explicit long-form)
  "E2E Document 19 (general)", // document 19 (explicit revocable)
];

/** The seeded document count the library oracle asserts in full presence. */
const SEEDED_DOCUMENT_COUNT = 19;

/** The library list's request limit (web's LIBRARY_LIST_INPUT literal). */
const LIBRARY_LIST_LIMIT = 50;

/** The stub sign-in error copy — must never render once the wiring is real. */
const STUB_ERROR_COPY = "Your holocron is unreachable right now";

/** The stub library's empty-state copy — must never render with 19 rows. */
const EMPTY_ARCHIVE_COPY = "The archive is empty";

/** Absolute repo root (packages/web/e2e/sprint-07 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared evidence directory (human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-07-the-operator-signs-in-once-and-reaches-his-own-library",
  "e2e-evidence",
);

/** The locked flow's declared artifact path (human-flows.json). */
const FLOW_ARTIFACT_PATH = path.join(
  EVIDENCE_DIR,
  "UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.json",
);

/**
 * The accumulating flow record. Evidence first, verdict second: flush() is
 * called at each group's end (and before the library assertions), so a red
 * leg still reports what the run actually observed.
 */
const record: Record<string, unknown> = {
  flow: "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload",
  baseUrl: BASE_URL,
  operatorEmail: OPERATOR_EMAIL,
  seededDocumentId: SEEDED_DOCUMENT_ID,
};

function flush() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  record.recordedAt = new Date().toISOString();
  writeFileSync(FLOW_ARTIFACT_PATH, `${JSON.stringify(record, null, 2)}\n`);
}

/** The locked flow's required screenshot evidence, beside the artifact. */
async function captureEvidence(page: Page, name: string) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(
      EVIDENCE_DIR,
      `UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.${name}.png`,
    ),
    fullPage: true,
  });
}

test("UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);

  // ── The 0-cookie precondition, asserted, never assumed ──────────────────
  expect(
    (await context.cookies()).length,
    "the browser context starts with 0 cookies (the session must be earned through the form)",
  ).toBe(0);

  // Every response's status is observed, and every navigation to /sign-in is
  // counted — the locked negatives (0 401s, 0 sign-in visits) are read from
  // these, never assumed from a green path.
  const unauthorizedResponses: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 401) unauthorizedResponses.push(response.url());
  });
  const signInVisits: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) {
      const { pathname } = new URL(frame.url());
      if (pathname === "/sign-in") signInVisits.push(frame.url());
    }
  });

  // ── AC-1 case 1 — the real form sign-in from the 0-cookie context ──────
  await test.step("the real form sign-in lands on /chats with 2 server-set cookies", async () => {
    await page.goto("/sign-in");

    await expect(
      page.locator('[data-testid="sign-in-form"]'),
      "sign-in form is the governed product target",
    ).toBeVisible();
    const form = page.getByTestId("sign-in-form");
    await expect(
      form,
      "the sign-in form carries data-testid=sign-in-form",
    ).toBeVisible();
    await form.getByLabel("Email").fill(OPERATOR_EMAIL);
    await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();

    await page.waitForURL((url) => url.pathname === "/chats");

    const betterAuthCookies = (await context.cookies()).filter((cookie) =>
      cookie.name.includes("better-auth"),
    );
    const signInRecord = {
      postSignInPath: new URL(page.url()).pathname,
      betterAuthCookies: betterAuthCookies.map((cookie) => cookie.name).sort(),
      stubErrorCopyRendered:
        (await page.getByText(STUB_ERROR_COPY).count()) > 0,
    };
    record.signIn = signInRecord;
    flush();

    expect(
      signInRecord.betterAuthCookies,
      "the browser carries the 2 better-auth cookies the server set through the form submit",
    ).toEqual(["better-auth.session_data", "better-auth.session_token"]);
    expect(
      signInRecord.stubErrorCopyRendered,
      "the stub backend-unreachable copy never renders",
    ).toBe(false);
    await expect(
      page.getByTestId("operator-identity"),
      "the authenticated shell surfaces the operator identity",
    ).toBeVisible();

    await captureEvidence(page, "01-signed-in-chats");
  });

  // ── AC-1 case 2 — six destination switches, zero bounces ────────────────
  await test.step("six chats/library switches never revisit /sign-in", async () => {
    const nav = page.getByRole("navigation", { name: "Primary" });
    const chatsButton = nav.getByRole("button", { name: "Chats" });
    const libraryButton = nav.getByRole("button", { name: "Library" });
    await expect(
      nav,
      "the persistent navigation rail is mounted",
    ).toBeVisible();

    const signInVisitsBefore = signInVisits.length;
    const unauthorizedBefore = unauthorizedResponses.length;
    const history: string[] = [];

    // Six switches: chats → library → chats → library → chats → library.
    for (let index = 0; index < 6; index += 1) {
      const destination = index % 2 === 0 ? "library" : "chats";
      const button = destination === "library" ? libraryButton : chatsButton;
      await button.click();
      await page.waitForURL((url) => url.pathname === `/${destination}`);
      history.push(new URL(page.url()).pathname);
    }

    record.switches = {
      history,
      signInVisitsDuringSwitches: signInVisits.length - signInVisitsBefore,
      unauthorizedResponsesDuringSwitches:
        unauthorizedResponses.length - unauthorizedBefore,
    };
    flush();

    expect(
      history,
      "exactly 6 recorded destination switches (never an empty navigation history)",
    ).toHaveLength(6);
    expect(
      signInVisits.slice(signInVisitsBefore),
      "0 visits to /sign-in across the 6 destination switches",
    ).toEqual([]);
    expect(
      unauthorizedResponses.slice(unauthorizedBefore),
      "0 401 responses during the switch sequence",
    ).toEqual([]);
  });

  // ── AC-1 case 3 — three hard reloads all stay authenticated ─────────────
  await test.step("hard reloads of chats, library, and a document route stay authenticated", async () => {
    const signInVisitsBefore = signInVisits.length;
    const outcomes: {
      route: string;
      landedPath: string;
      authenticated: boolean;
    }[] = [];

    for (const route of [
      "/chats",
      "/library",
      `/library/${SEEDED_DOCUMENT_ID}`,
    ]) {
      if (new URL(page.url()).pathname !== route) {
        await page.goto(route);
      }
      await page.reload();
      await page.waitForURL((url) => url.pathname === route);
      // The authenticated destination renders the operator identity surface —
      // the shell draws it only from a real server-side session read.
      const authenticated =
        (await page.getByTestId("operator-identity").count()) > 0;
      outcomes.push({
        route,
        landedPath: new URL(page.url()).pathname,
        authenticated,
      });
    }

    record.reloads = {
      outcomes,
      redirectsToSignIn: signInVisits.length - signInVisitsBefore,
    };
    flush();

    expect(
      outcomes.filter((outcome) => outcome.authenticated),
      "all 3 hard reloads landed on the authenticated destination",
    ).toHaveLength(3);
    expect(
      signInVisits.slice(signInVisitsBefore),
      "0 redirects to /sign-in after any of the 3 reloads",
    ).toEqual([]);
  });

  // ── AC-2 case 1 — sign-out ends the session server-side ─────────────────
  await test.step("the shell sign-out hits the real POST, expires both cookies, lands on /sign-in", async () => {
    // The scenario's GIVEN: the operator is signed in on /library.
    await page.goto("/library");
    const signOutResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/auth/sign-out") &&
        response.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByTestId("operator-sign-out").click();
    const response = await signOutResponse;

    // The wire form of server-side sign-out: both better-auth cookies expire
    // to the epoch (the canonical deletion shape; curl gate step 6 observes
    // the same lines).
    //
    // FIX-S09-SUITE-1 — engine-stable Set-Cookie capture. allHeaders() joins
    // repeated headers with '\n' on chromium/firefox, but WebKit COMMA-FOLDS
    // them into one value, so every '\n'-split line truncated at the first
    // comma — the retained artifact's lines ending `Expires=Thu` while the
    // browser jar held 0 live cookies: sign-out WORKED, only the parse lied.
    // headersArray() keeps each header its own {name, value} pair on every
    // engine; the comma-boundary split is the belt for any value that still
    // arrives folded — a comma splits ONLY when a `name=` cookie start
    // follows before any ';' (so the comma inside `Expires=Thu, 01 Jan 1970
    // 00:00:00 GMT` never splits).
    //
    // FIX-S09-SUITE-1 (cycle 2) — the truncation is NOT in this parsing.
    // With headersArray() capture in place, the retained webkit artifact
    // (.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/
    // e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-
    // survives-a-reload.json → signOut.expiringCookieLines) STILL shows every
    // line ending at `Expires=Thu`: WebKit's driver truncates the Set-Cookie
    // header VALUE itself at the comma inside the Expires date. The full
    // timestamp bytes never reach Playwright, so no parsing can recover them
    // and a full-timestamp assertion is unsatisfiable on webkit as written.
    const setCookieLines = (await response.headersArray())
      .filter((header) => header.name.toLowerCase() === "set-cookie")
      .flatMap((header) => header.value.split("\n"))
      .flatMap((line) => line.split(/,(?=[^;,=]+=)/))
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const expiringCookies = setCookieLines.filter((line) =>
      /^better-auth\.(session_token|session_data)=/.test(line),
    );

    await page.waitForURL((url) => url.pathname === "/sign-in");

    const jarCookies = (await context.cookies()).filter((cookie) =>
      cookie.name.includes("better-auth"),
    );

    // The engine the oracle branches on — from the context's own browser
    // type, never a UA-string sniff. An absent browser falls through to the
    // STRICT full-timestamp branch (fail closed, never to the weaker shape).
    const engineName = context.browser()?.browserType().name() ?? "";

    // The signed-out /chats revisit: the gate 302s it back to sign-in — the
    // authenticated destination never renders.
    await page.goto("/chats");
    await page.waitForURL((url) => url.pathname === "/sign-in");

    const signOutRecord = {
      engine: engineName,
      signOutStatus: response.status(),
      expiringCookieLines: expiringCookies,
      liveJarCookiesAfter: jarCookies.filter(
        (cookie) => cookie.expires > Date.now() / 1000,
      ).length,
      operatorChromeAfterSignOut:
        (await page.getByTestId("operator-sign-out").count()) > 0,
      chatsRevisitLandsOn: new URL(page.url()).pathname,
    };
    record.signOut = signOutRecord;
    flush();

    // BetterAuth expires session_data twice on sign-out (the session row and
    // the 300s cookie-cache snapshot each emit their own deletion line), so
    // the oracle is the SET of expired cookie names plus every line's epoch
    // shape — never a raw line count.
    expect(
      [...new Set(expiringCookies.map((line) => line.split("=")[0]))].sort(),
      "the sign-out response expires both better-auth cookies",
    ).toEqual(["better-auth.session_data", "better-auth.session_token"]);
    // Engine-agnostic dead-cookie attribute: Max-Age=0 is delivered whole on
    // every engine (it precedes the Expires comma webkit truncates at).
    expect(
      expiringCookies.every((line) => /;\s*max-age=0(?:;|$)/i.test(line)),
      "every expiring cookie line carries Max-Age=0 (the engine-agnostic dead-cookie attribute)",
    ).toBe(true);
    // Engine-honest epoch shape (see the cycle-2 note above the capture):
    // chromium (and firefox) deliver the full timestamp, so they must show
    // it; webkit's driver truncates the value at the Expires comma, so its
    // strongest provable shape is the line TERMINATING at `Expires=Thu` —
    // the terminal expiry attribute with nothing after the truncation point
    // that could reanimate the cookie. The missing bytes are never
    // fabricated; the real proof sign-out worked is behavioral and asserted
    // on both engines below (jar empty + /chats revisit redirected).
    if (engineName === "webkit") {
      expect(
        expiringCookies.every((line) => /expires=Thu$/i.test(line)),
        "webkit: every expiring cookie line TERMINATES at the driver-truncated Expires=Thu — no attribute after it could reanimate the cookie",
      ).toBe(true);
    } else {
      expect(
        expiringCookies.every((line) =>
          /expires=Thu, 01 Jan 1970 00:00:00 GMT/i.test(line),
        ),
        "every expiring cookie line carries the FULL epoch Expires timestamp",
      ).toBe(true);
    }
    expect(
      signOutRecord.liveJarCookiesAfter,
      "no live better-auth cookie remains in the browser jar",
    ).toBe(0);
    expect(
      signOutRecord.operatorChromeAfterSignOut,
      "the operator shell does not render after sign-out",
    ).toBe(false);
    expect(
      signOutRecord.chatsRevisitLandsOn,
      "the /chats revisit is redirected to the sign-in route (never 200 authenticated content)",
    ).toBe("/sign-in");

    await captureEvidence(page, "02-signed-out");
  });

  // ── AC-2 case 2 — the deep link survives the sign-in trip ───────────────
  await test.step("a signed-out deep link round-trips its exact path through sign-in", async () => {
    const deepPath = `/library/${SEEDED_DOCUMENT_ID}`;
    await page.goto(deepPath);

    // Signed out, the gate redirects the deep link to sign-in carrying its
    // exact path in callbackURL.
    await page.waitForURL((url) => url.pathname === "/sign-in");
    const callbackURL = new URL(page.url()).searchParams.get("callbackURL");
    const deepLinkRecord: {
      deepPath: string;
      callbackURLOnGate: string | null;
      landedOn: string | null;
    } = {
      deepPath,
      callbackURLOnGate: callbackURL,
      landedOn: null,
    };
    record.deepLink = deepLinkRecord;
    flush();

    expect(callbackURL, "the gate redirect's callbackURL is non-empty").toBe(
      deepPath,
    );

    // The real sign-in consumes the callbackURL and lands back on the
    // deep-linked route itself — never on /chats.
    const form = page.getByTestId("sign-in-form");
    await form.getByLabel("Email").fill(OPERATOR_EMAIL);
    await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => url.pathname === deepPath);
    deepLinkRecord.landedOn = new URL(page.url()).pathname;
    flush();

    expect(
      deepLinkRecord.landedOn,
      "the deep link lands on its own route",
    ).toBe(deepPath);
    await expect(
      page.getByTestId("operator-identity"),
      "the deep-linked destination renders authenticated",
    ).toBeVisible();

    await captureEvidence(page, "04-deep-link-round-trip");
  });

  // ── AC-1 case 4 — /library lists the seeded archive in full ─────────────
  // FIX-S09-SUITE-1 — shared-database-honest oracle: holocron_nonprod is
  // shared, and the list has no status filter (newest-first), so an AMBIENT
  // insert mid-suite — e.g. a concurrent session's MCP store_document, whose
  // draft rows render through list_documents' SELECT
  // (packages/platform/src/mcp/executor.ts:1686-1694) — adds a REAL extra
  // row (chromium observed a 20th). Extra rows are real data, not a
  // rendering bug: assert the SEEDED world is fully present and the count
  // respects the list limit — never global exclusivity on a shared DB. A
  // product-side drafts filter is a separate human decision, NOT this fix.
  //
  // Deliberately LAST: the row test id (`data-testid="library-row"`) and the
  // data behind the rows are SHELL07-010's (wave D); until they land this leg
  // is the flow's designed RED (that task's own RED contract describes
  // exactly this failure — sign-in succeeds, /library renders the always-
  // empty stub). Running it after the AC-2 groups lets every SHELL07-007-
  // owned leg assert first, and the observed counts are flushed into the
  // artifact BEFORE the assertions, so a red library leg still reports what
  // the run actually saw.
  await test.step("/library lists every seeded document row (shared-DB-honest count)", async () => {
    await page.goto("/library");
    const rows = page.getByTestId("library-row");
    const rowCount = await rows.count();
    const missingSeededTitles: string[] = [];
    for (const title of SEEDED_TITLES) {
      if ((await rows.filter({ hasText: title }).count()) === 0) {
        missingSeededTitles.push(title);
      }
    }
    // Documents 12 and 18 share SEEDED_TITLE, so presence alone cannot pin
    // both rows — the duplicated title must render at least 2 rows.
    const sharedTitleRows = await rows
      .filter({ hasText: SEEDED_TITLE })
      .count();
    const libraryRecord = {
      rowCount,
      seededDocumentCount: SEEDED_DOCUMENT_COUNT,
      libraryListLimit: LIBRARY_LIST_LIMIT,
      missingSeededTitles,
      rowsTitledEdgeInferenceCostCurves: sharedTitleRows,
      emptyArchiveCopyRendered:
        (await page.getByText(EMPTY_ARCHIVE_COPY).count()) > 0,
    };
    record.library = libraryRecord;
    flush();

    expect(
      missingSeededTitles,
      "every one of the 19 seeded document titles renders a library row",
    ).toEqual([]);
    expect(
      sharedTitleRows,
      "the duplicated Edge Inference Cost Curves title renders BOTH seed rows (documents 12 and 18)",
    ).toBeGreaterThanOrEqual(2);
    expect(
      rowCount,
      "the rendered count carries the full seeded world (0-row stubs fail here)",
    ).toBeGreaterThanOrEqual(SEEDED_DOCUMENT_COUNT);
    expect(
      rowCount,
      "the rendered count respects the library list limit",
    ).toBeLessThanOrEqual(LIBRARY_LIST_LIMIT);
    expect(
      libraryRecord.emptyArchiveCopyRendered,
      "the stub empty-archive view never renders with the seeded archive",
    ).toBe(false);
    await captureEvidence(page, "05-library-seeded-rows");
  });

  // ── The complete declared record (gate steps 2 and 4 read this) ─────────
  record.totalUnauthorizedResponses = unauthorizedResponses.length;
  record.totalSignInVisits = signInVisits.length;
  flush();
});
