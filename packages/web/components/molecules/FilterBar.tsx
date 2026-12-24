"use client";

import { TagsIcon } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { cn } from "@/lib/utils";

export type FilterFacet = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  /**
   * Optional summary rendered in the CLOSED trigger after the name, in
   * both trigger states (DESIGN13-002) — e.g. the share facet's
   * archive-wide `26 public`. Pure presentation: the caller supplies the
   * text, this component never computes it. Absent renders nothing.
   */
  summary?: string;
};

export type FilterBarProps = {
  /** One control per group, in the supplied order. */
  facets: FilterFacet[];
  values: Record<string, string[]>;
  onValuesChange: (facetKey: string, next: string[]) => void;
  onClearAll: () => void;
  /**
   * The share-state facet's "Shared" selection renders as a filled amber pill
   * when active (the `audit` state) — every other active control is outline
   * only. `undefined` disables the emphasis treatment.
   */
  emphasizedOption?: { facetKey: string; value: string };
  /**
   * Force the Clear filters link on (the screen passes true when any facet OR
   * the query is set). Unset falls back to the facets-only rule.
   */
  clearable?: boolean;
};

/**
 * One facet as a compact single-select combobox: the trigger names the group
 * (or the active value), and the popup carries a typeahead that filters the
 * group's options — the 60-tag Category vocabulary folds into one control
 * instead of printing every chip on the page. Selection stays single per
 * group (the device filter contract is single-valued); the popup's clear (✕)
 * or a fresh pick replaces it. The URL write path is byte-identical to the
 * chip era: every pick calls onValuesChange with a 0- or 1-element array.
 */
function FilterSelect({
  facet,
  selected,
  onSelect,
  emphasized,
}: {
  facet: FilterFacet;
  /** The URL's first value for this facet, or undefined when unset. */
  selected: string | undefined;
  onSelect: (next: string | null) => void;
  emphasized: boolean;
}) {
  const [search, setSearch] = React.useState("");
  const isTags = facet.key === "category";
  const selectedOption = facet.options.find(
    (option) => option.value === selected,
  );
  const query = search.trim().toLowerCase();
  const matches =
    query === ""
      ? facet.options
      : facet.options.filter((option) =>
          option.label.toLowerCase().includes(query),
        );

  return (
    <Combobox
      autoHighlight
      inputValue={search}
      onInputValueChange={(next) => setSearch(next ?? "")}
      onOpenChange={(open) => {
        if (!open) setSearch("");
      }}
      onValueChange={(next) => {
        // null is the popup's clear (✕) — one selection per facet, replaced
        // on every pick, removed on clear.
        onSelect(next ?? null);
      }}
      value={selected ?? null}
    >
      <ComboboxTrigger
        aria-label={facet.label}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
          selected
            ? emphasized
              ? // The licensed amber audit pill (chips-and-pips radius).
                "rounded-full border-primary bg-primary text-primary-foreground hover:bg-primary/80"
              : "border-primary/40 bg-primary-surface text-primary-surface-foreground hover:bg-primary-surface/80 dark:border-primary/50"
            : "border-border text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
          isTags && "min-w-30",
          facet.key === "writer" && "max-w-full",
        )}
        data-active={selected !== undefined || undefined}
        data-testid={`library-filter-${facet.key}`}
      >
        {isTags && <TagsIcon className="size-3.5 shrink-0" />}
        <span className="truncate">
          {selectedOption?.label ??
            (facet.key === "writer" && selected ? selected : facet.label)}
        </span>
        {facet.summary ? (
          <span
            aria-live="polite"
            className={cn(
              "shrink-0 tabular-nums",
              // Muted on the outline trigger; dimmed on the amber audit
              // pill (which already sets text-primary-foreground).
              selected && emphasized
                ? "text-primary-foreground/80"
                : "text-muted-foreground",
            )}
            data-testid={`library-filter-${facet.key}-summary`}
          >
            {facet.summary}
          </span>
        ) : null}
      </ComboboxTrigger>
      <ComboboxContent className="min-w-64">
        <ComboboxInput
          aria-label={`Filter ${facet.label.toLowerCase()}`}
          placeholder={`Filter ${facet.label.toLowerCase()}…`}
          showClear
          showTrigger={false}
        />
        <ComboboxList>
          {matches.map((option) => (
            <ComboboxItem
              className="data-selected:text-primary"
              key={option.value}
              value={option.value}
            >
              {option.label}
            </ComboboxItem>
          ))}
          <ComboboxEmpty>
            No matching {facet.label.toLowerCase()}.
          </ComboboxEmpty>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * UC-LIB-02: filters combine with the query, the result count updates, and
 * one action clears everything. Each facet group is ONE compact combobox —
 * the vocabulary (60 tags, research types, statuses) lives behind a
 * typeahead, not on the page.
 */
export function FilterBar({
  facets,
  values,
  onValuesChange,
  onClearAll,
  emphasizedOption,
  clearable,
}: FilterBarProps) {
  const hasActive = Object.values(values).some((v) => v.length > 0);
  const showClear = clearable ?? hasActive;

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="library-filter-bar"
    >
      {facets.map((facet) => (
        <FilterSelect
          emphasized={
            emphasizedOption?.facetKey === facet.key &&
            emphasizedOption.value === values[facet.key]?.[0]
          }
          facet={facet}
          key={facet.key}
          onSelect={(next) => onValuesChange(facet.key, next ? [next] : [])}
          selected={values[facet.key]?.[0]}
        />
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
