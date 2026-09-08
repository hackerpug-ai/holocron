/**
 * Origin parity contract (risk 48). Byte-identical to
 * packages/platform/src/http/article.ts slugifyText. Circulating
 * docs.holocrnlib.com fragments were minted by the ORIGIN, so the origin is
 * the normative side and this file is the copy. It may not be improved.
 * Changes land on the origin first and are proven by the cross-process
 * parity spec.
 */
import type { Heading, PhrasingContent, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";

export type HeadingLevel = 2 | 3 | 4 | 5 | 6;

export type DocumentHeading = {
  level: HeadingLevel;
  text: string;
  id: string;
};

/**
 * Byte-identical port of `slugifyText` — see the module header. Never
 * "improve" these regexes; a cleaner answer silently breaks every
 * circulating fragment link the origin already minted.
 */
export function slugifyHeadingText(text: string): string {
  // Strip inline markdown formatting before slugifying
  const plain = text
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
  return (
    plain
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

function textOf(node: RootContent | PhrasingContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "inlineCode") return node.value;
  if ("children" in node) {
    return (node.children as RootContent[]).map(textOf).join("");
  }
  return "";
}

function isHeadingLevel(depth: number): depth is HeadingLevel {
  return depth >= 2 && depth <= 6;
}

/**
 * PARSES markdown (`unified().use(remarkParse).use(remarkGfm).parse`) and
 * returns every h2-h6 in document order. Never regex-scans `^#{1,6}` — a
 * `## ` line inside a fenced code block would otherwise become a phantom
 * outline entry pointing at an id no heading carries. Ids are derived by the
 * SAME `slugifyHeadingText` DocumentBody's heading overrides call, so the
 * outline (READ04-002) and the rendered anchors agree by construction.
 */
export function documentHeadings(markdown: string): DocumentHeading[] {
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .parse(markdown) as Root;
  const headings: DocumentHeading[] = [];

  visit(tree, "heading", (node: Heading) => {
    if (!isHeadingLevel(node.depth)) return;
    const text = node.children.map(textOf).join("");
    headings.push({
      level: node.depth,
      text,
      id: slugifyHeadingText(text),
    });
  });

  return headings;
}
