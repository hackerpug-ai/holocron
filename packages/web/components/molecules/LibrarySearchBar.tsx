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

export type LibrarySearchBarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  /** e.g. { shown: 7, total: 142 } — omitted while the query is empty. */
  resultCount?: { shown: number; total: number };
  onOpenPalette?: () => void;
  /**
   * Device-asleep degradation: the query stays visible and typeable, only
   * the results panel behind it degrades — "kept-through-degradation."
   */
  disabled?: boolean;
};

/**
 * The Library screen header search — state lives in URL `searchParams`, not
 * here; this component is a controlled view over that state.
 */
export function LibrarySearchBar({
  query,
  onQueryChange,
  resultCount,
  onOpenPalette,
  disabled = false,
}: LibrarySearchBarProps) {
  return (
    <div className="flex items-center gap-3">
      <InputGroup className="max-w-sm">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          disabled={disabled}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search the archive…"
          value={query}
        />
        {query && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              aria-label="Clear search"
              onClick={() => onQueryChange("")}
              size="icon-xs"
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {resultCount && (
        <InputGroupText>
          {resultCount.shown} of {resultCount.total} documents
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
    </div>
  );
}
