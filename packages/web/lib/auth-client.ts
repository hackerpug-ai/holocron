"use client";

// The browser half of the operator identity (SHELL07-007). This module is
// the browser's ONLY auth import — every client-side auth call (sign-in,
// sign-out, session reads) routes through this one `createAuthClient`
// instance against the same origin serving the page. No component ever
// hand-rolls a fetch against /api/auth.
//
// `baseURL` comes from the window origin at call time (undefined during
// SSR/prerender, where better-auth resolves relative to the request) — never
// from a server import, never hardcoded, so the same build serves the
// wrangler-local harness and the deployed zone unchanged.
//
// `OperatorSurface` below is defined with `createElement` because this task's
// write boundary pins the client auth surface to this exact `.ts` path (JSX
// syntax is not parseable in `.ts`); a `.tsx` companion is a follow-up once
// the boundary widens.

import { createAuthClient } from "better-auth/react";
import { createElement, useState } from "react";

export const authClient = createAuthClient({
  baseURL: typeof window === "undefined" ? undefined : window.location.origin,
});

/**
 * The shell's operator surface (rendered by `(app)/layout.tsx`): the
 * identity the server-side session read resolved, plus the sign-out
 * affordance. Sign-out is the REAL `POST /api/auth/sign-out` — awaited
 * before any routing, so the D1 session row is deleted server-side and both
 * cookies are expired by the server, never cleared client-side — then a
 * hard navigation to `/sign-in` so no cached shell render can outlive the
 * session (CAP-AUTH-04).
 */
export function OperatorSurface({ email }: { email: string }) {
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      // Route on every path: a failed sign-out call still leaves the shell,
      // where the gate's 302 and the layout's session belt take over.
      window.location.assign("/sign-in");
    }
  };

  return createElement(
    "div",
    {
      className:
        "flex items-center justify-between gap-3 border-border border-b px-4 py-2 text-ui-sm",
      "data-testid": "operator-identity",
    },
    createElement(
      "span",
      { className: "text-muted-foreground truncate" },
      email,
    ),
    createElement(
      "button",
      {
        className:
          "shrink-0 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50",
        "data-testid": "operator-sign-out",
        disabled: signingOut,
        key: "sign-out",
        onClick: () => void handleSignOut(),
        type: "button",
      },
      signingOut ? "Signing out…" : "Sign out",
    ),
  );
}
