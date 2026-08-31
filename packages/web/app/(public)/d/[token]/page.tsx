import { PublicReaderScreen } from "@/components/screens/PublicReaderScreen";

/**
 * TODO(data-wiring): no origin fetch exists yet (`hono-app.ts` origin proxy
 * per `06-external-dependencies.md`). Real data replaces this; withdrawn
 * documents call `notFound()` and unreachable origins throw, handled by the
 * sibling `not-found.tsx` / `error.tsx`.
 */
async function getPublicDocument(_token: string) {
  return {
    markdown: "# Untitled\n\nThis document has no content yet.",
    assetBase: `/d/${_token}/assets`,
    publisher: "",
    publishedAt: new Date().toISOString(),
    category: "",
    readingTime: "0 min",
    wordCount: "0 words",
  };
}

export default async function PublicReaderPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const doc = await getPublicDocument(token);

  return <PublicReaderScreen {...doc} />;
}
