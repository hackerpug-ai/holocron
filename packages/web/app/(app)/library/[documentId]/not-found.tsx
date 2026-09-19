import { DocumentScreen } from "@/components/screens/DocumentScreen";

/**
 * `/library/[documentId]`'s not-found boundary (LIB11-003): rendered INSIDE
 * the operator shell whenever the page calls `notFound()` — a malformed id,
 * or the device's exact bare-null answer for an id the archive does not
 * hold. The framework serves it at HTTP 404; the shell's navigation stays
 * (this file renders inside `app/(app)/layout.tsx`), and no title or body
 * fragment of any document ever leaks into it.
 */
export default function DocumentNotFound() {
  return <DocumentScreen state="not-found" />;
}
