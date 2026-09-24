import { cn } from "@/lib/utils";

export type ShareUrlReadoutProps = {
  url: string;
  className?: string;
};

/**
 * The one share address. A block (not an inline span, not an input) so a
 * 70-character URL can wrap inside a flex column: `min-w-0` lets the flex
 * item shrink, and `overflow-wrap: anywhere` breaks the string instead of
 * ellipsizing it. `select-all` only works outside FieldLabel, whose label
 * sets `select-none` and would also toggle the switch on click.
 */
export function ShareUrlReadout({ url, className }: ShareUrlReadoutProps) {
  return (
    <span
      className={cn(
        "block w-full min-w-0 select-all font-mono text-caption [overflow-wrap:anywhere]",
        className,
      )}
      data-share-affordance="url"
      data-share-url={url}
    >
      {url}
    </span>
  );
}
