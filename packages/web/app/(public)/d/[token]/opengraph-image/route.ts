import { ImageResponse } from "@vercel/og";
// The committed OG subset font, embedded as bytes at BUILD time. `?inline`
// asks Vite to emit the asset as a base64 data URI so the Worker carries the
// font inline — the render performs zero runtime font I/O (the Satori tree
// references it only by family name, and the bytes below feed ImageResponse's
// `fonts` array). `vinext check` (91% compatible, no font/renderer issues)
// gate-passed before this route was authored.
// @ts-expect-error -- Vite `?inline` asset query: emits the .ttf as a base64 data URI (string); no ambient declaration exists for binary-asset queries
import ogFontDataUri from "@/assets/og/archivo-latin-650-subset.ttf?inline";
import { OGCard } from "@/components/og/OGCard";
import type { OGCardVariant } from "@/components/og/og-card-styles";
import { OG_FONT_FAMILY } from "@/components/og/og-card-styles";
import { OG_TOKENS } from "@/lib/og-card/tokens";
import {
  fetchPublicAsset,
  fetchPublicDocument,
} from "@/lib/public-reader/origin";
import {
  nominateHeroAsset,
  type OriginArticle,
  publishedInstantFromArticle,
  resolveUpdatedAt,
} from "@/lib/public-reader/unfurl";
import { CACHE_STATE_HEADER } from "@/proxy";

/**
 * `/d/[token]/opengraph-image` — the composed 1200x630 OG card route
 * (UC-READ-03, CAP-EDGE-01).
 *
 * This is a PLAIN App Router route handler (never the `opengraph-image.tsx`
 * file convention — that convention hides header ownership and risks
 * double-emitting `og:image` alongside READ03-001's `generateMetadata`).
 * The route OWNS its headers outright, ungated BY CONSTRUCTION: it sits
 * outside proxy.ts's matcher (exactly `/d/:token`, one segment) and outside
 * worker/index.ts's `/^\/d\/[^/]+$/` document post-processing, so the
 * versioned card URL carries an immutable pair while `/d/[token]` keeps its
 * 60s revocation posture.
 *
 * Every privileged hop rides `lib/public-reader/origin.ts`: the share-token
 * grammar gates whether a fetch is constructed at all, `env.server.ts`
 * attaches the CF Access tuple, and `fetchPublicDocument` /
 * `fetchPublicAsset` inherit the AbortSignal timeout — the ArticleDoc and the
 * hero bytes are never re-fetched here by any other path.
 *
 * Branch shape (mirrors the sibling asset route + proxy.ts's stamp
 * discipline, plus the presence-keyed immutable dimension):
 *   - versioned live (has `?v=`)  → 200 composed card, immutable pair, MISS|HIT
 *   - unversioned live            → 200 composed card, 60s pair, MISS|HIT
 *   - invalid token grammar       → cacheable empty 404, 60s pair, MISS|HIT
 *   - never-minted token          → 200 withdrawn-neutral card, 60s pair, MISS|HIT
 *   - origin outage / render fail → 502 no-store, NEITHER stamp
 */

// REDHAT CHG-002 (F-003): the versioned card URL keeps `immutable` semantics —
// its ?v= key now rotates on every mutation (CHG-001's trigger) — but the
// ADVERTISED TTL is bounded to 24h so a card cached while a document was live
// cannot serve its title for a year after the document is revoked. The old
// versioned URL stays reachable to whoever holds it; 86400 bounds how long
// worker caches, the CDN, and crawler caches honor it.
const IMMUTABLE_CACHE_CONTROL = "public, max-age=86400, immutable";
const IMMUTABLE_CDN_CACHE_CONTROL = "max-age=86400";
const PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const PUBLIC_CDN_CACHE_CONTROL = "max-age=60";
const ERROR_CACHE_CONTROL = "no-store";

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;

// REDHAT CHG-012 (F-005): the hero is buffered whole for satori, and workerd
// isolates cap at 128MB — an oversized first figure would otherwise fail every
// uncached render (Error 1102), and a non-image body can never compose. Bound
// the read and require an image/* content-type; beyond either, degrade to the
// no-hero variant (the route's calm path).
const MAX_HERO_BYTES = 8 * 1024 * 1024;

/**
 * vinext 1.0.0-beta.8's outer response finalizer stamps its RSC
 * flight-navigation `Vary` list onto every non-3xx, non-static response —
 * including nested route handlers like this one (the sibling asset route is
 * identically affected). The finalizer's only skip is the presence of the
 * `x-vinext-static-file` header; the worker entry (`worker/index.ts`) strips
 * that same Vary only for the single-segment `/d/<token>` document, which this
 * nested path cannot reach. Marking the response with an EMPTY static-file
 * signal makes the finalizer skip the stamp while the worker's
 * `resolveStaticAssetSignal` (which treats an empty signal as "no signal")
 * leaves this route's own body and headers intact — the card is identity-free
 * (zero Set-Cookie, zero Vary) without widening proxy.ts or touching worker/.
 */
const VINEXT_STATIC_FILE_HEADER = "x-vinext-static-file";
const STATIC_FILE_SIGNAL = "";

/** satori's `FontOptions.weight` is typed 100|…|900 but accepts any numeric
 * weight at runtime; the committed subset font is instantiated at
 * `OG_TOKENS.type.titleFontWeight` (650). */
type SatoriWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
const OG_FONT_WEIGHT = OG_TOKENS.type.titleFontWeight as SatoriWeight;

/** Decode a `data:` URI (base64) into a genuine ArrayBuffer. */
function dataUriToArrayBuffer(dataUri: string): ArrayBuffer {
  const comma = dataUri.indexOf(",");
  const base64 = comma >= 0 ? dataUri.slice(comma + 1) : dataUri;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** The committed subset font, decoded ONCE at module scope. */
const OG_FONT_DATA: ArrayBuffer = dataUriToArrayBuffer(ogFontDataUri);

/** Read a hero asset stream into an ArrayBuffer for Satori's `<img src>`,
 * bounded by MAX_HERO_BYTES (CHG-012): returns null — degrade to no-hero —
 * when the body exceeds the cap, instead of buffering unboundedly. */
async function streamToArrayBufferBounded(
  stream: ReadableStream<Uint8Array>,
): Promise<ArrayBuffer | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_HERO_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

/** The workerd Cache API surface (same structural probe as proxy.ts). */
type WorkersCache = {
  match(request: Request | URL | string): Promise<Response | undefined>;
  put(request: Request | URL | string, response: Response): Promise<void>;
};

function workersCache(): WorkersCache | undefined {
  return (globalThis as unknown as { caches?: { default?: WorkersCache } })
    .caches?.default;
}

/**
 * Compose one card and return its ImageResponse (streamed PNG, route-owned
 * headers NOT yet applied — the cache/stamp layer owns those).
 */
function renderCard(
  variant: OGCardVariant,
  title: string | undefined,
  heroImageData: ArrayBuffer | undefined,
): Response {
  const element = OGCard({
    variant,
    title,
    heroImageData,
    fontData: OG_FONT_DATA,
  });
  return new ImageResponse(element, {
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts: [
      {
        name: OG_FONT_FAMILY,
        data: OG_FONT_DATA,
        weight: OG_FONT_WEIGHT,
        style: "normal",
      },
    ],
  });
}

/** Route-owned cache header pair for a cacheable response. */
function cacheableHeaders(
  cacheControl: string,
  cdnCacheControl: string,
): Headers {
  const headers = new Headers();
  headers.set("Cache-Control", cacheControl);
  headers.set("Cloudflare-CDN-Cache-Control", cdnCacheControl);
  // Suppress vinext's RSC navigation Vary on this identity-free image surface.
  headers.set(VINEXT_STATIC_FILE_HEADER, STATIC_FILE_SIGNAL);
  return headers;
}

/** Cache key: versioned card URLs key on the pathname plus the SERVER-derived
 * card version (CHG-010) — never the request's `?v` string, which any client
 * can set to arbitrary values and thereby mint cache keys (or force renders)
 * on this ungated route. `?v` stays presence-only for the header choice. Every
 * 60s posture keys on the pathname alone so query parameters never fragment
 * the revocation cache. */
function cacheKey(url: URL, version: string | undefined): Request {
  const key =
    version !== undefined
      ? `${url.origin}/__og-image${url.pathname}?v=${encodeURIComponent(version)}`
      : `${url.origin}/__og-image${url.pathname}`;
  return new Request(key, { method: "GET" });
}

/**
 * Serve a cacheable response through the route's own `caches.default`,
 * mirroring proxy.ts's stamp discipline: the stored copy carries no stamp,
 * the returned copy is stamped MISS on fill / HIT on hit. The put is awaited
 * (this route has no waitUntil handle) so an immediate repeat observes HIT.
 */
async function serveCacheable(
  request: Request,
  version: string | undefined,
  build: () => Response | Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);
  const cache = workersCache();
  const key = cacheKey(url, version);

  if (cache) {
    try {
      const cached = await cache.match(key);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set(CACHE_STATE_HEADER, "HIT");
        return new Response(cached.body, {
          status: cached.status,
          statusText: cached.statusText,
          headers: hitHeaders,
        });
      }
    } catch (error) {
      console.error("[og-image] cache match failed:", error);
    }
  }

  const clean = await build();
  if (cache) {
    try {
      // Awaited so the stored entry exists before the MISS response lands.
      await cache.put(key, clean.clone());
    } catch (error) {
      console.error("[og-image] cache put failed:", error);
    }
  }

  const missHeaders = new Headers(clean.headers);
  missHeaders.set(CACHE_STATE_HEADER, "MISS");
  return new Response(clean.body, {
    status: clean.status,
    statusText: clean.statusText,
    headers: missHeaders,
  });
}

/**
 * Compose one card and wrap its rendered PNG body with the route-owned
 * headers (content-type image/png + the cache pair). The ImageResponse's own
 * headers are discarded — this route owns the cache posture outright.
 *
 * REDHAT CHG-009 (F-010): ImageResponse renders LAZILY inside its body
 * stream, so a satori/resvg failure surfaces only when the body is consumed.
 * Materialize the bytes HERE, inside the caller's guarded path: a failed
 * render throws before any header is attached, lands in GET's 502 no-store
 * branch, and is never stamped or cached — instead of escaping as a broken
 * 200 already carrying the immutable pair.
 */
async function composeCardResponse(
  variant: OGCardVariant,
  title: string | undefined,
  heroImageData: ArrayBuffer | undefined,
  heroId: string | undefined,
  cacheControl: string,
  cdnCacheControl: string,
): Promise<Response> {
  const rendered = renderCard(variant, title, heroImageData);
  const bytes = await new Response(rendered.body).arrayBuffer();
  const headers = cacheableHeaders(cacheControl, cdnCacheControl);
  headers.set("Content-Type", "image/png");
  // REDHAT CHG-004 (F-008): the machine-readable hero oracle — which asset the
  // card's right panel actually rendered (fileObjectId, or "none"), so the
  // card lane can pin nomination to the page's first figure instead of
  // trusting silence.
  headers.set("X-Holocron-Hero", heroId ?? "none");
  return new Response(bytes, { status: 200, headers });
}

/** No-store, bodyless 502 for an unreachable origin or a failed render —
 * never cached, never stamped. */
function unavailableResponse(): Response {
  return new Response(null, {
    status: 502,
    headers: { "Cache-Control": ERROR_CACHE_CONTROL },
  });
}

/** Cacheable, bodyless 404 for a grammar-invalid token (the sibling asset
 * route's notShared branch). */
function notSharedResponse(): Response {
  return new Response(null, {
    status: 404,
    headers: cacheableHeaders(PUBLIC_CACHE_CONTROL, PUBLIC_CDN_CACHE_CONTROL),
  });
}

/**
 * Resolve the hero for one live document: the first image node nominated
 * through READ03-001's `nominateHeroAsset`, riding `fetchPublicAsset` for the
 * bare fileObjectId. An absolute/non-local nomination (or an asset the origin
 * no longer serves) degrades to the no-hero variant — a broken hero renders
 * worse than no hero.
 */
async function resolveHero(
  token: string,
  markdown: string,
): Promise<
  | { variant: "hero"; heroImageData: ArrayBuffer; heroId: string }
  | { variant: "no-hero"; heroId: "none" }
> {
  const heroSrc = nominateHeroAsset(markdown, `/d/${token}/assets`);
  if (!heroSrc) return { variant: "no-hero", heroId: "none" };

  const prefix = `/d/${token}/assets/`;
  if (!heroSrc.startsWith(prefix))
    return { variant: "no-hero", heroId: "none" };

  const id = heroSrc.slice(prefix.length);
  const assetResult = await fetchPublicAsset(token, id);
  if (!assetResult.ok || !assetResult.body) {
    return { variant: "no-hero", heroId: "none" };
  }
  // CHG-012: a body satori cannot rasterise (svg, octet-stream) degrades
  // BEFORE it can turn every uncached render into a 502.
  if (!assetResult.contentType.startsWith("image/")) {
    await assetResult.body.cancel();
    return { variant: "no-hero", heroId: "none" };
  }

  const heroImageData = await streamToArrayBufferBounded(assetResult.body);
  if (!heroImageData) return { variant: "no-hero", heroId: "none" };

  return { variant: "hero", heroImageData, heroId: id };
}

async function handle(request: Request, token: string): Promise<Response> {
  const url = new URL(request.url);
  const versioned = url.searchParams.has("v");

  const documentResult = await fetchPublicDocument(token);
  if (!documentResult.ok) {
    if (documentResult.reason === "invalid-token") {
      // Grammar-invalid token: cacheable empty 404 under the 60s pair (TC-8).
      return await serveCacheable(request, undefined, () =>
        notSharedResponse(),
      );
    }
    if (documentResult.reason === "not-found") {
      // Never-minted token: the withdrawn-neutral card under the 60s pair —
      // calm, never 500, never a title (TC-7).
      return await serveCacheable(request, undefined, () =>
        composeCardResponse(
          "withdrawn",
          undefined,
          undefined,
          undefined,
          PUBLIC_CACHE_CONTROL,
          PUBLIC_CDN_CACHE_CONTROL,
        ),
      );
    }
    return unavailableResponse();
  }

  let article: OriginArticle;
  try {
    article = JSON.parse(documentResult.body) as OriginArticle;
  } catch {
    return unavailableResponse();
  }

  const title = typeof article.title === "string" ? article.title : "";
  const markdown = typeof article.content === "string" ? article.content : "";

  const hero = await resolveHero(token, markdown);

  const cacheControl = versioned
    ? IMMUTABLE_CACHE_CONTROL
    : PUBLIC_CACHE_CONTROL;
  const cdnCacheControl = versioned
    ? IMMUTABLE_CDN_CACHE_CONTROL
    : PUBLIC_CDN_CACHE_CONTROL;

  // CHG-010: the cache key's version component is derived SERVER-side from the
  // fetched article — the same resolveUpdatedAt value the head's og:image
  // advertises — so two requests differing only in their ?v share one cache
  // entry, and a client-chosen ?v can never fragment the cache.
  const cardVersion = resolveUpdatedAt(
    article,
    publishedInstantFromArticle(article),
  );

  return await serveCacheable(
    request,
    versioned ? cardVersion : undefined,
    () =>
      composeCardResponse(
        hero.variant,
        title,
        hero.variant === "hero" ? hero.heroImageData : undefined,
        hero.heroId,
        cacheControl,
        cdnCacheControl,
      ),
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  try {
    return await handle(request, token);
  } catch (error) {
    // A render/parse failure is answered calm (502 no-store), never a 500.
    console.error("[og-image] card render failed:", error);
    return unavailableResponse();
  }
}
