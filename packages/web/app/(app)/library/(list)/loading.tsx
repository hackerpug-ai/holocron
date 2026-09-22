import { Spinner } from "@/components/ui/spinner";

/**
 * Navigation feedback for the library list. The list awaits the device
 * status probe, then the documents prefetch; without this file the shell
 * sat frozen on the old view for the whole render. Next.js shows this
 * boundary the moment a navigation to `/library` starts; the rail and
 * header above it stay mounted.
 *
 * The reading column is a sibling (`library/[documentId]`), not a child of
 * this route group, so it does not inherit the boundary. A loading boundary
 * on `(app)` would wrap that page, and vinext would commit the shell at
 * HTTP 200 before `notFound()` can set 404.
 */
export default function Loading() {
  return (
    <div
      className="grid h-full place-items-center"
      data-testid="app-view-loading"
    >
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  );
}
