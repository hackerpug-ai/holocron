"use server";

import type { SignInResult } from "@/components/screens/SignInScreen";

/** TODO(data-wiring): no auth backend exists anywhere in this repo yet. */
export async function signIn(
  _email: string,
  _password: string,
): Promise<SignInResult> {
  return { ok: false, reason: "backend-unreachable" };
}
