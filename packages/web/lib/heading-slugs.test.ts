import { describe, expect, it } from "vitest";
import { documentHeadings, slugifyHeadingText } from "./heading-slugs";
import corpusFixture from "./heading-slugs.corpus.json";

type CorpusPair = { input: string; expected: string };

/** The committed fixture's first entry is a `_provenance` sibling note, not
 * a pair — every remaining entry carries exactly `input`/`expected`. */
const corpusPairs: CorpusPair[] = (
  corpusFixture as Array<Record<string, unknown>>
).filter(
  (entry): entry is CorpusPair =>
    typeof entry.input === "string" && typeof entry.expected === "string",
);

describe("READ04-001 heading-slugs", () => {
  it("READ04-001 the ported algorithm reproduces every corpus pair", () => {
    expect(corpusPairs.length).toBeGreaterThanOrEqual(22);

    const mismatches = corpusPairs.filter(
      ({ input, expected }) => slugifyHeadingText(input) !== expected,
    );
    expect(mismatches).toEqual([]);

    const underscoreInsideWord = corpusPairs.find(({ input }) =>
      /\w_\w/.test(input),
    );
    expect(underscoreInsideWord).toBeDefined();
    expect(underscoreInsideWord?.expected).not.toContain("-_");
    expect(underscoreInsideWord?.expected).not.toContain("_-");

    expect(slugifyHeadingText("Latency under batch load")).toBe(
      "latency-under-batch-load",
    );
  });

  it("READ04-001 the markdown pre-strip is kept verbatim", () => {
    expect(slugifyHeadingText("snake_case_ids")).toBe("snakecaseids");
    expect(slugifyHeadingText("_emphasised_ heading")).toBe(
      "emphasised-heading",
    );
    expect(slugifyHeadingText("a_b_c_d")).toBe("abc_d");
  });

  it("READ04-001 an unsluggable heading falls back to section", () => {
    expect(slugifyHeadingText("🚀")).toBe("section");
    expect(slugifyHeadingText("!!!")).toBe("section");
    expect(slugifyHeadingText("🚀").length).toBe(7);
    expect(slugifyHeadingText("Latency under batch load")).toBe(
      "latency-under-batch-load",
    );
  });

  it("READ04-001 documentHeadings parses rather than scans", () => {
    const markdown = `## Heading two

### Heading three

#### Heading four

##### Heading five

###### Heading six

\`\`\`
## not a heading
\`\`\`
`;

    const headings = documentHeadings(markdown);

    expect(headings).toHaveLength(5);
    expect(
      headings.filter((h) => h.text.startsWith("not a heading")),
    ).toHaveLength(0);
    expect(headings.map((h) => h.level)).toEqual([2, 3, 4, 5, 6]);
    for (const heading of headings) {
      expect(heading.id).toBe(slugifyHeadingText(heading.text));
      expect(heading.id).not.toBe("");
    }
  });
});
