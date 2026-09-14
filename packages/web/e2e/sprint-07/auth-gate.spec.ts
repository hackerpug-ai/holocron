import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * SHELL07-004 — the operator session gate covers exactly the operator
 * destinations and never leaks onto the public reader.
 *
 * One locked flow, one test:
 * `UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader`
 *
 *   - AC-1: GET /chats and GET /library with 0 session cookies answer 302 to
 *     /sign-in with the exact callbackURL, while GET /d/share-e2e-figures
 *     answers 200 with `Edge Inference Cost Curves`, zero redirects, zero
 *     Set-Cookie — twice, the second time through a client with cookies
 *     blocked entirely (a plain undici fetch: no cookie jar, so no Cookie is
 *     ever sent and any Set-Cookie would be discarded — the exact wire shape
 *     of a browser with cookies refused).
 *   - AC-2: a tampered `better-auth.session_data` cookie yields a clean 302
 *     (never a 500, never an echo of the tampered value, never a loop back to
 *     /library), a cookie-less deep link `/library/<seeded documentId>`
 *     round-trips its exact path in callbackURL, and /sign-in itself renders
 *     200 HTML (it is outside the matcher — no redirect loop).
 *
 * Stack protocol (no webServer block — see `playwright.config.ts`): the
 * managed harness (`pnpm e2e:web --hold`) boots the built Worker on
 * E2E_BASE_URL with the real Hono origin and the seeded archive behind it.
 * This spec reads the base URL from the environment, never assigns it. Every
 * response is the real bytes of the real stack; nothing is intercepted,
 * stubbed, or replayed, and no cookie, route, or init script is ever
 * injected — the only cookie this spec sends is the AC-2 tampered-value
 * request header, which is the flow's own hostile input.
 *
 * Location form note: `wrangler dev --local` custom-domain emulation rewrites
 * locally-originating requests to the route host, so the gate's redirect
 * Location arrives ABSOLUTE on that host. This lane asserts the Location's
 * PATH+QUERY contract (the part the gate owns) and drives every follow-up
 * through the harness base URL — following the absolute host would leave the
 * harness for the deployed zone, which is SHELL07-013's theatre, not this
 * lane's.
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The literal the public-document oracle asserts. */
const DOCUMENT_TITLE = "Edge Inference Cost Curves";

/** The seeded public figures document (PLAT-014, seed v19, document 12). */
const PUBLIC_TOKEN = "share-e2e-figures";

/**
 * The seeded document id behind the deep-link sweep — a literal mirror of
 * `packages/platform/src/db/seed-e2e.ts`'s exported constant (the
 * web-e2e-suite precedent: never a cross-package import of platform sources).
 */
const SEEDED_DOCUMENT_ID = "00000000-0000-4000-8000-b00000000013";

/** The hostile cookie value AC-2 sends verbatim. */
const TAMPERED_COOKIE_VALUE = "tampered-value";

/** Absolute repo root (packages/web/e2e/sprint-07 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared artifact path (human-flows.json). */
const FLOW_ARTIFACT_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-07-the-operator-signs-in-once-and-reaches-his-own-library",
  "e2e-evidence",
  "UC-SHELL-01-the-auth-gate-covers-the-shell-and-never-touches-the-public-reader.json",
);

type GateObservation = {
  case: string;
  requestPath: string;
  status: number;
  location: string;
  locationPathAndQuery: string;
  setCookieCount: number;
  contentType: string;
  bodyCarriesTitle: boolean;
  bodyLength: number;
};

/**
 * One manual-redirect GET through the request fixture: the raw status, the
 * Location header, and the response's full header list, so a redirect can
 * never hide behind a following client and a Set-Cookie can never hide behind
 * header merging.
 */
async function observe(
  request: APIRequestContext,
  requestPath: string,
  headers: Record<string, string> = {},
): Promise<GateObservation> {
  const response = await request.get(`${BASE_URL}${requestPath}`, {
    headers: { accept: "text/html", ...headers },
    maxRedirects: 0,
  });
  const location = response.headers().location ?? "";
  const locationUrl = location ? new URL(location, `${BASE_URL}/`) : null;
  const setCookieCount = response
    .headersArray()
    .filter(
      (header) =>
        header.name.toLowerCase() === "set-cookie" && header.value.length > 0,
    ).length;
  const body = await response.text();
  return {
    case: requestPath,
    requestPath,
    status: response.status(),
    location,
    locationPathAndQuery: locationUrl
      ? `${locationUrl.pathname}${locationUrl.search}`
      : "",
    setCookieCount,
    contentType: response.headers()["content-type"] ?? "",
    bodyCarriesTitle: body.includes(DOCUMENT_TITLE),
    bodyLength: body.length,
  };
}

test("UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader", async ({
  request,
}) => {
  test.setTimeout(120_000);

  const operatorSweeps =
    await test.step("AC-1: /chats and /library with 0 session cookies 302 to /sign-in with the exact callbackURL", async () => {
      const sweeps = [];
      for (const route of ["/chats", "/library"]) {
        const outcome = await observe(request, route);
        expect(
          outcome.status,
          `${route} answers 302 to sign-in (got ${outcome.status})`,
        ).toBe(302);
        expect(
          outcome.location,
          `${route} carries a non-empty Location`,
        ).not.toBe("");
        expect(
          outcome.locationPathAndQuery,
          `${route} Location path+query is exactly /sign-in?callbackURL=%2F${route.slice(1)}`,
        ).toBe(`/sign-in?callbackURL=${encodeURIComponent(route)}`);

        // Exactly 1 redirect: the gate's own 302, and its target settles —
        // /sign-in (outside the matcher) answers 200 HTML through the same
        // harness base, never another redirect back at the gate.
        const settled = await observe(request, outcome.locationPathAndQuery);
        expect(
          settled.status,
          `following ${route}'s redirect exactly once lands on 200 HTML (got ${settled.status})`,
        ).toBe(200);
        expect(
          settled.contentType.startsWith("text/html"),
          "the redirect target renders HTML",
        ).toBe(true);
        sweeps.push({
          route,
          redirect: outcome,
          afterOneHop: {
            status: settled.status,
            contentType: settled.contentType,
          },
        });
      }
      return sweeps;
    });

  const publicRun =
    await test.step("AC-1: the public document stays 200, titled, 0 redirects, 0 Set-Cookie", async () => {
      // The surface driver (e2e policy require_any): this lane's one literal
      // /d/share-e2e-figures request through the request fixture.
      const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
        headers: { accept: "text/html" },
        maxRedirects: 0,
      });
      const body = await response.text();
      const outcome: GateObservation = {
        case: "public-document",
        requestPath: `/d/${PUBLIC_TOKEN}`,
        status: response.status(),
        location: response.headers().location ?? "",
        locationPathAndQuery: "",
        setCookieCount: response
          .headersArray()
          .filter(
            (header) =>
              header.name.toLowerCase() === "set-cookie" &&
              header.value.length > 0,
          ).length,
        contentType: response.headers()["content-type"] ?? "",
        bodyCarriesTitle: body.includes(DOCUMENT_TITLE),
        bodyLength: body.length,
      };
      expect(
        outcome.status,
        "the public document answers 200 (no redirect)",
      ).toBe(200);
      expect(
        outcome.bodyCarriesTitle,
        "the public body carries the literal Edge Inference Cost Curves",
      ).toBe(true);
      expect(
        outcome.setCookieCount,
        "the public response carries 0 Set-Cookie headers",
      ).toBe(0);
      return outcome;
    });

  const cookiesBlockedRun =
    await test.step("AC-1: cookies blocked entirely — the public document again, through a client with no cookie jar", async () => {
      // A plain undici fetch: no cookie header is ever sent and no Set-Cookie
      // is ever stored — the wire shape of a browser with cookies refused.
      const response = await fetch(`${BASE_URL}/d/${PUBLIC_TOKEN}`, {
        redirect: "manual",
        headers: { accept: "text/html" },
        signal: AbortSignal.timeout(15_000),
      });
      const body = await response.text();
      const observation = {
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        setCookieCount: response.headers
          .getSetCookie()
          .filter((line) => line.length > 0).length,
        bodyCarriesTitle: body.includes(DOCUMENT_TITLE),
        bodyLength: body.length,
      };
      expect(
        observation.status,
        "the cookies-blocked public run answers 200 again (no redirect)",
      ).toBe(200);
      expect(
        observation.bodyCarriesTitle,
        "the cookies-blocked public body carries the title again",
      ).toBe(true);
      expect(
        observation.setCookieCount,
        "the cookies-blocked public run carries 0 Set-Cookie headers",
      ).toBe(0);
      return observation;
    });

  const tamperedRun =
    await test.step("AC-2: a tampered session_data cookie yields a clean 302 — never a 500, an echo, or a loop", async () => {
      const outcome = await observe(request, "/library", {
        cookie: `better-auth.session_data=${TAMPERED_COOKIE_VALUE}`,
      });
      expect(
        outcome.status,
        `the tampered-cookie run answers 302, not 500 (got ${outcome.status})`,
      ).toBe(302);
      expect(
        outcome.locationPathAndQuery.startsWith("/sign-in"),
        "the tampered-cookie run redirects to /sign-in",
      ).toBe(true);
      expect(
        new URL(outcome.location, `${BASE_URL}/`).pathname,
        "the tampered-cookie Location never points back at /library (no loop)",
      ).not.toBe("/library");
      expect(
        outcome.location.includes(TAMPERED_COOKIE_VALUE),
        "the tampered session_data value is never echoed in the redirect",
      ).toBe(false);
      expect(
        outcome.location,
        "the tampered-cookie Location is non-empty",
      ).not.toBe("");
      return outcome;
    });

  const deepLinkRun =
    await test.step("AC-2: the cookie-less deep link round-trips its exact path; /sign-in itself renders 200", async () => {
      const deepPath = `/library/${SEEDED_DOCUMENT_ID}`;
      const outcome = await observe(request, deepPath);
      expect(
        outcome.status,
        `the cookie-less deep link answers 302 (got ${outcome.status})`,
      ).toBe(302);
      expect(
        outcome.locationPathAndQuery,
        "the deep link Location round-trips its exact path in callbackURL",
      ).toBe(`/sign-in?callbackURL=${encodeURIComponent(deepPath)}`);
      const callbackURL = new URL(
        outcome.location,
        `${BASE_URL}/`,
      ).searchParams.get("callbackURL");
      expect(callbackURL, "the callbackURL parameter is non-empty").not.toBe(
        "",
      );
      expect(
        outcome.location.includes(`%2Flibrary%2F${SEEDED_DOCUMENT_ID}`),
        "the raw Location carries %2Flibrary%2F followed by the seeded document id",
      ).toBe(true);

      const signIn = await observe(request, "/sign-in");
      expect(
        signIn.status,
        `/sign-in itself answers 200 HTML, not a redirect (got ${signIn.status})`,
      ).toBe(200);
      expect(
        signIn.contentType.startsWith("text/html"),
        "/sign-in renders HTML",
      ).toBe(true);
      expect(
        signIn.bodyLength,
        "/sign-in never answers an empty body",
      ).toBeGreaterThan(0);
      return { deepLink: outcome, signIn };
    });

  await test.step("write the locked flow artifact", async () => {
    const artifact = {
      flow: "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader",
      baseUrl: BASE_URL,
      seededDocumentId: SEEDED_DOCUMENT_ID,
      operatorSweeps,
      publicRun,
      cookiesBlockedRun,
      tamperedRun,
      deepLinkRun,
      recordedAt: new Date().toISOString(),
    };
    mkdirSync(path.dirname(FLOW_ARTIFACT_PATH), { recursive: true });
    writeFileSync(FLOW_ARTIFACT_PATH, `${JSON.stringify(artifact, null, 2)}\n`);
  });
});
