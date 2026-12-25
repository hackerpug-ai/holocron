// FIX-EDGE-006-1: workerd's virtual module, the same accessor
// `lib/env.server.ts` uses, read for the self service binding. Resolved at
// bundle time by the vinext/@cloudflare build and `wrangler dev`; no
// `@cloudflare/workers-types` package is installed in this workspace, so the
// specifier carries an expect-error plus a local shape (same convention as
// `lib/env.server.ts`).
// @ts-expect-error -- workerd virtual module; typed locally below
import { env } from "cloudflare:workers";
import { getSessionCookie } from "better-auth/cookies";
import {
  type NextFetchEvent,
  type NextRequest,
  NextResponse,
} from "next/server";
import { getArchiveBinding } from "./lib/env.server";
import { tryAgainResponse } from "./lib/public-reader/try-again-page";

/**
 * Public cache & privacy boundary — Next 16's `proxy.ts` (the renamed
 * `middleware.ts`).
 *
 * Route contract (`10-routing.md`):
 *   - `/d/[token]` carries `Cache-Control: public, max-age=60, s-maxage=60`
 *     and `Cloudflare-CDN-Cache-Control: max-age=60`, asserted by
 *     `next.config.ts` headers() and written to `caches.default` by THIS file
 *     for status 200 (also 404 on device-backed readers) and only for app render
 *     content types (`text/html` / `text/x-component`), so an edge error
 *     interstitial can never poison the public cache (FIX-EDGE-006-1).
 *     Archive withdrawals keep the browser policy but tell Cloudflare
 *     not to store the page and carry no cache-state stamps.
 *   - Public document responses are identity-free: Set-Cookie is stripped at
 *     this boundary, the cache-fill render is issued WITHOUT request
 *     credentials, and the cached document can never carry per-request
 *     identity state. vinext 1.0.0-beta.8's outer response finalizer stamps
 *     `Vary:` (its RSC flight-navigation list) onto document responses; the
 *     custom Worker entry (`worker/index.ts`) strips that header on the
 *     client-facing `/d/<token>` surface so the gate's "prints 0" oracle
 *     for Set-Cookie and Vary holds. This boundary still guarantees the
 *     response carries no identity state: nothing here varies by user,
 *     session, or cookie. The cache key is pathname-only because this
 *     surface serves one identity-free HTML representation.
 *   - A failure (origin outage, 5xx, or a 200/404 that is not a page) is
 *     transient: the visitor gets the one try-again page, 502 `Cache-Control:
 *     no-store`, never written to the cache. A cached error would hide a live
 *     document behind a stale failure (and mask device wake-ups).
 *
 * Matcher rules (critical constraint): the matcher below is a POSITIVE
 * allowlist. NEVER convert it to a negative lookahead — `/((?!api|_next|d).*)`
 * silently ungates every path beginning with the letter `d`, gating or
 * ungating the wrong half of the product (`08-technical-risks.md` risk 15).
 * `/d/**` enters this proxy only through the public-document branch and can
 * never reach the protected-operator branch.
 */

/**
 * The workerd Cache API surface used here. `caches.default` is a
 * Workers-runtime global (not part of the DOM lib typings), so it is probed
 * structurally instead of assumed; when it is unavailable the boundary still
 * enforces its header guarantees and loudly logs the degraded write.
 */
type WorkersCache = {
  match(request: Request | URL | string): Promise<Response | undefined>;
  put(request: Request | URL | string, response: Response): Promise<void>;
};

function workersCache(): WorkersCache | undefined {
  return (globalThis as unknown as { caches?: { default?: WorkersCache } })
    .caches?.default;
}

/**
 * Marks this proxy's own cache-fill subrequest so it renders without
 * re-entering the boundary (loop guard) and without participating in caching
 * (fill is the boundary's job, once, from the original request).
 *
 * Exported since FIX-VARY-MASKING: the custom Worker entry
 * (`worker/index.ts`) re-enters through this same header on the loop-back
 * fill render and must recognize it — one shared wire constant, not two.
 */
export const INNER_RENDER_HEADER = "x-holocron-inner-render";

/**
 * Marks the edge-cache state of the public document response so a client can
 * OBSERVE 'this response came from a cold cache' (MISS on the fill path) or
 * 'served from caches.default' (HIT on the hit path), instead of the harness
 * merely ARRANGING that knowledge out-of-band. Absence is the signal that the
 * response never participated in caching (the 3xx and transient-failure
 * branches stamp neither). One shared wire constant, mirroring
 * INNER_RENDER_HEADER's treatment in this file.
 *
 * The value is derived per-request from the branch taken — it is never read
 * out of storage and never cached in a module variable.
 */
export const CACHE_STATE_HEADER = "x-holocron-cache";

/**
 * RDR-003 — which Worker version produced this response.
 *
 * A candidate entered at 0% must be judged on its own render, and the only party
 * that can attest which version answered is the Worker itself: Cloudflare routes
 * a version-override request by percentages when the override is not applied
 * (docs: "Verify that version overrides were applied"), so a probe that trusts a
 * 200 would promote a build nobody rendered. Every `/d/` response this file
 * returns carries this header, and the promotion script accepts a candidate only
 * on a response whose value equals the candidate's own id.
 *
 * Derived per response from the `CF_VERSION_METADATA` binding, never from the
 * request, and absent where the binding is absent (bindings-less dev stacks).
 *
 * Private to this file: the reader's copy of the literal lives in
 * `scripts/lib/canary.mjs`, where `readCanary` reads the header back, so an
 * `export` here would name a second, non-shared owner of the wire literal.
 */
const VERSION_HEADER = "x-holocron-version";

/**
 * Cloudflare's version-override request header (a Dictionary Structured Header
 * whose key is the Worker name). Set on the `env.SELF` cache-fill subrequest only:
 * a service-binding subrequest carries an override only when the header is on it,
 * so a candidate's page must be rendered by the candidate or its check is a lie.
 */
const VERSION_OVERRIDES_HEADER = "cloudflare-workers-version-overrides";

/** The Worker's name as the version-override dictionary keys it (`wrangler.jsonc` name). */
const WORKER_NAME = "holocron-web";

/**
 * The self service binding (wrangler.jsonc `services`, name fixed here).
 * Real edge refuses a same-zone `fetch(request.url, …)` with the interstitial
 * `error code: 1042`, so the cache-fill render re-enters this same Worker
 * through `env.SELF.fetch(...)` instead — permitted by real edge, and it
 * preserves the INNER_RENDER_HEADER contract verbatim (headers travel the
 * binding untouched). Absent (or malformed) when the binding is not
 * configured, in which case the fill falls back to the plain fetch that
 * workerd-localhost permits — the fallback is a dev shape, never an excuse:
 * the deployed config must carry the binding.
 */
interface WorkerBindings {
  SELF?: { fetch: (request: Request) => Promise<Response> };
  PUBLIC_DOCS_ORIGIN?: string;
  /**
   * RDR-003: the version metadata binding (`wrangler.jsonc`
   * `version_metadata.binding`). Cloudflare resolves it per invocation to the
   * version that is serving THIS request, so a candidate entered at 0% and
   * probed through `Cloudflare-Workers-Version-Overrides` reads its own id —
   * never the id of the version that serves readers. Absent on a bindings-less
   * dev stack, where the boundary keeps today's behavior exactly.
   */
  CF_VERSION_METADATA?: { id?: string; tag?: string; timestamp?: string };
}

function selfRenderBinding(): WorkerBindings["SELF"] | undefined {
  const binding = (env as WorkerBindings).SELF;
  return binding && typeof binding.fetch === "function" ? binding : undefined;
}

/**
 * The Worker version serving this request, from the binding — never from the
 * request.
 *
 * RDR-003 pins two things to it: the `caches.default` key (so a candidate can
 * neither read nor fill the pages production has cached) and the `env.SELF`
 * render subrequest (so a candidate's page is rendered by the candidate, not by
 * the version that still has 100% of reader traffic). The client cannot influence
 * either: the binding is resolved by the runtime from the script that is running,
 * while a request header would be attacker-chosen.
 *
 * Null when the binding is absent (a bindings-less dev stack) or carries no id:
 * every consumer then keeps the pre-RDR-003 behavior, so the local public-cache
 * suites and `scripts/verify-public-cache.mjs` behave as they do today.
 */
function servingVersionId(): string | null {
  const id = (env as WorkerBindings).CF_VERSION_METADATA?.id;
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The canonical document origin (FIX-EDGE-006-1): the bindings-backed
 * `PUBLIC_DOCS_ORIGIN` var — the literal canonical public origin pinned by
 * `packages/platform/src/public-docs.ts` — never a function of the incoming
 * request. BOTH the cache-fill render and the `caches.default` key pin to it,
 * so a spoofed `Host:` header can neither fragment the public cache into
 * attacker-chosen partitions nor re-point the fill (measured live: a spoofed
 * Host produced a second MISS — a separate fill under a separate key — for a
 * document the legit host had just cached). Null when the var is absent or
 * malformed: the boundary then degrades to the serving request's origin, the
 * pre-pinning behavior, for bindings-less dev stacks only.
 */
function canonicalDocumentOrigin(): string | null {
  const raw = (env as WorkerBindings).PUBLIC_DOCS_ORIGIN;
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * The cache-admission gate: which rendered content types may EVER enter
 * `caches.default`. This app's document renders are `text/html` (live
 * documents and the designed withdrawn 404 alike) or `text/x-component`
 * (RSC flight payloads). Edge error interstitials — the `error code: <n>`
 * pages Cloudflare serves for refused self-subrequests (1042) — are bare
 * `text/plain`, so a 200/404 interstitial that slips past the self-binding
 * fix is classified transient (no-store, no stamp) and can never poison the
 * public cache. The device reader still caches its withdrawn HTML.
 */
function isAppRenderContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const lower = contentType.toLowerCase();
  return lower.startsWith("text/html") || lower.startsWith("text/x-component");
}

const PUBLIC_DOCUMENT_PREFIX = "/d/";

const PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const PUBLIC_CDN_CACHE_CONTROL = "max-age=60";
const NO_STORE = "no-store";

/**
 * Positive allowlist: the public document boundary plus the operator session
 * gate's routes. Static assets, `/api/**` and everything else never enter
 * this proxy — route handlers own their own cache posture.
 *
 * SHELL07-004: the session gate is real, so `/`, `/chats/:path*`, and
 * `/library/:path*` enter this proxy and meet the operator branch below.
 * `/sign-in` is deliberately NOT in the matcher — gating it would bounce the
 * redirect's own destination into a loop. Never convert this matcher to a
 * negative lookahead (`08-technical-risks.md` risk 15).
 */
export const config = {
  matcher: ["/d/:token", "/", "/chats/:path*", "/library/:path*"],
};

/**
 * The operator destinations the session gate covers: the shell root and the
 * two operator surfaces. An explicit positive test, structurally disjoint
 * from `isPublicDocumentRequest` (which requires a `/d/` prefix) — an
 * operator path can never satisfy the public-document branch and a `/d/**`
 * path can never satisfy this one.
 */
function isOperatorRoute(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname.startsWith("/chats") ||
    pathname.startsWith("/library")
  );
}

/**
 * Cache key namespace. A document's identity is its path alone — query
 * parameters never fragment the cache and never influence the rendered
 * document. The origin of the key is the canonical document origin (never
 * the request's own, which a spoofed `Host:` header controls), so every host
 * maps to the same partition. The `/__public-cache` prefix keeps this
 * boundary's entries SEPARATE from the framework's own caches.default writes
 * (vinext's ISR cache keys the bare request URL and stores its own
 * Vary-bearing headers, which this boundary must never serve — public
 * document responses are identity-free).
 *
 * RDR-003: the key carries the serving version (`/__public-cache/<version id>`)
 * whenever the version binding answers, so a candidate can neither read the
 * pages production has cached nor fill production's entries with its own bytes.
 * A promoted version starts with a cold cache in each data centre and fills it
 * on the first request; that is the price of never serving an unjudged build.
 * Without the binding (bindings-less dev stacks) the key is exactly today's, so
 * the local public-cache suites keep observing MISS then HIT unchanged.
 */
function cacheKeyRequest(
  request: NextRequest,
  version: string | null,
): Request {
  const url = new URL(request.url);
  const origin = canonicalDocumentOrigin() ?? url.origin;
  const namespace = version
    ? `/__public-cache/${encodeURIComponent(version)}`
    : "/__public-cache";
  return new Request(`${origin}${namespace}${url.pathname}`, {
    method: "GET",
  });
}

function isPublicDocumentRequest(request: NextRequest): boolean {
  return (
    request.nextUrl.pathname.startsWith(PUBLIC_DOCUMENT_PREFIX) &&
    (request.method === "GET" || request.method === "HEAD")
  );
}

/** HEAD observes the same cache headers as GET and carries no body. */
function cacheObservation(
  request: NextRequest,
  status: number,
  statusText: string,
  headers: Headers,
  body: BodyInit | null,
): Response {
  if (request.method === "HEAD") {
    return new Response(null, { status, statusText, headers });
  }
  return new Response(body, { status, statusText, headers });
}

/** HEAD gets the failure's status and headers without the page. */
function temporaryFailure(request: NextRequest): Response {
  const page = tryAgainResponse();
  return request.method === "HEAD" ? new Response(null, page) : page;
}

function stampCacheObservation(headers: Headers, state: "HIT" | "MISS"): void {
  headers.set(CACHE_STATE_HEADER, state);
  headers.set("cf-cache-status", state);
}

function stampOrigin(headers: Headers, archiveBacked: boolean): void {
  headers.set("x-holocron-origin", archiveBacked ? "archive" : "device");
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const isInnerRender = request.headers.get(INNER_RENDER_HEADER) === "1";
  const isDocument = isPublicDocumentRequest(request);
  const archiveBacked = isDocument && getArchiveBinding() !== null;
  if (isInnerRender || !isDocument) {
    // SHELL07-004 — the operator session gate, AHEAD of the /d/ cache branch
    // and structurally disjoint from it: `isOperatorRoute` is an explicit
    // positive path test that no `/d/**` request can satisfy. Presence of the
    // BetterAuth session cookie (`better-auth.session_token`, with the
    // `__Secure-` form checked first by the helper) is the gate's whole
    // question — `getSessionCookie` parses the Cookie header and NOTHING
    // else: no D1 read, no store round-trip, no secret in the hot path, and
    // no input shape can crash it (a tampered or garbage cookie is simply
    // absent-or-present, never a 500).
    //
    // The cookie this gate keys on is the session TOKEN, not the 300 s
    // `session_data` cache snapshot: the snapshot legitimately expires
    // mid-session while the token lives for the session's full lifetime, so
    // keying on `session_data` would bounce signed-in operators to sign-in
    // five minutes into every session. A context carrying only a tampered
    // `session_data` holds no session token and still lands on the clean 302
    // below — the tampered value is never read, echoed, or honored.
    //
    // This guard is UX, not the boundary: the load-bearing check is the
    // authenticated server context (tRPC context, CAP-AUTH-03).
    if (!isInnerRender && isOperatorRoute(request.nextUrl.pathname)) {
      const sessionCookie = getSessionCookie(request.headers);
      if (!sessionCookie) {
        const signIn = new URL("/sign-in", request.url);
        signIn.searchParams.set(
          "callbackURL",
          `${request.nextUrl.pathname}${request.nextUrl.search}`,
        );
        return NextResponse.redirect(signIn, 302);
      }
    }
    // Inner cache-fill renders re-enter through this header and must skip
    // the boundary. Non-document, non-operator matcher hits pass straight
    // through; the explicit isOperatorRoute test above keeps this pass-through
    // from ever capturing `/d/**`.
    //
    // LIB11-003: the operator pass-through owns the session-derived pages'
    // cache pair — middleware headers merge with set() semantics, so this
    // stamps `private, no-store` over the framework's dynamic-page policy on
    // /library/:path* and /chats/:path* (the routing contract's operator
    // rows; next.config headers() cannot override a page's framework
    // Cache-Control on this vinext version).
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    // A visitor can also send the loop guard. Never trust an origin claim
    // supplied on that request, even when the proxy skips its cache.
    if (isDocument) stampOrigin(headers, archiveBacked);
    return NextResponse.next({ headers });
  }

  // RDR-003: the version serving THIS request, from the binding. It pins the
  // cache key below and the render subrequest further down; null (bindings-less
  // dev stack) means both keep the pre-RDR-003 shape.
  const version = servingVersionId();
  const response = await serveDocument(request, event, version, archiveBacked);
  // Stamp only the returned response, after any cache write has its own
  // copy. Hits and failures attest the current invocation just like misses.
  if (version) response.headers.set(VERSION_HEADER, version);
  stampOrigin(response.headers, archiveBacked);
  return response;
}

async function serveDocument(
  request: NextRequest,
  event: NextFetchEvent,
  version: string | null,
  archiveBacked: boolean,
): Promise<Response> {
  const cache = workersCache();

  // 1. Edge hit: serve exactly the stored identity-free response, rebuilt with
  // the HIT stamp so the client can observe the cache state. The stored entry
  // carries NO cache-state claim (the fill path below puts a clean copy), so
  // the header is derived here, per-request, from the branch taken — never
  // read out of storage. HEAD uses the same key and the same stamps as GET;
  // the body is dropped on the way out.
  if (cache) {
    try {
      const cached = await cache.match(cacheKeyRequest(request, version));
      if (cached && archiveBacked && cached.status !== 200) {
        // A prior negative entry must never mask a newly public document.
        await cached.body?.cancel();
      } else if (cached) {
        const hitHeaders = new Headers(cached.headers);
        stampCacheObservation(hitHeaders, "HIT");
        const body = cached.body;
        if (request.method === "HEAD") body?.cancel();
        return cacheObservation(
          request,
          cached.status,
          cached.statusText,
          hitHeaders,
          body,
        );
      }
    } catch {
      console.error("[public-cache] match failed");
    }
  }

  // 2. Fill: a REAL render subrequest through the app pipeline, issued
  // anonymously (no cookies, no authorization) because the rendered document
  // is shared and must be identity-neutral. FIX-EDGE-006-1: the subrequest
  // rides the self service binding when configured — a same-zone
  // `fetch(request.url)` is refused by real edge (error 1042) while local
  // workerd allows it, which is exactly why every local suite stayed green
  // while the deployed document path died — and its URL is PINNED to the
  // canonical document origin, because the request's own origin is
  // attacker-controlled (`Host:` header): a spoofed host would re-point the
  // fill (remote on a plain fetch; wrong-origin bytes through the binding)
  // and re-root the rendered head. The forwarded-proto stamp matches the
  // pinned origin so the rendered head is https-rooted, never the client's.
  const canonical = canonicalDocumentOrigin();
  const requestUrl = new URL(request.url);
  const fillUrl = canonical
    ? `${canonical}${requestUrl.pathname}${requestUrl.search}`
    : request.url;

  const innerHeaders = new Headers();
  const accept = request.headers.get("accept");
  const acceptLanguage = request.headers.get("accept-language");
  if (accept) innerHeaders.set("accept", accept);
  if (acceptLanguage) innerHeaders.set("accept-language", acceptLanguage);
  innerHeaders.set(
    "x-forwarded-proto",
    new URL(fillUrl).protocol.replace(":", ""),
  );
  innerHeaders.set(INNER_RENDER_HEADER, "1");
  // RDR-003: pin the render to THIS version. A service-binding subrequest
  // carries a version override only when the header is on it (Cloudflare's
  // version-overrides page), so without this line a candidate at 0% is rendered
  // by the version that still serves readers — and its canary check answers with
  // someone else's bytes. The value comes from the binding, never from the
  // request: a client-supplied override would let a broken candidate borrow a
  // healthy version's page.
  if (version) {
    innerHeaders.set(VERSION_OVERRIDES_HEADER, `${WORKER_NAME}="${version}"`);
  }

  const renderRequest = new Request(fillUrl, {
    method: "GET",
    headers: innerHeaders,
    redirect: "manual",
  });
  const self = selfRenderBinding();

  let rendered: Response;
  try {
    rendered = self
      ? await self.fetch(renderRequest)
      : await fetch(renderRequest);
  } catch {
    console.error("[public-cache] render subrequest failed");
    return temporaryFailure(request);
  }

  // 3. Rebuild at the boundary: fresh Headers, no inherited identity state,
  // status-dependent cache policy.
  const status = rendered.status;
  const headers = new Headers();
  const contentType = rendered.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const contentEncoding = rendered.headers.get("content-encoding");
  if (contentEncoding) headers.set("content-encoding", contentEncoding);
  // Identity-free by construction: fresh Headers above carry nothing from the
  // render — no Set-Cookie, no Vary, no cookies-echo. (The framework's own
  // navigation Vary is stamped later, outside this boundary — see above.)

  if (
    (status === 200 || status === 404) &&
    isAppRenderContentType(contentType)
  ) {
    headers.set("cache-control", PUBLIC_CACHE_CONTROL);
    if (archiveBacked && status === 404) {
      // Override next.config's CDN default while keeping the withdrawn
      // page's public browser policy. Neither cache should hide a new share.
      headers.set("cloudflare-cdn-cache-control", NO_STORE);
      if (request.method === "HEAD") await rendered.body?.cancel();
      return cacheObservation(
        request,
        status,
        rendered.statusText,
        headers,
        rendered.body,
      );
    }
    headers.set("cloudflare-cdn-cache-control", PUBLIC_CDN_CACHE_CONTROL);
    const response = new Response(rendered.body, { status, headers });
    if (cache) {
      // Fill the edge in the background. The 60-second TTL is the stored
      // Cache-Control itself; only 200/404 ever reach this line, so errors
      // can never enter the public cache.
      //
      // waitUntil trap: cache.put runs inside event.waitUntil, so a request
      // issued immediately after a MISS can still read MISS until the put
      // settles. Verifiers must allow a short settle before asserting HIT.
      // The clone handed to the cache is the CLEAN response — it carries no
      // x-holocron-cache header, so the stored bytes claim nothing.
      event.waitUntil(
        cache
          .put(cacheKeyRequest(request, version), response.clone())
          .catch(() => {
            console.error("[public-cache] put failed");
          }),
      );
    }
    // Stamp MISS on the RETURNED copy only. The clone above went into the
    // cache without the header, so a later read that skipped the rewrite would
    // serve a truthful 'no claim' — never a stale MISS out of storage.
    const missHeaders = new Headers(response.headers);
    stampCacheObservation(missHeaders, "MISS");
    const body = response.body;
    if (request.method === "HEAD") body?.cancel();
    return cacheObservation(
      request,
      response.status,
      response.statusText,
      missHeaders,
      body,
    );
  }

  if (status >= 300 && status < 400) {
    // Framework redirects pass through untouched and never enter the cache.
    const redirectHeaders = new Headers(rendered.headers);
    redirectHeaders.delete("set-cookie");
    return new Response(rendered.body, {
      status,
      statusText: rendered.statusText,
      headers: redirectHeaders,
    });
  }

  // Transient failure (origin outage, 5xx — and FIX-EDGE-006-1's admission
  // gate: a 200/404 whose content type is NOT an app render, i.e. an edge
  // error interstitial that slipped past the self binding): never cached, no
  // cache-state stamp, and nothing of the failed answer reaches the visitor.
  if (status >= 500 || status === 200 || status === 404) {
    void rendered.body?.cancel().catch(() => {});
    return temporaryFailure(request);
  }

  // Any other answer, such as a refused request, passes through unstored.
  headers.set("cache-control", NO_STORE);
  return new Response(rendered.body, { status, headers });
}
