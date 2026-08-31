"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type TocHeading = {
  id: string;
  label: string;
};

export type TableOfContentsProps = {
  headings: TocHeading[];
};

/**
 * The margin table of contents in the ≥1440px gutter track — outside the
 * measure, so chrome is permitted, but it "stays quiet."
 *
 * `COMPONENT-GAPS.md` originally marked this "verified covered" because the
 * `ReadingColumn` mockup carries a `toc` boolean prop — that call was wrong.
 * A prop that toggles a mockup's own internal placeholder is not a built
 * component; nothing in the 10 atoms + 8 molecules rendered an actual
 * heading list until this pass.
 */
export function TableOfContents({ headings }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string | null>(
    headings[0]?.id ?? null,
  );

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActiveId(visible.target.id);
      },
      { rootMargin: "-10% 0px -80% 0px" },
    );

    for (const heading of headings) {
      const el = document.getElementById(heading.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [headings]);

  if (headings.length === 0) return null;

  return (
    <nav
      aria-label="On this page"
      className="text-caption text-muted-foreground"
    >
      <ul className="flex flex-col gap-2 border-border border-l">
        {headings.map((heading) => (
          <li key={heading.id}>
            <a
              className={cn(
                "-ml-px block border-l-2 py-0.5 pl-3",
                activeId === heading.id
                  ? "border-primary text-foreground"
                  : "border-transparent hover:text-foreground",
              )}
              href={`#${heading.id}`}
            >
              {heading.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
