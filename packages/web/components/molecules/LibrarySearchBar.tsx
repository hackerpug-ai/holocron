"use client";

import { SearchIcon, XIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";

export type LibraryResultCount = { shown: number; total: number };

/**
 * The ruled count copy (LIB10-005): shown === total gives `1 document` when
 * total is 1, otherwise `{total} documents`; shown < total gives
 * `{shown} of {total} documents`.
 */
export function formatResultCount({
  shown,
  total,
}: LibraryResultCount): string {
  if (shown < total) return `${shown} of ${total} documents`;
  return total === 1 ? "1 document" : `${total} documents`;
}

export type LibrarySearchBarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  /** e.g. { shown: 7, total: 142 } — rendered in every online state. */
  resultCount?: LibraryResultCount;
  onOpenPalette?: () => void;
  /**
   * Device-asleep degradation: the query stays visible and typeable, only
   * the results panel behind it degrades — "kept-through-degradation."
   */
  disabled?: boolean;
};

/**
 * The Library screen header search — state lives in URL `searchParams`, not
 * here. The input is UNCONTROLLED: typing never leaves it. Exactly one
 * submit (Enter, or the clear button) calls onQueryChange, which writes the
 * URL — the single write path for `q`.
 */
export function LibrarySearchBar({
  query,
  onQueryChange,
  resultCount,
  onOpenPalette,
  disabled = false,
}: LibrarySearchBarProps) {
  return (
    <form
      className="flex items-center gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("q");
        onQueryChange(typeof value === "string" ? value.trim() : "");
      }}
    >
      <InputGroup className="max-w-sm">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          data-testid="library-search-input"
          defaultValue={query}
          disabled={disabled}
          key={query}
          name="q"
          placeholder="Search the archive…"
        />
        {query && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              aria-label="Clear search"
              onClick={() => onQueryChange("")}
              size="icon-xs"
              type="button"
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {resultCount && (
        <InputGroupText aria-live="polite" data-testid="library-result-count">
          {formatResultCount(resultCount)}
        </InputGroupText>
      )}
      {onOpenPalette && (
        <button
          className="text-muted-foreground"
          onClick={onOpenPalette}
          type="button"
        >
          <Kbd>⌘K</Kbd>
        </button>
      )}
    </form>
  );
}
