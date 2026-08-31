import { RoutePlaceholder } from "@/components/RoutePlaceholder";

export default function DocumentPage() {
  return (
    <RoutePlaceholder
      calm
      route="/library/[documentId]"
      name="Document"
      ucs={["UC-LIB-03", "UC-LIB-04", "UC-SHARE-01"]}
      intent="The operator's reading column — the same DocumentBody module the public page renders, differing only by assetBase. Selecting a passage offers exactly one control."
      states={["document", "not-found", "device-asleep", "text-selected"]}
    />
  );
}
