/**
 * FIX-VARY-MASKING — render-fidelity marker shared by the public reader error
 * boundary and the Worker entry.
 *
 * `app/(public)/d/[token]/error.tsx` stamps this attribute on its root
 * element; `worker/document-response.ts` sniffs the buffered inner document
 * render for it. vinext 1.0.0-beta.8 commits a thrown page render as an
 * HTTP 200 error-boundary stream (REGATE-WEB-007 root cause), so the marker
 * is the only reliable signal that a 200 body is actually the "origin
 * unavailable" shell. A sniff hit downgrades the inner render to a real
 * 502 + no-store before the public-cache boundary ever sees it, so an error
 * shell can never enter the cache and mask an outage.
 *
 * This module MUST stay dependency-free: it is imported by a "use client"
 * error boundary and by the edge Worker entry alike.
 */
export const PUBLIC_RENDER_ERROR_MARKER = "data-holocron-render-error";
