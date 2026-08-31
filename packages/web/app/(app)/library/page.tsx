import { RoutePlaceholder } from "@/components/RoutePlaceholder";

export default function LibraryPage() {
  return (
    <RoutePlaceholder
      route="/library"
      name="Library"
      ucs={["UC-LIB-01", "UC-LIB-02", "UC-SHARE-02"]}
      intent="Hybrid search over the whole archive, filter chips bound to URL searchParams, and share state visible on every row rather than hidden behind a menu."
      states={["results", "empty-archive", "no-matches", "device-asleep"]}
    />
  );
}
