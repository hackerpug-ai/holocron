import { describe, expect, it } from "vitest";

import { PUBLIC_RENDER_ERROR_MARKER } from "../lib/public-render-marker";
import {
  assertDocumentRenderFidelity,
  finalizeDocumentResponse,
  isPublicDocumentPath,
  stripNavigationVary,
  stripWithdrawnBootstrap,
} from "./document-response";

/**
 * FIX-VARY-MASKING — pure-logic suite for the Worker-entry document response
 * transforms.
 *
 * UNIT_TEST_JUSTIFIED: these transforms are pure Response -> Response stream
 * functions with zero bindings, zero network I/O and zero framework state —
 * the only seam that can be exercised without booting workerd. The primary
 * verification standard for the /d/ surface remains the INTEGRATION tier
 * (scripts/verify-public-cache.mjs against real wrangler-local workerd and
 * the real platform origin); this suite only pins the pure decision logic so
 * regressions surface without a full stack boot.
 */

const RSC_VARY =
  "RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, X-Vinext-Interception-Context, X-Vinext-Interception-Id, X-Vinext-Mounted-Slots, X-Vinext-Rsc-Render-Mode, X-Vinext-Rsc-State-Fingerprint";

function htmlResponse(body: string, extraHeaders?: Record<string, string>) {
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", ...extraHeaders },
  });
}

async function textOf(response: Response) {
  return response.text();
}

describe("isPublicDocumentPath", () => {
  it("matches the single-segment /d/:token shape", () => {
    expect(isPublicDocumentPath("/d/share-e2e-figures")).toBe(true);
    expect(isPublicDocumentPath("/d/share-e2e-neverminted")).toBe(true);
  });

  it("rejects asset subpaths, the bare prefix, and unrelated routes", () => {
    expect(isPublicDocumentPath("/d/share-e2e-figures/assets/abc")).toBe(false);
    expect(isPublicDocumentPath("/d/")).toBe(false);
    expect(isPublicDocumentPath("/d")).toBe(false);
    expect(isPublicDocumentPath("/library")).toBe(false);
    expect(isPublicDocumentPath("/device")).toBe(false);
  });
});

describe("assertDocumentRenderFidelity", () => {
  it("passes a healthy HTML document through byte-identical", async () => {
    const body = "<!DOCTYPE html><html><body>ai-roi document</body></html>";
    const rendered = htmlResponse(body, { "cache-control": "public" });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("public");
    expect(await textOf(result)).toBe(body);
  });

  it("replaces a marked error-boundary 200 with the 502 no-store try-again page", async () => {
    const errorShell = `<div ${PUBLIC_RENDER_ERROR_MARKER}="origin-unavailable">device asleep</div>`;
    const rendered = htmlResponse(errorShell);

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(502);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const page = await textOf(result);
    expect(page.length).toBeGreaterThan(0);
    expect(page).toContain("<title>Try again shortly</title>");
    expect(page).toContain("<h1>This page can't be opened right now.</h1>");
    expect(page).toContain(
      "This is a temporary problem. Please try again shortly.",
    );
    expect(page).toContain('<a href="">Try again</a>');
    // The marker names the product and means "failed render" to this file.
    expect(page).not.toContain(PUBLIC_RENDER_ERROR_MARKER);
  });

  it("detects the marker split across stream chunk boundaries", async () => {
    // Split mid-attribute so naive per-chunk matching would miss it.
    const marker = PUBLIC_RENDER_ERROR_MARKER;
    const head = `<div ${marker.slice(0, 10)}`;
    const tail = `${marker.slice(10)}="origin-unavailable"></div>`;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(head));
        controller.enqueue(new TextEncoder().encode(tail));
        controller.close();
      },
    });
    const rendered = new Response(stream, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(502);
  });

  it("leaves non-200 responses untouched", async () => {
    const rendered = new Response("withdrawn", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(404);
    expect(await textOf(result)).toBe("withdrawn");
  });

  it("leaves non-HTML payloads (RSC flights) untouched", async () => {
    const flightBody = `${PUBLIC_RENDER_ERROR_MARKER}:never-a-document`;
    const rendered = new Response(flightBody, {
      status: 200,
      headers: { "content-type": "text/x-component" },
    });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(200);
    expect(await textOf(result)).toBe(flightBody);
  });
});

describe("stripNavigationVary", () => {
  it("removes the vinext RSC navigation Vary from an HTML document", async () => {
    const rendered = htmlResponse("<html><body>doc</body></html>", {
      vary: RSC_VARY,
      "cache-control": "public, max-age=60, s-maxage=60",
    });

    const result = stripNavigationVary(rendered);

    expect(result.status).toBe(200);
    expect(result.headers.get("vary")).toBeNull();
    expect(result.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=60",
    );
    expect(await textOf(result)).toBe("<html><body>doc</body></html>");
  });

  it("keeps RSC flight payloads (text/x-component) intact", async () => {
    const rendered = new Response("flight", {
      status: 200,
      headers: { "content-type": "text/x-component", vary: RSC_VARY },
    });

    const result = stripNavigationVary(rendered);

    expect(result.headers.get("vary")).toBe(RSC_VARY);
    expect(await textOf(result)).toBe("flight");
  });

  it("returns responses without Vary unchanged", () => {
    const rendered = htmlResponse("<html></html>");
    expect(stripNavigationVary(rendered)).toBe(rendered);
  });
});

describe("finalizeDocumentResponse", () => {
  it("strips Vary from a cached 200 document but keeps the cache pair", async () => {
    const rendered = htmlResponse("<html><body>doc</body></html>", {
      vary: RSC_VARY,
      "cache-control": "public, max-age=60, s-maxage=60",
      "cloudflare-cdn-cache-control": "max-age=60",
    });

    const result = finalizeDocumentResponse(rendered);

    expect(result.headers.get("vary")).toBeNull();
    expect(result.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=60",
    );
    expect(result.headers.get("cloudflare-cdn-cache-control")).toBe(
      "max-age=60",
    );
    expect(await textOf(result)).toBe("<html><body>doc</body></html>");
  });

  it("strips the public CDN policy from a transient 502 while keeping no-store", async () => {
    const rendered = new Response("Public document render failed.", {
      status: 502,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "cloudflare-cdn-cache-control": "max-age=60",
        vary: RSC_VARY,
      },
    });

    const result = finalizeDocumentResponse(rendered);

    expect(result.status).toBe(502);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("cloudflare-cdn-cache-control")).toBeNull();
    expect(result.headers.get("vary")).toBeNull();
    expect(await textOf(result)).toBe("Public document render failed.");
  });

  it("leaves RSC flights untouched even when they carry Vary", () => {
    const rendered = new Response("flight", {
      status: 200,
      headers: {
        "content-type": "text/x-component",
        vary: RSC_VARY,
        "cloudflare-cdn-cache-control": "max-age=60",
      },
    });

    expect(finalizeDocumentResponse(rendered)).toBe(rendered);
  });

  it("returns a 200 without Vary or CDN stamp unchanged (same object)", () => {
    const rendered = htmlResponse("<html></html>", {
      "cache-control": "public, max-age=60, s-maxage=60",
      "cloudflare-cdn-cache-control": "max-age=60",
    });

    expect(finalizeDocumentResponse(rendered)).toBe(rendered);
  });
});

describe("stripWithdrawnBootstrap (FIX-READ05-001-1)", () => {
  /** The vinext bootstrap shape observed on the withdrawn 404 (six token
   * occurrences: params.token, nav.pathname, the __route/route keys). */
  const withdrawnShell = [
    "<!DOCTYPE html><html><head>",
    '<script>Object.assign((self[Symbol.for("vinext.navigationRuntime")]??={bootstrap:{routeManifest:null},functions:{}}),{params:{"token":"share-e2e-revoked"},nav:{"pathname":"/d/share-e2e-revoked"}})</script>',
    '<script src="/_next/static/chunks/framework-DTZGTDtF.js" type="module" async=""></script>',
    '</head><body><div data-public-surface=""><h1>This document is no longer shared.</h1></div>',
    '<script>self.__next_f=self.__next_f||[]).push([1,"0:{\\"__route\\":\\"route:/d/share-e2e-revoked\\"}"])</script>',
    "</body></html>",
  ].join("");

  it("strips the token-bearing bootstrap inline scripts and nothing else", () => {
    const stripped = stripWithdrawnBootstrap(withdrawnShell);

    expect(stripped).not.toContain("share-e2e-revoked");
    expect(stripped).not.toContain("__next_f");
    expect(stripped).not.toContain("vinext.navigationRuntime");
    // The designed surface and its markup survive intact.
    expect(stripped).toContain("data-public-surface");
    expect(stripped).toContain("This document is no longer shared.");
    // External chunk tags are not bootstrap payload and stay.
    expect(stripped).toContain(
      '<script src="/_next/static/chunks/framework-DTZGTDtF.js"',
    );
  });

  it("leaves HTML without bootstrap markers byte-untouched", () => {
    const plain =
      '<html><body data-public-surface=""><script>console.log("plain inline")</script></body></html>';
    expect(stripWithdrawnBootstrap(plain)).toBe(plain);
  });
});

describe("normalizeWithdrawnSurface via assertDocumentRenderFidelity", () => {
  it("serves a token-free 404 for the designed withdrawn surface", async () => {
    const rendered = new Response(withdrawnShellFixture(), {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(404);
    const text = await textOf(result);
    expect(text).not.toContain("share-e2e-revoked");
    expect(text).toContain("data-public-surface");
    expect(text).toContain("This document is no longer shared.");
  });

  it("leaves a marker-less 404 HTML body byte-untouched", async () => {
    const body = "<html><body>some other 404</body></html>";
    const rendered = new Response(body, {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(404);
    expect(await textOf(result)).toBe(body);
  });

  it("leaves a live 200 document (bootstrap included) byte-untouched", async () => {
    const body = [
      "<html><head>",
      '<script>self.__next_f.push([1,"0:{\\"__route\\":\\"route:/d/share-e2e-figures\\"}"])</script>',
      '</head><body data-public-surface="">live document</body></html>',
    ].join("");
    const rendered = htmlResponse(body, { "cache-control": "public" });

    const result = await assertDocumentRenderFidelity(rendered);

    expect(result.status).toBe(200);
    expect(await textOf(result)).toBe(body);
  });
});

/** Build a withdrawn-shell body (kept out of the fixtures above so each test
 * gets a fresh string). */
function withdrawnShellFixture(): string {
  return [
    "<!DOCTYPE html><html><head>",
    '<script>(self[Symbol.for("vinext.navigationRuntime")]??={}).bootstrap.rsc??={rsc:[]};({params:{"token":"share-e2e-revoked"}})</script>',
    "</head><body>",
    '<div data-public-surface=""><h1>This document is no longer shared.</h1><p>The author withdrew this document.</p></div>',
    '<script>self.__next_f.push([1,"0:{\\"__route\\":\\"route:/d/share-e2e-revoked\\"}"])</script>',
    "</body></html>",
  ].join("");
}
