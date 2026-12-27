import { describe, expect, it } from "vitest";

import { PUBLIC_RENDER_ERROR_MARKER } from "@/lib/public-render-marker";
import { TRY_AGAIN_PAGE } from "../try-again-page";

// UNIT_TEST_JUSTIFIED: scan the entire constant, including the invisible head.
// archive-reader.test.mjs exercises the bytes and recovery over real HTTP.
describe("public temporary failure", () => {
  it("makes no claim about the link or document and offers one same-address action", () => {
    expect(TRY_AGAIN_PAGE).toContain("<title>Try again shortly</title>");
    const body = TRY_AGAIN_PAGE.split("<body>")[1];
    expect(
      body
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ).toBe(
      "This page can't be opened right now. This is a temporary problem. Please try again shortly. Try again",
    );
    expect(body.match(/<a\b/g)).toHaveLength(1);
    expect(body).toMatch(/<a\b[^>]* href=""[^>]*>Try again<\/a>/);
  });

  it("contains no identifying details or diagnostics", () => {
    expect(TRY_AGAIN_PAGE).not.toContain(PUBLIC_RENDER_ERROR_MARKER);
    expect(TRY_AGAIN_PAGE).not.toMatch(
      /holocr[oó]?n|justin|device|owner|asleep|archive|origin|author|share|withdraw|document|token|error|\b\d{3,}\b|\/d\/|https?:|localhost|\.invalid|\.net\b|\.com\b|\d+\.\d+\.\d+\.\d+/i,
    );
  });

  it("uses native colours and needs no scripts or external resources", () => {
    expect(TRY_AGAIN_PAGE).toContain("color-scheme: light dark");
    expect(TRY_AGAIN_PAGE).not.toMatch(
      /<(?:script|link|img|iframe|base)\b|@import|@font-face|url\(|\son\w+=/i,
    );
  });
});
