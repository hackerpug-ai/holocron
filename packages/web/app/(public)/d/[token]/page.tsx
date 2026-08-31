import { RoutePlaceholder } from "@/components/RoutePlaceholder";

/**
 * The highest-volume surface in the product, and the only one with no chrome
 * worth speaking of. Server component: no client JavaScript ships from here.
 */
export default function PublicReaderPage() {
  return (
    <RoutePlaceholder
      calm
      route="/d/[token]"
      name="Public reader"
      ucs={[
        "UC-READ-01",
        "UC-READ-02",
        "UC-READ-03",
        "UC-READ-04",
        "UC-READ-05",
      ]}
      intent="What the stranger sees. Complete document rendering with figures, a slim provenance band, the reader's own colour scheme, and text as the first paint."
      states={["document", "withdrawn", "unreachable"]}
    />
  );
}
