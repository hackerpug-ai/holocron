import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { cn } from "@/lib/utils";

export type SourceListEntry = {
  /** Matches the `index` passed to the corresponding `<Citation>`. */
  id: string;
  href: string;
  title: string;
  meta?: string;
};

export type SourceListProps = React.ComponentProps<"div"> & {
  entries: SourceListEntry[];
};

/**
 * The end-of-document source list a `<Citation>` resolves to.
 *
 * Composed from the existing `Item`/`ItemGroup` primitives (already required
 * by the Library rows) rather than a hand-rolled `<ol>` — the component
 * contract for shadcn requires configuring the library's primitive, not
 * re-deriving it. `Item`'s default variant carries `border-transparent` (no
 * visible border), so nothing here reads as chrome: rows are separated by a
 * `--paper-rule` hairline, exactly the treatment already licensed for content
 * inside the measure. No card, no fill, no elevation.
 */
export function SourceList({ entries, className, ...props }: SourceListProps) {
  return (
    <div
      className={cn("mt-7 border-paper-rule border-t pt-4", className)}
      {...props}
    >
      <h4 className="mb-3 font-semibold text-caption text-paper-ink-muted uppercase tracking-wider">
        Sources
      </h4>
      <ItemGroup className="gap-0">
        {entries.map((entry, i) => (
          <Item
            key={entry.id}
            id={entry.id}
            variant="default"
            size="xs"
            className={cn(
              "rounded-none border-x-0 border-b-0 border-paper-rule px-0 py-2 [&:target]:bg-paper-mark",
              i === 0 ? "border-t-0" : "border-t",
            )}
          >
            <ItemContent>
              <ItemTitle className="font-normal text-caption text-paper-ink">
                <span className="tabular-nums text-paper-ink-muted">
                  {i + 1}.
                </span>
                <a
                  className="text-paper-link no-underline hover:underline"
                  href={entry.href}
                >
                  {entry.title}
                </a>
              </ItemTitle>
              {entry.meta && (
                <ItemDescription className="text-caption text-paper-ink-muted">
                  {entry.meta}
                </ItemDescription>
              )}
            </ItemContent>
            <a
              aria-label={`Back to citation ${i + 1}`}
              className="-my-2 flex min-h-11 min-w-11 items-center justify-center text-paper-link"
              href={`#cite-${entry.id}`}
            >
              ↩
            </a>
          </Item>
        ))}
      </ItemGroup>
    </div>
  );
}
