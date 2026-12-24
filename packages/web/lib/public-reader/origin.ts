import { headers } from "next/headers";

import {
  getArchiveBinding,
  getOriginAccessHeaders,
  getOriginBaseUrl,
} from "../env.server";
import { isOriginShareToken } from "../share-token";

/**
 * All three public routes validate the share token and any asset id here.
 * The ARCHIVE binding is authoritative when present. Only a reader without
 * that binding may open an authenticated request to the home device.
 */

const ORIGIN_TIMEOUT_MS = 10_000;

/**
 * The origin's own asset-id grammar (`selectPublicArticleAsset` joins
 * `file_objects.id::text`). Nothing outside the canonical lowercase UUID can
 * ever match, so a non-conforming id is answered locally — the origin is
 * never asked to look it up.
 */
export const ORIGIN_ASSET_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PublicDocumentFetch =
  | { ok: true; body: string; contentType: string }
  | { ok: false; reason: "invalid-token" | "not-found" | "unavailable" };

export type PublicAssetFetch =
  | { ok: true; body: ReadableStream<Uint8Array> | null; contentType: string }
  | {
      ok: false;
      reason: "invalid-token" | "invalid-id" | "not-found" | "unavailable";
    };

/**
 * The one outage response for every boundary failure (misconfiguration,
 * unreachable origin, non-200 origin answer). Fail closed: 502, no-store, a
 * calm message, and nothing about which variable was missing or why the hop
 * failed — a stranger must learn nothing from an outage.
 */
export function originUnavailableResponse(): Response {
  return new Response("<p>temporarily unavailable</p>", {
    status: 502,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

type Archive = ReturnType<typeof getArchiveBinding>;

/** Only the device needs Cloudflare Access. Never forward visitor headers. */
async function originGet(
  archive: Archive,
  path: string,
  kind: "document" | "asset",
  signal: AbortSignal,
): Promise<Response | null> {
  if (archive === null) {
    const baseUrl = getOriginBaseUrl();
    const headers = getOriginAccessHeaders();
    if (!baseUrl || !headers) return null;
    if (kind === "document") headers.set("Accept", "application/json");
    return fetch(baseUrl + path, {
      method: "GET",
      headers,
      redirect: "manual",
      signal,
    });
  }

  // PublicReader dispatches by path. The host never leaves the binding.
  const request = new Request(`https://archive.invalid${path}`, {
    redirect: "manual",
    signal,
  });
  return archive.fetch(request);
}

/**
 * One deadline per hop, including any bytes the reader needs to consume.
 * The visitor's asset route hands the stream off at headers. The device
 * retains its original fetch signal, which stays active through streaming.
 */
async function withOriginDeadline<T>(
  archive: Archive,
  read: (signal: AbortSignal) => Promise<T>,
  timeout: T,
): Promise<T> {
  if (!archive) return read(AbortSignal.timeout(ORIGIN_TIMEOUT_MS));

  // A service binding can ignore cancellation. Settle the race even then.
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      resolve(timeout);
      controller.abort();
    }, ORIGIN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** PublicReader always supplies these fields, even for an untitled article. */
function usableArticle(body: string): boolean {
  const article = JSON.parse(body);
  return (
    typeof article?.title === "string" &&
    typeof article.content === "string" &&
    typeof article.category === "string" &&
    Number.isFinite(article.createdAt)
  );
}

/**
 * Request-scoped single-flight for the document hop (FIX-EDGE-004-1).
 *
 * WHY NOT REACT `cache()` ALONE: the page wraps its head/body reads in React
 * `cache()` for the sequential case, but under the vinext worker runtime the
 * metadata render and the body render hold separate `cache()` scopes — two
 * CONCURRENT first callers each miss and each open a privileged hop (one cold
 * MISS produced two `/article/<token>` origin lines 1-2 ms apart, live and
 * withdrawn alike; captured under `.tmp/FIX-EDGE-004-1/cycle-1/red/`). Here
 * the IN-FLIGHT PROMISE itself is what is shared: a second caller in the same
 * request awaits the same promise — never a second GET, never a re-parse.
 *
 * REQUEST SCOPING: the WeakMap is keyed on the request-scoped ReadonlyHeaders
 * identity from `next/headers` (the runtime memoizes exactly one sealed
 * instance per HTTP request), so the head and the body of one request share
 * a key while two concurrent requests — even for the same token — get
 * different keys and can never share an in-flight promise (no cross-request
 * body bleed). The key dies with the request, so no state outlives it: this
 * is single-flight, never a cache. The inner map is keyed by token only
 * WITHIN that one request's scope.
 */
type ReaderScope = {
  archive: Archive;
  hops: Map<string, Promise<PublicDocumentFetch>>;
};

const readerScopes = new WeakMap<object, ReaderScope>();

/** Share the source decision with the preview's optional figure request. */
async function readerScope(): Promise<ReaderScope> {
  let key: object;
  try {
    key = await headers();
  } catch {
    // Standalone origin checks run outside a Next request.
    return { archive: getArchiveBinding(), hops: new Map() };
  }

  let scope = readerScopes.get(key);
  if (!scope) {
    scope = { archive: getArchiveBinding(), hops: new Map() };
    readerScopes.set(key, scope);
  }
  return scope;
}

export async function fetchPublicDocument(
  token: string,
): Promise<PublicDocumentFetch> {
  if (!isOriginShareToken(token)) {
    return { ok: false, reason: "invalid-token" };
  }

  const { archive, hops } = await readerScope();
  const existing = hops.get(token);
  if (existing) {
    return existing;
  }
  // Stored BEFORE the first await inside, so every concurrent caller after
  // this point joins this exact promise.
  const flight = withOriginDeadline<PublicDocumentFetch>(
    archive,
    (signal) => performDocumentHop(token, archive, signal),
    { ok: false, reason: "unavailable" },
  );
  hops.set(token, flight);
  return flight;
}

async function performDocumentHop(
  token: string,
  archive: Archive,
  signal: AbortSignal,
): Promise<PublicDocumentFetch> {
  try {
    const originRes = await originGet(
      archive,
      `/article/${encodeURIComponent(token)}`,
      "document",
      signal,
    );
    if (!originRes) return { ok: false, reason: "unavailable" };

    if (originRes.status === 404) {
      return { ok: false, reason: "not-found" };
    }
    if (originRes.status !== 200) {
      return { ok: false, reason: "unavailable" };
    }

    const contentType =
      originRes.headers.get("content-type") ??
      (archive ? "" : "application/json; charset=utf-8");
    if (!contentType.toLowerCase().includes("json")) {
      return { ok: false, reason: "unavailable" };
    }
    const body = await originRes.text();
    if (body.trim().length === 0 || (archive && !usableArticle(body))) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, body, contentType };
  } catch {
    // Connection refused, timeout, abort — never surface the cause.
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Privileged asset hop. Streams origin bytes; never buffers the body. Hostile
 * ids fail locally with `invalid-id` and construct no origin URL.
 */
export async function fetchPublicAsset(
  token: string,
  id: string,
): Promise<PublicAssetFetch> {
  return (
    (await readPublicAsset(token, id, (asset) => asset)) ?? {
      ok: false,
      reason: "unavailable",
    }
  );
}

/** Consume a preview's figure inside the archive deadline, or return null on timeout. */
export async function readPublicAsset<T>(
  token: string,
  id: string,
  read: (asset: PublicAssetFetch) => T | Promise<T>,
): Promise<T | null> {
  if (!isOriginShareToken(token)) {
    return read({ ok: false, reason: "invalid-token" });
  }
  if (!ORIGIN_ASSET_ID_RE.test(id)) {
    return read({ ok: false, reason: "invalid-id" });
  }

  const scope = await readerScope().catch(() => null);
  if (!scope) return null;
  const { archive } = scope;
  return withOriginDeadline<T | null>(
    archive,
    async (signal) => read(await performAssetHop(token, id, archive, signal)),
    null,
  );
}

async function performAssetHop(
  token: string,
  id: string,
  archive: Archive,
  signal: AbortSignal,
): Promise<PublicAssetFetch> {
  try {
    const originResponse = await originGet(
      archive,
      `/article/${encodeURIComponent(token)}/assets/${encodeURIComponent(id)}`,
      "asset",
      signal,
    );
    if (!originResponse) return { ok: false, reason: "unavailable" };

    if (originResponse.status === 404) {
      await originResponse.body?.cancel();
      return { ok: false, reason: "not-found" };
    }
    if (
      originResponse.status !== 200 ||
      (archive &&
        (!originResponse.body ||
          !originResponse.headers.get("Content-Type") ||
          originResponse.headers.get("Content-Length") === "0"))
    ) {
      await originResponse.body?.cancel();
      return { ok: false, reason: "unavailable" };
    }

    return {
      ok: true,
      body: originResponse.body,
      contentType:
        originResponse.headers.get("Content-Type") ??
        "application/octet-stream",
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
