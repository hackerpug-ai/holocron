import { Children, isValidElement, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Citation } from "@/components/Citation";
import { Figure } from "@/components/molecules/Figure";
import { HeadingAnchor } from "@/components/molecules/HeadingAnchor";
import { SourceList } from "@/components/SourceList";
import { extractDocumentSources } from "@/lib/document-sources";

type DocumentBodyProps = {
  markdown: string;
  assetBase: string;
};

function flattenText(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") {
        return String(child);
      }
      if (isValidElement(child)) {
        return flattenText((child.props as { children?: ReactNode }).children);
      }
      return "";
    })
    .join("");
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-+|-+$)/g, "") || "section"
  );
}

function resolveAssetSrc(src: string, assetBase: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${assetBase.replace(/\/$/, "")}/${src.replace(/^\//, "")}`;
}

/**
 * The single reading-column renderer shared by `/d/[token]` (public) and
 * `/library/[documentId]` (authed) — props exactly `{ markdown, assetBase }`,
 * no className/style/children/variant, per `07-ui-infrastructure.md`.
 *
 * ZERO CLIENT JAVASCRIPT — no `"use client"`, no hooks — matching the public
 * tree's constraint (`:202`, `:434`) and `Figure`/`HeadingAnchor`'s own
 * BLK-08 rebuild. Tables render as plain `<table>` markup rather than
 * `@/components/ui/table`, which is itself a `"use client"` file (recorded
 * in `manifest.json`'s `component_contract_overrides.DocumentBody`).
 *
 * Citation syntax is GFM footnotes (`word[^1]`, `[^1]: [Title](url)` —
 * confirmed 2026-08-30, no bespoke parser). remark-gfm/remark-rehype emit
 * `data-footnote-ref` / `data-footnote-backref` on generated anchors and
 * `data-footnotes` on the generated section; this component intercepts
 * those to render `Citation` / `SourceList` instead, using a separate
 * lightweight parse pass (`extractDocumentSources`) to build the source
 * list.
 */
export function DocumentBody({ markdown, assetBase }: DocumentBodyProps) {
  const sources = extractDocumentSources(markdown);
  let figureIndex = 0;

  // The img component override, declared as a named local so the `p`
  // override below can identify — by exact function identity, stable under
  // minification — paragraphs whose sole content is one rendered figure.
  const renderFigure: Components["img"] = ({ src, alt, title }) => {
    if (!src || typeof src !== "string") return null;
    const id = `fig-${figureIndex}`;
    const isFirst = figureIndex === 0;
    figureIndex += 1;

    let resolvedTitle = title ?? undefined;
    let fullBleed = false;
    if (resolvedTitle?.includes("#wide")) {
      fullBleed = true;
      resolvedTitle = resolvedTitle.replace(/#wide/g, "").trim() || undefined;
    }

    let caption: string | undefined;
    let resolvedAlt = alt ?? "";
    if (resolvedTitle) {
      caption = resolvedTitle;
    } else if (alt) {
      caption = alt;
      resolvedAlt = "";
    }

    return (
      <Figure
        alt={resolvedAlt}
        caption={caption}
        first={isFirst}
        fullBleed={fullBleed}
        id={id}
        src={resolveAssetSrc(src, assetBase)}
      />
    );
  };

  const components: Components = {
    p: ({ children }) => {
      // react-markdown wraps a lone image in a paragraph, which makes the
      // rendered <p> — not the <figure> — the reading grid's item, so the
      // landed named-track selectors (`tokens.css`: `.reading-column >
      // .typeset > figure[data-full-bleed] { grid-column: full }`) never
      // match and the authored full-bleed breakout cannot happen at any
      // viewport. A paragraph whose sole content is the rendered Figure is
      // unwrapped: the figure takes the paragraph's place as a direct grid
      // child on the named tracks. The child's element type is the img
      // override above (the figure itself renders one level down), so the
      // identity test targets that function — never the Figure component.
      // Prose paragraphs — anything with more than that one element — are
      // untouched.
      const sole = Children.toArray(children);
      if (
        sole.length === 1 &&
        isValidElement(sole[0]) &&
        sole[0].type === renderFigure
      ) {
        return sole[0];
      }
      return <p>{children}</p>;
    },
    h2: ({ children }) => {
      const id = slugify(flattenText(children));
      return (
        <h2
          className="group scroll-mt-[calc(var(--rail-h)+var(--space-6))] text-h2"
          id={id}
        >
          {children}
          <HeadingAnchor headingId={id} />
        </h2>
      );
    },
    blockquote: ({ children }) => (
      <blockquote className="border-paper-rule border-l-[3px] pl-4 text-paper-ink-muted not-italic">
        {children}
      </blockquote>
    ),
    a: (props) => {
      const raw = props as Record<string, unknown>;
      const href = typeof props.href === "string" ? props.href : "#";
      if ("data-footnote-ref" in raw) {
        const index = Number(flattenText(props.children));
        return (
          <Citation
            href={href}
            id={`cite-${href.replace(/^#/, "")}`}
            index={Number.isNaN(index) ? 0 : index}
          />
        );
      }
      if ("data-footnote-backref" in raw) {
        // Suppressed — SourceList renders its own "↩" back-link.
        return null;
      }
      return (
        <a className="[overflow-wrap:anywhere]" href={href}>
          {props.children}
        </a>
      );
    },
    section: (props) => {
      const raw = props as Record<string, unknown>;
      if ("data-footnotes" in raw) {
        // Suppressed — this component renders its own SourceList below.
        return null;
      }
      return <section>{props.children}</section>;
    },
    code: ({ children, className }) => (
      <code className={`${className ?? ""} [overflow-wrap:anywhere]`}>
        {children}
      </code>
    ),
    // Plain markup, not @/components/ui/table — see the component-contract
    // override note above.
    table: ({ children }) => (
      <div className="overflow-x-auto">
        <table className="w-full text-body tabular-nums">{children}</table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className="border-paper-rule border-b">{children}</thead>
    ),
    tbody: ({ children }) => <tbody>{children}</tbody>,
    tr: ({ children }) => (
      <tr className="border-paper-rule border-b">{children}</tr>
    ),
    th: ({ children }) => (
      <th className="px-2 py-1.5 text-left font-semibold">{children}</th>
    ),
    td: ({ children }) => <td className="px-2 py-1.5">{children}</td>,
    img: renderFigure,
  };

  return (
    <div className="typeset measure">
      <Markdown
        components={components}
        rehypePlugins={[[rehypeSanitize, defaultSchema]]}
        remarkPlugins={[remarkGfm]}
      >
        {markdown}
      </Markdown>
      {sources.length > 0 && <SourceList entries={sources} />}
    </div>
  );
}
