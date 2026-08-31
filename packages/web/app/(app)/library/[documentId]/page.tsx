import { toggleDocumentShare } from "@/app/(app)/library/[documentId]/actions";
import { DocumentScreen } from "@/components/screens/DocumentScreen";

/** TODO(data-wiring): no document backend exists anywhere in this repo yet. */
async function getDocument(_documentId: string) {
  return null as null | {
    markdown: string;
    assetBase: string;
    publisher: string;
    publishedAt: string;
    category: string;
    readingTime: string;
    wordCount: string;
    shared: boolean;
    shareUrl?: string;
    deviceStatus: "online" | "asleep";
  };
}

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  const doc = await getDocument(documentId);

  if (!doc) return <DocumentScreen found={false} />;

  return (
    <DocumentScreen
      {...doc}
      found
      onToggleShare={toggleDocumentShare.bind(null, documentId)}
    />
  );
}
