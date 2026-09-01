import type { NextConfig } from "next";

/**
 * Route contract — `.spec/prds/web-client/10-technical-requirements/10-routing.md`:
 * the public document route `/d/[token]` asserts its exact cache pair via
 * next.config `headers()` on source `/d/:token`:
 *
 *   Cache-Control: public, max-age=60, s-maxage=60
 *   Cloudflare-CDN-Cache-Control: max-age=60
 *
 * Config headers are SET-semantics (they override the framework defaults that
 * a dynamic page would otherwise emit), and `proxy.ts` re-asserts the pair on
 * the responses it owns while forcing `no-store` onto error responses —
 * errors and authenticated routes never enter the public cache.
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
    ];
  },
};

export default nextConfig;
