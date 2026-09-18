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
  /**
   * Force the Clear filters link on (the screen passes true when any chip OR
   * the query is set). Unset falls back to the chips-only rule.
   */
  clearable?: boolean;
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
  clearable,
}: FilterChipBarProps) {
  const hasActive = Object.values(values).some((v) => v.length > 0);
  const showClear = clearable ?? hasActive;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {facets.map((facet, index) => (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5",
            index > 0 && "border-border border-l pl-3",
          )}
          key={facet.key}
        >
          {/* Single-select (LIB10-005): no `multiple`, so Base UI reports
              [value] on press and [] on unpress — a second chip in a group
              replaces the first, and the URL carries at most one value per
              key. Groups wrap inside the bar, so the 19-chip Category group
              never runs the page sideways. */}
          <ToggleGroup
            aria-label={facet.label}
            className="flex-wrap"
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
      {showClear && (
        <Button
          className="ml-auto"
          data-testid="library-clear-filters"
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
