"use client";

import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ShareUrlReadout } from "./ShareUrlReadout";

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
 * "One document, one link." Publish, copy, and verify from one control.
 * Copy confirmation uses the Base UI toast manager (`toast.add`), and only
 * from `clipboard.writeText`'s fulfilment handler. The rejection handler
 * names the failure and does nothing else.
 */
export function ShareControl({
  shared,
  url,
  onToggle,
  revocationBoundSeconds = 60,
  deviceAsleep = false,
}: ShareControlProps) {
  const uid = useId();
  const switchId = `${uid}-switch`;
  const titleId = `${uid}-title`;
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

  const handleCopy = () => {
    if (!url) return;
    navigator.clipboard.writeText(url).then(
      () => {
        setCopyStatus("copied");
        toast.add({ title: "Link copied" });
        setTimeout(() => setCopyStatus("idle"), 2000);
      },
      () => {
        toast.add({
          type: "error",
          priority: "high",
          title: "Couldn't copy the link",
          description: "Select the address and copy it by hand.",
        });
      },
    );
  };

  return (
    <Field data-share-surface="document-view">
      <FieldLabel className="w-full items-start">
        <FieldContent>
          <FieldTitle id={titleId}>Public link</FieldTitle>
          <FieldDescription>
            {deviceAsleep
              ? "Your holocron is asleep — sharing can't be confirmed right now."
              : `Anyone with the link can read this. Turning it off stops the link within ${revocationBoundSeconds} seconds.`}
          </FieldDescription>
        </FieldContent>
        <span className="flex shrink-0 items-center gap-2">
          {pending ? <Spinner aria-label="Updating the public link" /> : null}
          <Switch
            aria-labelledby={titleId}
            checked={shared}
            data-share-affordance="toggle"
            disabled={pending || deviceAsleep}
            id={switchId}
            onCheckedChange={handleToggle}
          />
        </span>
      </FieldLabel>
      {shared && url ? (
        <>
          <ShareUrlReadout url={url} />
          <div className="flex items-center gap-2">
            <Button
              data-share-affordance="copy"
              onClick={handleCopy}
              size="sm"
              type="button"
              variant="outline"
            >
              {copyStatus === "copied" ? <CheckIcon /> : <CopyIcon />}
              {copyStatus === "copied" ? "Copied" : "Copy link"}
            </Button>
            <Button
              data-share-affordance="open"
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
        </>
      ) : null}
    </Field>
  );
}
