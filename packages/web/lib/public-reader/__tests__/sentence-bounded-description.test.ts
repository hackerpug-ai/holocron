import { describe, expect, it } from "vitest";

import { sentenceBoundedDescription } from "../unfurl";

/**
 * REDHAT CHG-013 (F-018) — the sentence-boundary oracle. Pure function, zero
 * I/O: unit tier is the whole point here. Four cases:
 *   1. a decimal point inside a number is NOT a cut (the old lastIndexOf
 *      implementation truncated mid-sentence at it);
 *   2. the last real sentence boundary inside the window wins;
 *   3. no terminator followed by whitespace → falls back to the space cut;
 *   4. the title is never echoed as the description.
 */
describe("sentenceBoundedDescription (REDHAT CHG-013)", () => {
  it("does not cut at a decimal point inside a number", () => {
    // Total length exceeds the 200-char window, and the second sentence has
    // no interior terminator — so the only boundary-terminated cut inside the
    // window is "grows." The OLD lastIndexOf implementation cut at the
    // decimal in "3.5x" instead (last "." before the window edge).
    const prose =
      "Inference cost curves decline 3.5x per year at 120B parameters when usage grows. The second sentence continues with additional filler wording that pushes the total length of this opening prose well beyond the two hundred character window boundary.";
    const out = sentenceBoundedDescription(prose, "Some title");
    expect(out.startsWith("Inference cost curves decline 3.5x")).toBe(true);
    expect(
      out.endsWith("grows."),
      "the cut must land at the real sentence boundary, never at the decimal point",
    ).toBe(true);
  });

  it("cuts at the last real sentence boundary inside the 200-char window", () => {
    const prose =
      "First sentence is short. Second sentence is somewhat longer and carries more prose. Third sentence pushes past the window boundary and keeps going with filler text to exceed two hundred characters in total length for the window test.";
    const out = sentenceBoundedDescription(prose, "Some title");
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.endsWith(".")).toBe(true);
    expect(out.startsWith("First sentence")).toBe(true);
  });

  it("falls back to the space cut when no boundary-terminated sentence exists", () => {
    const prose =
      "one long unbroken clause without any sentence terminator at all just flowing words to fill the window";
    const out = sentenceBoundedDescription(prose, "Some title");
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.endsWith(".")).toBe(false);
    expect(out.includes("terminator")).toBe(true);
  });

  it("never echoes the title as the description", () => {
    const title = "Edge Inference Cost Curves";
    const out = sentenceBoundedDescription(title, title);
    expect(out).not.toBe(title);
  });
});
