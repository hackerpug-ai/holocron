import type { NextConfig } from "next";

/**
 * Route contract — `.spec/prds/web-client/10-technical-requirements/10-routing.md`:
 * cache pairs are asserted via next.config `headers()`, whose entries are
 * SET-semantics (they override the framework defaults a route would otherwise
 * emit — vinext's dynamic-page policy stamps `no-store, must-revalidate`,
 * with no `private` directive).
 *
 * The public document route `/d/[token]`:
 *
 *   Cache-Control: public, max-age=60, s-maxage=60
 *   Cloudflare-CDN-Cache-Control: max-age=60
 *
 * `proxy.ts` re-asserts that pair on the responses it owns while forcing
 * `no-store` onto error responses — errors and authenticated routes never
 * enter the public cache.
 *
 * The operator pages (LIB11-003): every session-derived render is
 * `private, no-store` — the routing contract's `/library/[documentId]`,
 * `/library`, `/chats` and `/chats/:conversationId` rows. This is the only
 * mechanism that can add the `private` directive on this stack, and it is
 * what keeps a shared cache or a worker-local Cache API entry from ever
 * holding one operator's reading column for another.
 */
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/d/:token",
        headers: [
          { key: "Cache-Control", value: "public, max-age=60, s-maxage=60" },
          { key: "Cloudflare-CDN-Cache-Control", value: "max-age=60" },
        ],
      },
      ...[
        "/library/:documentId",
        "/library",
        "/chats",
        "/chats/:conversationId",
      ].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ];
  },
};

export default nextConfig;
