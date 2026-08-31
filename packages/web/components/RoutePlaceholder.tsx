import { Badge } from "@/components/ui/badge";

export type RoutePlaceholderProps = {
  /** The route this page answers, exactly as declared in the PRD route map. */
  route: string;
  /** Human name from the manifest screens[] entry. */
  name: string;
  /** The states this route must eventually be drivable into. */
  states: string[];
  /** Use cases this route serves. */
  ucs: string[];
  /** One line on what this page will do once built. */
  intent: string;
  /** Reading surface (public reader / document) rather than chrome. */
  calm?: boolean;
};

/**
 * A deliberately unfinished page.
 *
 * This is scaffolding, not product: it establishes the route, the layout tree
 * and the auth boundary so the structure can be checked, without pretending any
 * feature exists. Every one of these is replaced during the build phase.
 */
export function RoutePlaceholder({
  route,
  name,
  states,
  ucs,
  intent,
  calm = false,
}: RoutePlaceholderProps) {
  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="font-mono">
          {route}
        </Badge>
        {ucs.map((uc) => (
          <Badge key={uc} variant="secondary" className="font-mono text-xs">
            {uc}
          </Badge>
        ))}
      </div>

      <h1 className="text-title font-semibold tracking-tight">{name}</h1>

      <p
        className={
          calm
            ? "mt-4 text-body text-paper-ink"
            : "mt-4 text-ui-lg text-muted-foreground"
        }
        style={
          calm
            ? { fontFamily: "var(--font-reading)", maxWidth: "var(--measure)" }
            : undefined
        }
      >
        {intent}
      </p>

      <section className="mt-8">
        <h2 className="text-ui-sm uppercase tracking-wider text-muted-foreground">
          States this route must reach
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {states.map((s) => (
            <li
              key={s}
              className="rounded-sm border border-border px-2 py-1 font-mono text-ui-sm text-muted-foreground"
            >
              {s}
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 border-t border-border pt-4 text-ui-sm text-muted-foreground">
        Placeholder — scaffolded by{" "}
        <code className="font-mono">pixel-perfect:scaffold</code>. No feature
        behind it yet.
      </p>
    </main>
  );
}
