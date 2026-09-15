"use client";

// The `/sign-in` wiring (SHELL07-007): the browser calls BetterAuth
// directly through lib/auth-client's one client instance inside
// SignInScreen's existing onSignIn callback — the stub server action chain
// is gone (CAP-AUTH-01 hop 2: the browser POSTs /api/auth/sign-in/email).
// On success the panel routes to the gate-provided callbackURL, so a deep
// link survives the trip through sign-in; the default `/` is redirected to
// `/chats` by the routing contract's apex page.

import { useRouter } from "next/navigation";
import {
  type SignInResult,
  SignInScreen,
} from "@/components/screens/SignInScreen";
import { authClient } from "@/lib/auth-client";

export function SignInPanel({ callbackURL }: { callbackURL: string }) {
  const router = useRouter();

  const handleSignIn = async (
    email: string,
    password: string,
  ): Promise<SignInResult> => {
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      return {
        ok: false,
        reason:
          error.status === 400 || error.status === 401
            ? "invalid-credentials"
            : "backend-unreachable",
      };
    }
    router.replace(callbackURL);
    return { ok: true };
  };

  return <SignInScreen onSignIn={handleSignIn} />;
}
