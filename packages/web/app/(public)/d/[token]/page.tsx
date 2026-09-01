import { notFound } from "next/navigation";

import { PublicReaderScreen } from "@/components/screens/PublicReaderScreen";
import { getOriginAccessHeaders, getOriginBaseUrl } from "@/lib/env.server";
import { isOriginShareToken } from "@/lib/share-token";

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
 * The hop itself follows `lib/public-reader/origin.ts` (SEC-001 posture):
 * the share-token grammar gates whether an origin fetch is constructed at
 * all, and `lib/env.server.ts` is the only module that touches the CF Access
 * credential tuple. That client requests the incumbent HTML representation
 * (`Accept: text/html`, consumed by the cutover baseline); this route needs
 * the raw markdown shape, so it requests the content-negotiated JSON branch
 * of the same `GET /article/:shareToken` endpoint (PLAT-003) through the same
 * boundary modules. A hostile or malformed answer never reaches the reader.
 */

const ORIGIN_TIMEOUT_MS = 10_000;

/** The raw origin `ArticleDoc` (PLAT-003): no rendered HTML, no markdown rewriting. */
type OriginArticle = {
  title?: unknown;
  content?: unknown;
  category?: unknown;
  date?: unknown;
  createdAt?: unknown;
  researchType?: unknown;
};

/**
 * Fetch the origin article for a valid token. Returns `null` for the
 * withdrawn branch (invalid token grammar or origin 404) and throws for the
 * outage branch (missing binding, unreachable origin, non-200, non-JSON).
 */
async function fetchOriginArticle(
  token: string,
): Promise<OriginArticle | null> {
  // A valid token is NOT authorization — this only gates whether the
  // privileged origin URL is ever formed (SEC-001). Invalid grammar gets the
  // withdrawn state with no origin request.
  if (!isOriginShareToken(token)) return null;

  const baseUrl = getOriginBaseUrl();
  const accessHeaders = getOriginAccessHeaders();
  if (!baseUrl || !accessHeaders) {
    throw new Error("public reader origin is unavailable");
  }

  const headers = new Headers(accessHeaders);
  headers.set("Accept", "application/json");

  let originRes: Response;
  try {
    originRes = await fetch(`${baseUrl}/article/${encodeURIComponent(token)}`, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
    });
  } catch {
    throw new Error("public reader origin is unavailable");
  }

  if (originRes.status === 404) return null;
  if (originRes.status !== 200) {
    throw new Error("public reader origin is unavailable");
  }

  try {
    return (await originRes.json()) as OriginArticle;
  } catch {
    throw new Error("public reader origin is unavailable");
  }
}

/**
 * The documented origin → `PublicReaderScreen` mapping. Everything is a pure
 * function of the origin response — no fabricated defaults:
 *
 *  - `markdown`   the raw origin markdown body, rendered verbatim once by
 *                 the shared `DocumentBody` renderer (no invented figures);
 *  - `assetBase`  derived from the share token itself, so document-local
 *                 image references resolve to `/d/<token>/assets/<id>`;
 *  - `publisher`  the public publisher identity. The origin ArticleDoc has
 *                 no per-author field; the public page publishes under the
 *                 system identity, matching the origin's own "Shared from
 *                 Holocron" attribution;
 *  - `publishedAt` the origin `date`, else the origin `createdAt` epoch, as
 *                 an absolute ISO instant (PRD: absolute is the fact);
 *  - `readingTime` / `wordCount` computed from the origin body (200 wpm).
 */
function publicReaderProps(
  article: OriginArticle,
  token: string,
): React.ComponentProps<typeof PublicReaderScreen> {
  const markdown = typeof article.content === "string" ? article.content : "";
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  const publishedFrom =
    typeof article.date === "string" && article.date.trim().length > 0
      ? article.date
      : typeof article.createdAt === "number"
        ? article.createdAt
        : 0;

  return {
    markdown,
    assetBase: `/d/${token}/assets`,
    publisher: "Holocron",
    publishedAt: new Date(publishedFrom).toISOString(),
    category: typeof article.category === "string" ? article.category : "",
    readingTime: `${Math.max(1, Math.ceil(words / 200))} min`,
    wordCount: `${words.toLocaleString("en-US")} words`,
  };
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
