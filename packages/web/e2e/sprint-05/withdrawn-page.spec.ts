import { expect, type Page, type Response, test } from "@playwright/test";

import {
  E2E_REVOKED_SHARE_TOKEN,
  ensureRevokedViaPlatformApi,
  withWithdrawnWindowMutex,
  writeDeclaredArtifact,
} from "./fixtures/revocation";

/**
 * READ05-001 — the locked core flow:
 * `UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page`.
 *
 * A share link revoked through the REAL platform MCP API (the helper's
 * `initialize` + `tools/call unshare_document` over POST /mcp — the same wire
 * packages/web/scripts/revoke-e2e-shared-document.mjs prints for the human
 * gate) resolves to the calm, designed, identity-free withdrawn page:
 *
 *   - gate step 6  — the two-tier designed state, raw: HTTP 404, the primary
 *     statement exactly once at the product's title scale, the muted second
 *     tier naming the author's withdrawal, whole-page body text past 40
 *     characters, a truthful tab title, zero og/twitter tags, no stack trace,
 *     no document prose echo — and the OPAQUE `[data-public-surface]` guard
 *     asserted BEFORE any typography or colour read, in BOTH colourScheme
 *     emulations (light and dark).
 *   - gate step 7  — replaying with an operator-shaped Cookie header answers
 *     the byte-identical 404 with zero set-cookie and zero vary headers (the
 *     surface is identity-free; DECLARED DEVIATION: no real operator session
 *     exists until Sprint 07's BetterAuth — a plain Cookie header is the
 *     observable the identity-free response owns today).
 *   - gate step 9  — a never-minted token serves a byte-identical 404 body:
 *     token enumeration learns nothing about which tokens ever existed.
 *   - AC-4         — a grammar-malformed token (a character outside the
 *     origin share-token grammar) renders the SAME calm 404: never a 500, a
 *     JSON error body, or a redirect.
 *
 * TYPOGRAPHY ORACLE (AMEND-1, corrected by the cycle-1 review): the scenario's
 * original "computed font-family equal to the resolved --font-reading stack"
 * is unsatisfiable on this surface, and the two public surfaces do NOT share a
 * resolved family. The withdrawn <h1>'s chain (not-found.tsx and the public
 * layouts) sets no font-family and sits OUTSIDE `.reading-measure-pad`, so it
 * inherits the body's font-sans stack — the resolved --font-chrome token
 * (Archivo-first, tokens.css). The LIVE reader's `.reading-title` instead
 * resolves the reading stack through `.reading-measure-pad`'s declared
 * `font-family: var(--font-reading)` (tokens.css:483-486) — probe evidence in
 * .tmp/READ05-001/cycle-2/probe-font-family.txt (live `.reading-title` and
 * `.reading-measure-pad` compute the -apple-system-first reading stack; the
 * withdrawn h1 and [data-public-surface] compute the Archivo chrome stack).
 * This spec therefore pins the token this surface actually resolves: the h1's
 * computed font-size >= 19px (the --text-h3 title tier, ~19.25px at 390px)
 * and its computed font-family equal to the resolved --font-chrome stack on
 * [data-public-surface] — the product's own type on THIS surface, never a
 * browser default.
 *
 * The built Worker is served OUTSIDE Playwright on E2E_BASE_URL; nothing here
 * boots, restarts, purges, or intercepts it. The one stale-cache concession:
 * if a first Worker fetch meets a stale positive entry (a prior run's warmed
 * live 200), the spec waits out the 60s TTL pair ONCE and re-fetches — never
 * purging the Worker's local edge-state directory, never restarting the Worker
 * (absorbed inside
 * test.setTimeout).
 */

const FLOW_ID = "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page";

/** The designed primary statement (not-found.tsx's single <h1>). */
const PRIMARY_LITERAL = "This document is no longer shared.";
/** The truthful tab title (not-found.tsx metadata, no terminal period). */
const TAB_TITLE = "This document is no longer shared";
/**
 * The supporting-tier regex (the j-cold-forward.spec.ts count-1 precedent):
 * matches only the muted second tier — the primary statement contains neither
 * "withdrawn" nor "no longer available", so a repeated phrase or the <title>
 * can never satisfy it.
 */
const SUPPORTING_TIER_RE = /withdrawn|no longer available/i;
/** A token the origin share-token grammar refuses (embedded space). */
const MALFORMED_TOKEN = "share e2e malformed";
const NEVER_MINTED_TOKEN = "share-e2e-neverminted";
/** DECLARED DEVIATION: operator-shaped cookie until Sprint 07's BetterAuth. */
const OPERATOR_COOKIE = "holocron-session=operator-e2e";
const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
/** The public document cache posture (proxy.ts): the one absorbable window. */
const EDGE_TTL_MS = 60_000;

const REVOKED_PATH = `/d/${E2E_REVOKED_SHARE_TOKEN}`;

// ── Colour/typography oracles (the colour-scheme.spec.ts conventions) ──────

type Rgb = [number, number, number];

function parseRgb(computed: string): { rgb: Rgb; alpha: number } {
  const match =
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
      computed,
    );
  if (!match) {
    throw new Error(`unparseable computed colour: ${computed}`);
  }
  const rgb: Rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  return { rgb, alpha };
}

function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance([red, green, blue]: Rgb): number {
  return (
    0.2126 * channelLuminance(red) +
    0.7152 * channelLuminance(green) +
    0.0722 * channelLuminance(blue)
  );
}

function contrastRatio(foreground: Rgb, background: Rgb): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** The gate-step-6 whole-page extraction: strip script/style, strip tags,
 * unescape, collapse whitespace — then the caller counts the characters. */
function extractedBodyText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The opacity guard: [data-public-surface] exists exactly once and paints an
 * OPAQUE background (alpha 1) — asserted BEFORE any typography or colour read,
 * so a transparent wrapper fails with a named error instead of computing
 * plausible-looking wrong numbers from rgba(0,0,0,0). Returns the surface RGB.
 */
async function readSurfaceRgb(page: Page): Promise<Rgb> {
  await expect(page.locator("[data-public-surface]")).toHaveCount(1);
  const computed = await page
    .locator("[data-public-surface]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const { rgb, alpha } = parseRgb(computed);
  expect(
    alpha,
    `surface opacity guard: [data-public-surface] must paint an opaque background, got ${computed}`,
  ).toBe(1);
  return rgb;
}

/** Read one computed style off the first matching element. */
async function readComputedStyle(
  page: Page,
  selector: string,
  property: string,
): Promise<string> {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (el, prop) => getComputedStyle(el).getPropertyValue(prop),
      property,
    );
}

/** Read a CSS custom property's resolved value on the surface element. */
async function readSurfaceToken(page: Page, token: string): Promise<string> {
  return page
    .locator("[data-public-surface]")
    .evaluate(
      (el, name) => getComputedStyle(el).getPropertyValue(name).trim(),
      token,
    );
}

/**
 * Open a withdrawn URL through the real Worker. The HTTP 404 status itself is
 * the contract (the edge caches on status — a 200-with-404-content is never
 * acceptable), except for ONE absorbable stale-cache window: a prior run's
 * warmed live 200 may still sit inside its 60s TTL, so the first fetch is
 * allowed to miss once — wait out the TTL pair and re-fetch. Never purges
 * the Worker's local edge-state directory, never restarts the Worker.
 */
async function openWithdrawn(page: Page, pathName: string): Promise<Response> {
  let response = await page.goto(pathName, { waitUntil: "load" });
  if (response?.status() !== 404) {
    await page.waitForTimeout(EDGE_TTL_MS + 5_000);
    response = await page.goto(pathName, { waitUntil: "load" });
  }
  if (!response) {
    throw new Error(`no response from the Worker for ${pathName}`);
  }
  return response;
}

test(FLOW_ID, async ({ browser, request }) => {
  // FIX-READ06-003-7: the WHOLE body holds the cross-project window mutex
  // (withWithdrawnWindowMutex, the same lock withdrawn-edge-cache holds):
  // this body's openWithdrawn GETs traverse the shared worker and can fill
  // the edge for the token, so precondition-only wrapping is insufficient.
  await withWithdrawnWindowMutex(async () => {
    // Two 390x844 emulations plus the single absorbable stale-TTL window.
    test.setTimeout(120_000);
    test.info().annotations.push({
      type: "scenario",
      description: "UC-READ-05",
    });

    // ── Precondition: the fixture is revoked through the REAL platform API ───
    await test.step("gate step 3 — the fixture is revoked via MCP unshare_document at the origin", async () => {
      const receipt = await ensureRevokedViaPlatformApi();
      test.info().annotations.push({
        type: "fixture",
        description: receipt.fresh
          ? "unshare_document executed on the live seeded row (fresh revocation)"
          : "already unshared — the idempotent replay path",
      });
    });

    // ── Gate step 6: the calm designed state, opaque, in BOTH colour schemes ──
    await test.step("gate step 6 — the withdrawn state renders calm, designed, and opaque in light and dark", async () => {
      for (const scheme of ["light", "dark"] as const) {
        const context = await browser.newContext({
          storageState: { cookies: [], origins: [] },
          viewport: PHONE_VIEWPORT,
        });
        const page = await context.newPage();
        await page.emulateMedia({ colorScheme: scheme });
        try {
          const response = await openWithdrawn(page, REVOKED_PATH);
          expect(
            response.status(),
            `the withdrawn link answers a real HTTP 404 (${scheme}) — never a 200 carrying 404 content, which the edge would cache as a live document`,
          ).toBe(404);
          const html = await response.text();

          // Opaque-paper guard FIRST — before any typography or colour read.
          const surfaceRgb = await readSurfaceRgb(page);

          // The two distinct text tiers, each exactly once.
          await expect(
            page.getByText(PRIMARY_LITERAL, { exact: true }),
            `the primary statement renders exactly once (${scheme})`,
          ).toHaveCount(1);
          const supporting = page.getByText(SUPPORTING_TIER_RE);
          await expect(
            supporting,
            `the muted supporting tier renders exactly once (${scheme})`,
          ).toHaveCount(1);
          expect(
            (await supporting.first().textContent()) ?? "",
            `the supporting tier names the author's deliberate withdrawal (${scheme})`,
          ).toMatch(/author|withdraw/i);

          // Muted ink: strictly lower contrast than the primary ink.
          const primaryRgb = parseRgb(
            await readComputedStyle(page, "[data-public-surface] h1", "color"),
          ).rgb;
          const supportingRgb = parseRgb(
            await readComputedStyle(page, "[data-public-surface] p", "color"),
          ).rgb;
          const primaryContrast = contrastRatio(primaryRgb, surfaceRgb);
          const supportingContrast = contrastRatio(supportingRgb, surfaceRgb);
          expect(
            supportingContrast,
            `the supporting tier must be the muted ink (strictly lower contrast than the primary ink, ${scheme})`,
          ).toBeLessThan(primaryContrast);

          // Product typography, token-derived: the --text-h3 title tier and the
          // resolved --font-chrome stack on [data-public-surface] (see the
          // TYPOGRAPHY ORACLE note in the docblock).
          const fontSize = await readComputedStyle(
            page,
            "[data-public-surface] h1",
            "font-size",
          );
          expect(
            parseFloat(fontSize),
            `the primary statement is at reader title scale, >= 19px (${scheme}, got ${fontSize})`,
          ).toBeGreaterThanOrEqual(19);
          const family = await readComputedStyle(
            page,
            "[data-public-surface] h1",
            "font-family",
          );
          const tokenFamily = await readSurfaceToken(page, "--font-chrome");
          // The computed font-family normalizes quoting on the first family
          // (Archivo unquoted); compare quoting-insensitively.
          const normalizeFamily = (value: string) =>
            value.replace(/["']/g, "").replace(/\s+/g, " ").trim();
          expect(
            normalizeFamily(family),
            `the primary statement renders in the product's own type stack (${scheme})`,
          ).toBe(normalizeFamily(tokenFamily));

          // The truthful tab title.
          expect(
            await page.title(),
            `the tab title states the state, not the site (${scheme})`,
          ).toBe(TAB_TITLE);

          // Whole-page body text clears the 40-character floor (incumbent: 34).
          expect(
            extractedBodyText(html).length,
            `whole-page rendered body text exceeds 40 characters (${scheme})`,
          ).toBeGreaterThan(40);

          // Nothing error-shaped, nothing document-shaped, nothing social.
          expect(
            html,
            `no stack trace or framework error text (${scheme})`,
          ).not.toMatch(/stack trace|internal server error|application error/i);
          expect(
            html,
            `no document prose or title echo (${scheme})`,
          ).not.toContain("Seeded e2e document");
          expect(
            (html.match(/<meta[^>]*\bproperty=["']og:/gi) ?? []).length,
            `zero og:-prefixed meta tags (${scheme})`,
          ).toBe(0);
          expect(
            (html.match(/<meta[^>]*\bname=["']twitter:/gi) ?? []).length,
            `zero twitter:-prefixed meta tags (${scheme})`,
          ).toBe(0);

          const png = await page.screenshot({ fullPage: true });
          const artifact = writeDeclaredArtifact(
            scheme === "light"
              ? "FLOW-READ05-WITHDRAWN-PAGE.png"
              : "FLOW-READ05-WITHDRAWN-PAGE-dark.png",
            png,
          );
          test
            .info()
            .annotations.push({ type: "artifact", description: artifact });
        } finally {
          await context.close();
        }
      }
    });

    // ── Gate step 7: the operator-cookie replay changes nothing ───────────────
    let revokedBody = Buffer.alloc(0);
    await test.step("gate step 7 — the operator-cookie replay is byte-identical with zero sign-in surface", async () => {
      const anonymous = await request.get(REVOKED_PATH, { maxRedirects: 0 });
      expect(anonymous.status(), "the anonymous fetch answers 404").toBe(404);
      revokedBody = Buffer.from(await anonymous.body());

      const operator = await request.get(REVOKED_PATH, {
        headers: { cookie: OPERATOR_COOKIE },
        maxRedirects: 0,
      });
      expect(
        operator.status(),
        "the operator-cookie replay answers the same 404 — no cookie-conditional fork",
      ).toBe(404);
      const operatorBody = Buffer.from(await operator.body());

      expect(
        Buffer.compare(revokedBody, operatorBody),
        "the operator-cookie replay body is byte-identical to the anonymous body",
      ).toBe(0);

      const headerNames = operator
        .headersArray()
        .map((header) => header.name.toLowerCase());
      expect(
        headerNames.filter((name) => name === "set-cookie" || name === "vary"),
        "the replay carries zero set-cookie and zero vary headers",
      ).toEqual([]);

      expect(
        new URL(operator.url()).pathname,
        "no redirect: the replay stays on the revoked path (maxRedirects 0)",
      ).toBe(REVOKED_PATH);

      const anonymousHtml = revokedBody.toString();
      expect(
        anonymousHtml,
        "the anonymous body exposes no sign-in link, auth form, or account-creation copy",
      ).not.toMatch(/sign ?in|log ?in|create account|sign up/i);

      const artifact = writeDeclaredArtifact(
        "FLOW-READ05-WITHDRAWN-PAGE.operator-replay.body.html",
        operatorBody,
      );
      test.info().annotations.push({ type: "artifact", description: artifact });
    });

    // ── AC-4: a grammar-malformed token renders the SAME calm 404 ─────────────
    // (runs BEFORE the gate-step-9 enumeration oracle so the calmer oracles are
    // all evidenced in one playback even while that oracle is RED — see below.)
    await test.step("AC-4 — a grammar-malformed token renders the same calm 404, never 500/JSON/redirect", async () => {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        viewport: PHONE_VIEWPORT,
      });
      const page = await context.newPage();
      await page.emulateMedia({ colorScheme: "light" });
      try {
        const malformedPath = `/d/${encodeURIComponent(MALFORMED_TOKEN)}`;
        const response = await openWithdrawn(page, malformedPath);
        expect(
          response.status(),
          "the malformed token answers 404 — never a 500",
        ).toBe(404);
        const html = await response.text();
        expect(
          response.headers()["content-type"] ?? "",
          "the malformed token renders the page, not a JSON error body",
        ).toContain("text/html");

        await expect(
          page.locator("[data-public-surface]"),
          "the same public surface wrapper paints",
        ).toHaveCount(1);
        await expect(
          page.getByText(PRIMARY_LITERAL, { exact: true }),
          "the same primary statement renders exactly once",
        ).toHaveCount(1);
        expect(await page.title(), "the same truthful tab title").toBe(
          TAB_TITLE,
        );
        expect(
          new URL(page.url()).pathname,
          "no redirect to an auth or error route",
        ).toBe(malformedPath);
        expect(
          html,
          "no stack trace or framework error text on the malformed path",
        ).not.toMatch(/stack trace|internal server error|application error/i);
      } finally {
        await context.close();
      }
    });

    // ── Gate step 9: never-minted and revoked are indistinguishable ───────────
    // KNOWN RED (product defect, outside this task's write set): the withdrawn
    // 404 HTML embeds the REQUESTED token in the vinext router bootstrap flight
    // payload (params.token, nav.pathname and the __route keys — six literal
    // occurrences), so two different token URLs can never be byte-identical at
    // the raw-body level, which is exactly the enumeration oracle the locked
    // scenario forbids. The oracle stays byte-exact on purpose; clearing it
    // requires a proxy.ts/worker-level normalization of the withdrawn response
    // (token-free bootstrap), not a weaker assertion here.
    await test.step("gate step 9 — a never-minted token serves a byte-identical calm 404", async () => {
      const neverMinted = await request.get(`/d/${NEVER_MINTED_TOKEN}`, {
        maxRedirects: 0,
      });
      expect(
        neverMinted.status(),
        "the never-minted token answers the same 404",
      ).toBe(404);
      const neverMintedBody = Buffer.from(await neverMinted.body());

      expect(
        Buffer.compare(revokedBody, neverMintedBody),
        "the never-minted body is byte-identical to the revoked body — enumeration learns nothing",
      ).toBe(0);

      const neverMintedHtml = neverMintedBody.toString();
      expect(
        neverMintedHtml,
        "the revoked token literal appears nowhere in the body",
      ).not.toContain(E2E_REVOKED_SHARE_TOKEN);
      expect(
        neverMintedHtml,
        "the never-minted token literal appears nowhere in the body",
      ).not.toContain(NEVER_MINTED_TOKEN);

      const artifact = writeDeclaredArtifact(
        "FLOW-READ05-WITHDRAWN-PAGE.body.html",
        revokedBody,
      );
      test.info().annotations.push({ type: "artifact", description: artifact });
    });
  });
});
