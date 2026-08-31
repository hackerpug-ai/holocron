import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export type FilterFacet = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
};

export type FilterChipBarProps = {
  /** Groups divided by hairlines, in order: category · research type · status · share state. */
  facets: FilterFacet[];
  values: Record<string, string[]>;
  onValuesChange: (facetKey: string, next: string[]) => void;
  onClearAll: () => void;
  /**
   * The share-state facet's "Shared" chip renders as a filled amber pill
   * when active (the `audit` state) — every other active chip is outline
   * only. `undefined` disables the emphasis treatment.
   */
  emphasizedOption?: { facetKey: string; value: string };
};

/**
 * UC-LIB-02: chips combine with the query, the result count updates, and one
 * action clears everything. Pill radius is licensed for chips and pips
 * only — this is one of the two licensed uses.
 */
export function FilterChipBar({
  facets,
  values,
  onValuesChange,
  onClearAll,
  emphasizedOption,
}: FilterChipBarProps) {
  const hasActive = Object.values(values).some((v) => v.length > 0);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {facets.map((facet, index) => (
        <div
          className={cn(
            "flex items-center gap-1.5",
            index > 0 && "border-border border-l pl-3",
          )}
          key={facet.key}
        >
          <ToggleGroup
            aria-label={facet.label}
            multiple
            onValueChange={(next) => onValuesChange(facet.key, next)}
            value={values[facet.key] ?? []}
          >
            {facet.options.map((option) => {
              const isEmphasized =
                emphasizedOption?.facetKey === facet.key &&
                emphasizedOption.value === option.value;
              return (
                <ToggleGroupItem
                  className={cn(
                    "rounded-full border border-transparent px-3 aria-pressed:bg-transparent",
                    isEmphasized
                      ? "aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                      : "aria-pressed:border-primary aria-pressed:text-primary",
                  )}
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      ))}
      {hasActive && (
        <Button
          className="ml-auto"
          onClick={onClearAll}
          size="sm"
          variant="link"
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}
