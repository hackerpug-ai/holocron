"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export type SignInFormProps = {
  onSubmit: (email: string, password: string) => void | Promise<void>;
  submitting?: boolean;
  /** Caller supplies the message — "invalid credentials" and "backend unreachable" read
   * differently but share this one error slot, drawn identically in the deck. */
  error?: string;
};

/**
 * Sign-in, fully drawn across three states in the deck (idle, submitting,
 * error) and never built — the only form-control surface outside
 * `ShareControl`.
 */
export function SignInForm({
  onSubmit,
  submitting = false,
  error,
}: SignInFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(email, password);
  };

  return (
    <form onSubmit={handleSubmit}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="sign-in-email">Email</FieldLabel>
          <Input
            autoComplete="email"
            disabled={submitting}
            id="sign-in-email"
            onChange={(e) => setEmail(e.target.value)}
            required
            type="email"
            value={email}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="sign-in-password">Password</FieldLabel>
          <Input
            autoComplete="current-password"
            disabled={submitting}
            id="sign-in-password"
            onChange={(e) => setPassword(e.target.value)}
            required
            type="password"
            value={password}
          />
          {error && (
            <FieldDescription className="text-destructive">
              {error}
            </FieldDescription>
          )}
        </Field>
        <Button disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </FieldGroup>
    </form>
  );
}
