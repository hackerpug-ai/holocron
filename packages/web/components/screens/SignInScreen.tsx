"use client";

import { useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { SignInForm } from "@/components/molecules/SignInForm";

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "invalid-credentials" | "backend-unreachable" };

export type SignInScreenProps = {
  /** The real auth call — network action delegated to the caller, never fetched here. */
  onSignIn: (email: string, password: string) => Promise<SignInResult>;
  /** Story-drivability only (`docs/state-patterns.md`) — production never passes these. */
  initialSubmitting?: boolean;
  initialError?: "invalid-credentials" | "backend-unreachable";
};

const ERROR_COPY: Record<
  "invalid-credentials" | "backend-unreachable",
  string
> = {
  "invalid-credentials": "Invalid email or password.",
  "backend-unreachable":
    "Your holocron is unreachable right now. Try again shortly.",
};

/**
 * `/sign-in` — its own route group, unwrapped by the operator shell. All 4
 * declared states (form, submitting, invalid-credentials,
 * backend-unreachable) live in `SignInForm`'s own `submitting`/`error`
 * props; this screen owns exactly that local UI state and delegates the
 * actual credential check to `onSignIn`.
 */
export function SignInScreen({
  onSignIn,
  initialSubmitting = false,
  initialError,
}: SignInScreenProps) {
  const [submitting, setSubmitting] = useState(initialSubmitting);
  const [errorReason, setErrorReason] = useState(initialError);

  const handleSubmit = async (email: string, password: string) => {
    setSubmitting(true);
    setErrorReason(undefined);
    const result = await onSignIn(email, password);
    setSubmitting(false);
    if (!result.ok) setErrorReason(result.reason);
  };

  return (
    <div className="w-full max-w-sm px-4">
      <BrandMark className="mb-8" variant="glyph+wordmark" />
      <SignInForm
        error={errorReason && ERROR_COPY[errorReason]}
        onSubmit={handleSubmit}
        submitting={submitting}
      />
    </div>
  );
}
