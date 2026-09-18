import { DocumentScreen } from "@/components/screens/DocumentScreen";

/** TODO(data-wiring): no document backend exists anywhere in this repo yet
 * (LIB11-003 wires this to documents.byId). Until then every id renders the
 * not-found state. */
async function getDocument(_documentId: string) {
  return null as null | {
    title: string;
    markdown: string;
    assetBase: string;
    publishedAt: string;
    publishedAtLabel: string;
    category: string | null;
    readingTime: string;
    wordCount: string;
  };
}

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  const doc = await getDocument(documentId);

  if (!doc) return <DocumentScreen state="not-found" />;

  return <DocumentScreen state="document" {...doc} />;
}
