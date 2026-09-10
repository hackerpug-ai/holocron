import type { Metadata } from "next";

import { resolveAssetSrc } from "@/lib/document-body/resolve-asset-src";

/**
 * The one pure unfurl-head derivation for `/d/[token]` (READ03-001).
 *
 * `deriveUnfurlMeta` computes the whole head with ZERO I/O: it receives the
 * already-fetched origin `ArticleDoc` plus the serving-request origin, and
 * maps them onto a first-class `Metadata` object. `generateMetadata` (in
 * `app/(public)/d/[token]/page.tsx`) reuses the page's single origin fetch and
 * maps through it — one fetch, one derivation, no second privileged hop.
 *
 * Serialization contract (`10-technical-requirements/07-ui-infrastructure.md`
 * and the DESIGN note): og:* fields serialize as `property=` and twitter:*
 * fields as `name=` via the first-class `openGraph` / `twitter` fields;
 * `article:published_time` rides `openGraph.publishedTime` (NOT
 * `metadata.other`, which would emit `name=` and break the `property=` grep);
 * canonical rides `alternates.canonical`. Next does NOT derive
 * `twitter:title`/`twitter:description` from `openGraph`, so both tag families
 * are fed from this one module's strings.
 */

/**
 * The raw origin `ArticleDoc` (PLAT-003), carried over from the page so both
 * the renderer and the head share one type and one read.
 */
export type OriginArticle = {
  title?: unknown;
  content?: unknown;
  category?: unknown;
  date?: unknown;
  createdAt?: unknown;
  researchType?: unknown;
  publishedAt?: unknown;
  updatedAt?: unknown;
};

/**
 * PUBLIC_DOCS_ORIGIN override seam — present but EMPTY until Sprint 06's
 * cutover. When set (e.g. `https://docs.holocrnlib.com`), it replaces the
 * serving-request origin for `og:url`, `rel=canonical` and the composed
 * `og:image` URL. Until then the head derives those URLs from the serving
 * request (the harness origin `http://127.0.0.1:8788`).
 */
const PUBLIC_DOCS_ORIGIN = process.env.PUBLIC_DOCS_ORIGIN;

/** The published-instant cascade, shared with the page renderer so the og
 * instant and the page's `<time datetime>` read ONE source (never two). */
export function publishedInstantFromArticle(article: OriginArticle): Date {
  const publishedFrom =
    typeof article.publishedAt === "string" &&
    article.publishedAt.trim().length > 0
      ? article.publishedAt
      : typeof article.date === "string" && article.date.trim().length > 0
        ? article.date
        : typeof article.createdAt === "number"
          ? article.createdAt
          : 0;
  return new Date(publishedFrom);
}

/** The origin `updatedAt` (PLAT-010 / CHG-001), the immutable `?v=` key for the
 * card URL; falls back to the page clock so the key is never empty. Exported so
 * the card route derives its cache-key version from the SAME value the head
 * advertises (CHG-010) — the client's ?v is never trusted. */
export function resolveUpdatedAt(
  article: OriginArticle,
  publishedInstant: Date,
): string {
  const updatedAt =
    typeof article.updatedAt === "string" && article.updatedAt.trim().length > 0
      ? article.updatedAt
      : publishedInstant.toISOString();
  return updatedAt;
}

/**
 * Reduce markdown to prose for the description: drop code fences, inline
 * code, raw HTML (including `<script>` bodies), images and heading lines;
 * keep link labels but drop their URLs; strip emphasis and list markers; then
 * collapse whitespace. A `javascript:`-URL link/image never leaks its URL —
 * only the label survives, so a hostile corpus contributes zero `alert(`.
 */
function stripMarkdownToProse(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]+`/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*#{1,6}\s+.*$/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[*\-+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The 60-200 character sentence-bounded description. Trims the opening prose
 * at the last sentence boundary inside the 200-char window (never mid-word),
 * and never returns the title, an empty string, or a placeholder.
 *
 * REDHAT CHG-013: a terminator only CUTS when it ends something — followed by
 * whitespace or the end of the window. A decimal point inside a number
 * ("cost 3.5M"), a file name, or an abbreviation can no longer truncate the
 * description mid-sentence; the scan walks back to the last real boundary and
 * falls through to the space-cut otherwise. Exported for the pure unit check.
 */
export function sentenceBoundedDescription(
  prose: string,
  title: string,
): string {
  const MAX = 200;
  const window = prose.slice(0, MAX);

  let cut = -1;
  for (let i = window.length - 1; i >= 0; i--) {
    const ch = window[i];
    if (ch === "." || ch === "!" || ch === "?") {
      const next = window[i + 1];
      if (i + 1 === window.length || (next !== undefined && /\s/.test(next))) {
        cut = i;
        break;
      }
    }
  }

  let result = cut >= 0 ? window.slice(0, cut + 1).trim() : window.trim();
  if (cut < 0) {
    const space = result.lastIndexOf(" ");
    result = (space > 0 ? result.slice(0, space) : result).trim();
  }

  if (result.length === 0 || result === title) {
    result = window.trim();
  }
  return result;
}

/**
 * The shared hero nomination: the document's first image node, resolved
 * through the SAME `resolveAssetSrc` pass the body's `<img src>` uses, so the
 * card can never point at an asset the page itself does not serve.
 */
export function nominateHeroAsset(
  markdown: string,
  assetBase: string,
): string | null {
  const markdownImage = /!\[[^\]]*\]\(([^)]+)\)/.exec(markdown);
  if (markdownImage) {
    const src = (markdownImage[1] ?? "").trim().split(/\s+/)[0];
    if (src) return resolveAssetSrc(src, assetBase);
  }
  const htmlImage = /<img[^>]*\bsrc=["']([^"']+)["']/.exec(markdown);
  if (htmlImage?.[1]) return resolveAssetSrc(htmlImage[1], assetBase);
  return null;
}

export type DeriveUnfurlMetaInput = {
  article: OriginArticle;
  token: string;
  servingOrigin: string;
};

/**
 * Derive the complete unfurl head for one fetched document. Pure: no I/O, no
 * request-time APIs — everything is a function of `article` and
 * `servingOrigin`.
 */
export function deriveUnfurlMeta({
  article,
  token,
  servingOrigin,
}: DeriveUnfurlMetaInput): Metadata {
  const override = PUBLIC_DOCS_ORIGIN?.trim();
  const origin =
    override && override.length > 0
      ? override.replace(/\/+$/, "")
      : servingOrigin;

  const title = typeof article.title === "string" ? article.title : "";
  const markdown = typeof article.content === "string" ? article.content : "";

  const publishedInstant = publishedInstantFromArticle(article);
  const publishedTime = publishedInstant.toISOString();
  const updatedAt = resolveUpdatedAt(article, publishedInstant);

  const description = sentenceBoundedDescription(
    stripMarkdownToProse(markdown),
    title,
  );

  const pageUrl = `${origin}/d/${token}`;
  // CHG-005: the version value is query data — encode it. The value is always
  // an ISO instant today, but an un-encoded `+00:00`-style offset would decode
  // as a space and silently corrupt the version-equality key.
  const imageUrl = `${origin}/d/${token}/opengraph-image?v=${encodeURIComponent(updatedAt)}`;

  return {
    title,
    description,
    alternates: { canonical: pageUrl },
    openGraph: {
      type: "article",
      title,
      description,
      url: pageUrl,
      images: [imageUrl],
      publishedTime,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}
