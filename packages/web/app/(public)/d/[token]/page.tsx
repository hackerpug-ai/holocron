import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PublicReaderScreen } from "@/components/screens/PublicReaderScreen";
import { getPublicDocsOrigin } from "@/lib/env.server";
import { fetchPublicDocument } from "@/lib/public-reader/origin";
import {
  deriveUnfurlMeta,
  type OriginArticle,
  publishedInstantFromArticle,
} from "@/lib/public-reader/unfurl";

/**
 * `/d/[token]` — the public document route (UC-READ-01).
 *
 * The Server Component fetches the document from the platform origin at
 * request time and maps the origin `ArticleDoc` JSON onto the
 * `PublicReaderScreen` props. Routing contract (`10-routing.md`):
 *
 *  - origin 404 (absent or revoked token)  → `notFound()` → the sibling
 *    `not-found.tsx` withdrawn state at HTTP 404. Never a second,
 *    hand-rendered withdrawn state.
 *  - unreachable origin / bad answer       → throw → the sibling `error.tsx`.
 *    A transiently sleeping device must not be cached as "withdrawn".
 *
 * Every privileged hop crosses `lib/public-reader/origin.ts` (SEC-001):
 * the share-token grammar gates whether an origin fetch is constructed at
 * all, and `lib/env.server.ts` is the only module that touches the CF Access
 * credential tuple. The page requests the content-negotiated JSON branch of
 * `GET /article/:shareToken` (PLAT-003). A hostile or malformed answer never
 * reaches the reader.
 */

/** Matches the origin HTML footer identity (`articleHtml`: Shared from Holocron). */
const PUBLIC_READER_PUBLISHER = "Shared from Holocron";

/**
 * The public publication-date label formatter. Constructed ONCE at module
 * scope (not per request) and pinned to `timeZone: 'UTC'`. `publishedAt` is a
 * timestamptz, so a runtime west of UTC would otherwise render a
 * `2026-03-12` instant as `11 March 2026` — a valid-looking wrong date that a
 * substring match would pass. `en-GB` day-month-year order produces the PRD's
 * `12 March 2026` literal exactly.
 */
const PUBLIC_READER_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** The raw origin `ArticleDoc` (PLAT-003) shape is shared with the unfurl head
 * via `lib/public-reader/unfurl.ts` so the page renderer and the head read one
 * type and one cascade. */

/**
 * Fetch the origin article for a valid token. Returns `null` for the
 * withdrawn branch (invalid token grammar or origin 404) and throws for the
 * outage branch (missing binding, unreachable origin, non-200, non-JSON).
 *
 * Wrapped in React `cache()` so `generateMetadata` and the page component
 * share one origin fetch per request for SEQUENTIAL repeats. `cache()` alone
 * is NOT sufficient under the vinext worker runtime: the metadata render and
 * the body render hold separate `cache()` scopes, so two CONCURRENT first
 * callers each miss and each open a privileged hop (FIX-EDGE-004-1). The hop
 * itself is therefore single-flighted inside `fetchPublicDocument`
 * (lib/public-reader/origin.ts): request-scoped, the in-flight promise shared
 * by the head and the body — exactly one `GET /article/<token>` per request.
 */
const fetchOriginArticle = cache(
  async (token: string): Promise<OriginArticle | null> => {
    const result = await fetchPublicDocument(token);
    if (!result.ok) {
      if (result.reason === "invalid-token" || result.reason === "not-found") {
        return null;
      }
      throw new Error("public reader origin is unavailable");
    }
    try {
      return JSON.parse(result.body) as OriginArticle;
    } catch {
      throw new Error("public reader origin is unavailable");
    }
  },
);

/**
 * The documented origin → `PublicReaderScreen` mapping. Everything is a pure
 * function of the origin response — no fabricated defaults:
 *
 *  - `title`      the origin `title`, verbatim and untruncated. The public
 *                 `<h1>` text is exactly `documents.title`, the same source
 *                 Sprint 03's `og:title` reads — one source, not two;
 *  - `markdown`   the raw origin markdown body, rendered verbatim once by
 *                 the shared `DocumentBody` renderer (no invented figures);
 *  - `assetBase`  derived from the share token itself, so document-local
 *                 image references resolve to `/d/<token>/assets/<id>`;
 *  - `publisher`  the public publisher identity. The origin ArticleDoc has
 *                 no per-author field; the public page publishes the same
 *                 system identity the origin HTML footer emits
 *                 (`<footer>Shared from Holocron</footer>`);
 *  - `publishedAt` the origin `publishedAt` instant (PLAT-006), else the
 *                 origin `date`, else the origin `createdAt` epoch, as an
 *                 absolute ISO instant (PRD: absolute is the fact);
 *  - `publishedAtLabel` the same instant rendered as `12 March 2026` with
 *                 `Intl.DateTimeFormat(..., { timeZone: 'UTC' })` — the human
 *                 label paired with the machine-readable `publishedAt`;
 *  - `readingTime` / `wordCount` computed from the origin body (200 wpm).
 */
function publicReaderProps(
  article: OriginArticle,
  token: string,
): React.ComponentProps<typeof PublicReaderScreen> {
  const markdown = typeof article.content === "string" ? article.content : "";
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  const title = typeof article.title === "string" ? article.title : "";
  const publishedInstant = publishedInstantFromArticle(article);

  return {
    title,
    markdown,
    assetBase: `/d/${token}/assets`,
    publisher: PUBLIC_READER_PUBLISHER,
    publishedAt: publishedInstant.toISOString(),
    publishedAtLabel: PUBLIC_READER_DATE_FORMATTER.format(publishedInstant),
    category: typeof article.category === "string" ? article.category : "",
    readingTime: `${Math.max(1, Math.ceil(words / 200))} min`,
    wordCount: `${words.toLocaleString("en-US")} words`,
  };
}

/**
 * The head's canonical origin (`og:url` / `rel=canonical` / `og:image` base),
 * resolved PER REQUEST (EDGE-005): the canonical public origin binding via
 * `getPublicDocsOrigin()` — the proven per-call `cloudflare:workers` binding
 * accessor in `lib/env.server.ts` — falling back to the serving-request
 * origin when the binding is absent. With the binding set, the head is a
 * constant of the document: no `Host` or `X-Forwarded-Proto` reflection can
 * bend it (red-hat F-006 closed structurally).
 */
async function canonicalOrigin(): Promise<string> {
  return getPublicDocsOrigin() ?? (await requestOrigin());
}

/** The serving-request origin (`http://127.0.0.1:8788` on the harness),
 * derived from the request's own `host` and scheme — the fallback the head
 * degrades to when `PUBLIC_DOCS_ORIGIN` is not bound. */
async function requestOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "127.0.0.1:8788";
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/**
 * The derived unfurl head (UC-READ-03). Reuses the page's ONE origin fetch via
 * the memoized `fetchOriginArticle` — never a second privileged hop — and maps
 * the result through the pure `deriveUnfurlMeta`. An absent or revoked token
 * fabricates nothing: the withdrawn branch returns only a truthful tab title
 * — the root layout's plain-string title has no template, so the literal
 * renders verbatim — and never reaches `deriveUnfurlMeta`, keeping the
 * withdrawn head free of og:/twitter: tags.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const article = await fetchOriginArticle(token);
  if (!article) return { title: "This document is no longer shared" };
  return deriveUnfurlMeta({
    article,
    token,
    servingOrigin: await canonicalOrigin(),
  });
}

export default async function PublicReaderPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const article = await fetchOriginArticle(token);

  // Absent or revoked document: the framework's own withdrawn state at 404.
  if (!article) notFound();

  const props = publicReaderProps(article, token);

  return (
    <article>
      <PublicReaderScreen {...props} />
    </article>
  );
}
