import { getOriginAccessHeaders, getOriginBaseUrl } from "../env.server";
import { isOriginShareToken } from "../share-token";

/**
 * The single origin client for the public reader. Every privileged hop to the
 * platform origin crosses this module: the share-token grammar gates whether a
 * fetch may be constructed at all, `env.server.ts` attaches the CF Access
 * service-token headers, and every failure below the boundary collapses into
 * one controlled, uncacheable, diagnostics-free outage response.
 *
 * A valid token is NOT authorization and a missing credential tuple is NOT a
 * fallback condition: without both headers the fetch is never constructed, so
 * no unauthenticated origin request can exist (SEC-001 posture, carried over
 * from the incumbent `packages/docs-reader` reader).
 */

const ORIGIN_TIMEOUT_MS = 10_000;

export type PublicDocumentFetch =
  | { ok: true; body: string; contentType: string }
  | { ok: false; reason: "invalid-token" | "not-found" | "unavailable" };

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

export async function fetchPublicDocument(
  token: string,
): Promise<PublicDocumentFetch> {
  if (!isOriginShareToken(token)) {
    return { ok: false, reason: "invalid-token" };
  }

  const baseUrl = getOriginBaseUrl();
  const accessHeaders = getOriginAccessHeaders();
  if (!baseUrl || !accessHeaders) {
    return { ok: false, reason: "unavailable" };
  }

  const headers = new Headers(accessHeaders);
  headers.set("Accept", "text/html");

  try {
    const originRes = await fetch(
      `${baseUrl}/article/${encodeURIComponent(token)}`,
      {
        method: "GET",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      },
    );

    if (originRes.status === 404) {
      return { ok: false, reason: "not-found" };
    }
    if (originRes.status !== 200) {
      return { ok: false, reason: "unavailable" };
    }

    const body = await originRes.text();
    if (body.trim().length === 0) {
      return { ok: false, reason: "unavailable" };
    }
    return {
      ok: true,
      body,
      contentType:
        originRes.headers.get("content-type") ?? "text/html; charset=utf-8",
    };
  } catch {
    // Connection refused, timeout, abort — never surface the cause.
    return { ok: false, reason: "unavailable" };
  }
}
