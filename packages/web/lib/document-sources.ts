import type {
  FootnoteDefinition,
  Link,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import type { SourceListEntry } from "@/components/SourceList";

function textOf(node: RootContent | PhrasingContent): string {
  if (node.type === "text") return node.value;
  if ("children" in node) {
    return (node.children as RootContent[]).map(textOf).join("");
  }
  return "";
}

/**
 * Citation source syntax (2026-08-30 decision, GFM footnotes — no bespoke
 * parser, no extra dependency beyond remark-gfm, which is already required
 * for tables): `word[^1]` inline, `[^1]: [Title](https://…)` at the bottom.
 * A footnote definition with no link falls back to its own text as the
 * title with no href.
 *
 * KNOWN SIMPLIFICATION: entries are returned in markdown declaration order.
 * GFM numbers footnotes by first-reference order instead, which only
 * diverges when footnotes are declared out of the order they're cited —
 * uncommon in practice, but a real edge case, not silently assumed away.
 */
export function extractDocumentSources(markdown: string): SourceListEntry[] {
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .parse(markdown) as Root;
  const entries: SourceListEntry[] = [];

  visit(tree, "footnoteDefinition", (node: FootnoteDefinition) => {
    let href: string | undefined;
    let linkText: string | undefined;
    visit(node, "link", (link: Link) => {
      if (href === undefined) {
        href = link.url;
        linkText = textOf(link);
      }
    });
    const fullText = node.children.map(textOf).join(" ").trim();
    entries.push({
      id: `user-content-fn-${node.identifier}`,
      href: href ?? "#",
      title: linkText || fullText || node.identifier,
    });
  });

  return entries;
}
