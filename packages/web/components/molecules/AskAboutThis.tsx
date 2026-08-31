"use client";

import { MessageSquareIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export type AskAboutThisProps = {
  /** Passage + its scroll position, so the operator can be restored on return. */
  onAsk: (passage: string) => void;
  containerRef: React.RefObject<HTMLElement | null>;
};

/**
 * The Library's only AI affordance — exactly one control on a selection,
 * sitting outside the measure.
 *
 * `onAsk` only carries the quoted passage today: the hand-off into a *live*
 * chat composer (landing in Chats with the passage pre-filled) needs
 * `PromptInput`, which is BLK-01. This molecule's own affordance — appear on
 * selection, disappear otherwise — has no chat dependency and is complete.
 */
export function AskAboutThis({ onAsk, containerRef }: AskAboutThisProps) {
  const [selection, setSelection] = useState<{
    text: string;
    rect: DOMRect;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleSelectionChange = () => {
      const sel = document.getSelection();
      const text = sel?.toString().trim();
      if (
        !text ||
        !sel ||
        sel.rangeCount === 0 ||
        !container.contains(sel.anchorNode)
      ) {
        setSelection(null);
        return;
      }
      setSelection({ text, rect: sel.getRangeAt(0).getBoundingClientRect() });
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    return () =>
      document.removeEventListener("selectionchange", handleSelectionChange);
  }, [containerRef]);

  if (!selection) return null;

  return (
    <Button
      className="-translate-x-1/2 fixed z-20"
      onClick={() => {
        onAsk(selection.text);
        setSelection(null);
      }}
      size="sm"
      style={{
        // Prefer floating above the selection; flip below when there isn't
        // room, so a selection near the top of the viewport doesn't push the
        // control off-screen.
        top:
          selection.rect.top < 44
            ? selection.rect.bottom + 8
            : selection.rect.top - 44,
        left: selection.rect.left + selection.rect.width / 2,
      }}
    >
      <MessageSquareIcon />
      Ask about this
    </Button>
  );
}
