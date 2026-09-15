import { SignInPanel } from "./SignInPanel";

/**
 * `/sign-in` (SHELL07-007): a client SignInPanel wired to
 * lib/auth-client.ts. The page's one server-side job is consuming the
 * gate's `callbackURL` parameter — the deep link the proxy gate round-trips
 * when it redirects an unauthenticated operator destination here — and
 * passing it down so the post-sign-in navigation returns the operator to
 * the page they asked for.
 *
 * The parameter is sanitized to a same-origin relative path (starts with
 * `/`, never `//`), so a crafted callbackURL can never turn the gate's
 * redirect into an open redirect; everything else falls back to `/`, which
 * the routing contract's apex page redirects to `/chats`.
 */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params.callbackURL;
  const callbackURL =
    typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")
      ? raw
      : "/";

  return <SignInPanel callbackURL={callbackURL} />;
}
