"use client";

import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";

export type ShareControlProps = {
  shared: boolean;
  url?: string;
  onToggle: (next: boolean) => void | Promise<void>;
  revocationBoundSeconds?: number;
  /**
   * A permanent disabled state, independent of the transient `pending` write
   * — "the switch is disabled while the device is away — that cannot be
   * confirmed is not offered." Unlike `pending`, this doesn't clear itself.
   */
  deviceAsleep?: boolean;
};

/**
 * "One document, one link." Publish, copy, and verify from one control —
 * copy confirmation uses the Base UI toast manager (`toast.add({ title,
 * description })`), never the old `sonner`-style `toast(...)` call, which the
 * PRD notes now silently does nothing under this registry.
 */
export function ShareControl({
  shared,
  url,
  onToggle,
  revocationBoundSeconds = 60,
  deviceAsleep = false,
}: ShareControlProps) {
  const [pending, setPending] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied">("idle");

  const handleToggle = async (next: boolean) => {
    setPending(true);
    try {
      await onToggle(next);
    } finally {
      setPending(false);
    }
  };

  const handleCopy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopyStatus("copied");
    toast.add({ title: "Link copied" });
    setTimeout(() => setCopyStatus("idle"), 2000);
  };

  return (
    <Field orientation="horizontal">
      <FieldLabel htmlFor="share-toggle">
        <FieldContent>
          <FieldTitle>Share publicly</FieldTitle>
          <FieldDescription>
            {deviceAsleep
              ? "Your holocron is asleep — sharing can't be confirmed right now."
              : `Anyone with the link can read this. Turning it off stops the link within ${revocationBoundSeconds} seconds.`}
          </FieldDescription>
        </FieldContent>
        <Switch
          checked={shared}
          disabled={pending || deviceAsleep}
          id="share-toggle"
          onCheckedChange={handleToggle}
        />
      </FieldLabel>
      {shared && url && (
        <div className="flex items-center gap-2">
          <Button onClick={handleCopy} size="sm" variant="outline">
            {copyStatus === "copied" ? <CheckIcon /> : <CopyIcon />}
            {copyStatus === "copied" ? "Copied" : "Copy link"}
          </Button>
          <Button
            render={
              // biome-ignore lint/a11y/useAnchorContent: Base UI's `render` prop merges Button's own children ("Open" text) into this element at runtime; aria-label is also set.
              <a
                aria-label="Open"
                href={url}
                rel="noopener noreferrer"
                target="_blank"
              />
            }
            size="sm"
            variant="ghost"
          >
            <ExternalLinkIcon />
            Open
          </Button>
        </div>
      )}
    </Field>
  );
}
