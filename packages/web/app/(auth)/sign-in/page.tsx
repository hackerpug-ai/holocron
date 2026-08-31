import { RoutePlaceholder } from "@/components/RoutePlaceholder";

export default function SignInPage() {
  return (
    <RoutePlaceholder
      route="/sign-in"
      name="Sign in"
      ucs={["UC-SHELL-01"]}
      intent="Authenticate once and reach both destinations. Lives in its own route group so it is not wrapped by the operator shell."
      states={[
        "form",
        "submitting",
        "invalid-credentials",
        "backend-unreachable",
      ]}
    />
  );
}
