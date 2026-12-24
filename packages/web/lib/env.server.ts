import "server-only";

// The single server-side binding module for the public reader (PRD
// 02-system-components.md). `cloudflare:workers` is a workerd-provided virtual
// module: the vinext/@cloudflare Vite RSC build and `wrangler dev` resolve it
// natively at bundle time, and a Client Component import of this module is a
// build error (`server-only`). No `@cloudflare/workers-types` package is
// installed in this workspace, so the specifier carries an expect-error plus a
// local shape; if real types land, the directive itself starts erroring —
// delete it then.
// @ts-expect-error -- workerd virtual module; typed locally below
import { env } from "cloudflare:workers";

type ArchiveBinding = {
  fetch(request: Request): Promise<Response>;
};

/**
 * The origin-binding surface of the Worker runtime. Secrets arrive as Worker
 * secrets / `.dev.vars` entries — never as `vars` in wrangler.jsonc, never as
 * `NEXT_PUBLIC_*`, and never as literals in source.
 */
interface OriginBindings {
  ARCHIVE?: ArchiveBinding;
  ORIGIN_BASE_URL?: string;
  PUBLIC_DOCS_ORIGIN?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
  HOLO_KEY_WEB?: string;
}

function bindings(): OriginBindings {
  return env as OriginBindings;
}

/** Only an absent binding selects the device. A failed archive read must not. */
export function getArchiveBinding(): ArchiveBinding | null {
  return bindings().ARCHIVE ?? null;
}

function nonEmpty(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The canonical public origin of `/d/[token]` (EDGE-005), no trailing slash,
 * or null when unset.
 *
 * Request-scoped on purpose: the read lives INSIDE the function body so the
 * value is resolved from the runtime bindings on every call. A module-scope
 * constant — whatever accessor it calls — would evaluate before workerd
 * attaches bindings and freeze the value for the life of the isolate. Like
 * `ORIGIN_BASE_URL`, this is routing configuration, not secret: it is read
 * here so the browser bundle never sees origin topology and no literal can
 * leak into source.
 */
export function getPublicDocsOrigin(): string | null {
  const raw = nonEmpty(bindings().PUBLIC_DOCS_ORIGIN);
  return raw ? raw.replace(/\/+$/, "") : null;
}

/**
 * Base URL of the platform origin (no trailing slash), or null when unset.
 * The origin URL identifies the hop; it is routing configuration, not secret,
 * but it lives here so the browser bundle never sees origin topology either.
 */
export function getOriginBaseUrl(): string | null {
  const raw = nonEmpty(bindings().ORIGIN_BASE_URL);
  return raw ? raw.replace(/\/+$/, "") : null;
}

/**
 * Headers that authenticate the Worker→origin hop against Cloudflare Access,
 * or null when the credential tuple is missing or partial.
 *
 * The credential values are consumed here and never returned: callers receive
 * an opaque `Headers` object, so no module outside this boundary can read —
 * and therefore cannot log, copy into a response, or ship — a secret value.
 */
export function getOriginAccessHeaders(): Headers | null {
  const clientId = nonEmpty(bindings().CF_ACCESS_CLIENT_ID);
  const clientSecret = nonEmpty(bindings().CF_ACCESS_CLIENT_SECRET);
  if (!clientId || !clientSecret) return null;
  const headers = new Headers();
  headers.set("CF-Access-Client-Id", clientId);
  headers.set("CF-Access-Client-Secret", clientSecret);
  return headers;
}

/**
 * Headers that authenticate the Worker→device `/mcp` hop (SHELL07-008), or
 * null when `HOLO_KEY_WEB` is missing/empty — a missing key is NOT a
 * fallback condition: without it no device fetch is ever constructed.
 *
 * LIB11-007: this is the single place that decides the Worker-to-device
 * credentials. When the Cloudflare Access tuple is bound, every /mcp hop
 * carries CF-Access-Client-Id and CF-Access-Client-Secret beside the bearer
 * (attach-when-present, the status.ts discipline, read from the same
 * bindings getOriginAccessHeaders consumes); a missing or partial tuple
 * sends the bearer alone — never a half pair, never a defaulted placeholder,
 * and never a fatal misconfiguration, because origins without an Access
 * front must keep answering.
 *
 * The credential values are consumed here and never returned: callers
 * receive an opaque `Headers` object, so the raw credentials cannot be
 * logged, copied into a response, or shipped by any module outside this
 * boundary (the getOriginAccessHeaders discipline, sprint-07 key rule).
 */
export function getDeviceMcpHeaders(): Headers | null {
  const key = nonEmpty(bindings().HOLO_KEY_WEB);
  if (!key) return null;
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${key}`);
  for (const [name, value] of getOriginAccessHeaders() ?? []) {
    headers.set(name, value);
  }
  return headers;
}
