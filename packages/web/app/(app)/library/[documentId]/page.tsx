import { QueryClient } from "@tanstack/react-query";
import { getTRPCErrorFromUnknown, TRPCError } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { retryDocument } from "@/app/(app)/library/[documentId]/actions";
import { DocumentShareBar } from "@/components/library/DocumentShareBar";
import { DocumentScreen } from "@/components/screens/DocumentScreen";
import { documentProvenance } from "@/lib/document-body/provenance";
import type { DocumentRecord } from "@/server/device/mcp";
import { createContext } from "@/server/trpc/context";
import { appRouter } from "@/server/trpc/routers/_app";

/** The same strict uuid grammar `documents.byId` enforces at its input — an
 * id that fails it is refused here, before any device hop. */
const DOCUMENT_ID_SCHEMA = z.string().uuid();

/**
 * `/library/[documentId]` — the operator's reading column on real data
 * (LIB11-003), riding the same server tRPC caller pattern as `/library`
 * (SHELL08-002). One context, one query client, this request's session
 * headers. The page's own order is load-bearing:
 *
 *   1. `headers()` awaited OUTSIDE any try (SHELL07-007: it is this render's
 *      dynamic opt-in; swallowing its error bakes the subtree as static).
 *   2. The session resolves through `createContext` FIRST — null (absent,
 *      forged, or the proxy gate skipped by `x-holocron-inner-render`)
 *      redirects to /sign-in before any device request is ever constructed.
 *      The layout cannot be relied on for this: Next may render the layout
 *      and the page concurrently, and a cookie-less request that reaches the
 *      layout's fallthrough renders children with no chrome at all.
 *   3. A malformed id is refused locally with `notFound()` — zero device
 *      round trips; the device never sees an id the BFF would reject.
 *   4. `device.status` is probed before `documents.byId` (SHELL08-002's
 *      probe-first discipline): an unreachable device is NAMED asleep with
 *      Retry; a device that ANSWERED and refused the Worker's own key is
 *      named unauthorized — never a /sign-in redirect, which would loop
 *      (signing in cannot fix the Worker's key).
 *   5. `documents.byId`: the device's exact bare-null not-found maps to
 *      `notFound()` (HTTP 404 with the sibling not-found state); ANY other
 *      failure renders the asleep state — a device outage must never
 *      masquerade as a missing document.
 *
 * The mount differs from the public `/d/<token>` reader ONLY by `assetBase`
 * (`/library/<id>/assets`, the authed asset route) and the publisher label;
 * the provenance band is derived by the ONE shared cascade in
 * `lib/document-body/provenance.ts`, so both bands agree by construction.
 */
export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;

  // 1. This request's own headers (the session cookie inside them) — the
  // shape `createContext` reads. Awaited outside any try (SHELL07-007).
  const requestHeaders = new Headers();
  (await headers()).forEach((value, key) => {
    requestHeaders.set(key, value);
  });

  // 2. Session FIRST — before the uuid gate, before the device probe.
  const context = await createContext(
    new Request("http://localhost/library", { headers: requestHeaders }),
  );
  if (!context.session) redirect("/sign-in");

  // 3. Grammar gate: a malformed id costs zero device round trips.
  if (!DOCUMENT_ID_SCHEMA.safeParse(documentId).success) notFound();

  const queryClient = new QueryClient();
  const proxy = createTRPCOptionsProxy({
    router: appRouter,
    ctx: context,
    queryClient,
  });

  // 4. Probe first: the probe resolves IN BAND on device failure under its
  // own 3s budget, so an unreachable or refusing device is named before the
  // byId budget is ever spent.
  const status = await queryClient.fetchQuery(
    proxy.device.status.queryOptions({}),
  );
  if (status.state === "unreachable" || status.state === "auth_failed") {
    const asleep = status.state === "unreachable";
    return (
      <DocumentScreen
        state="device-unreachable"
        onRetry={asleep ? retryDocument.bind(null, documentId) : undefined}
        status={asleep ? "asleep" : "unauthorized"}
      />
    );
  }

  // 5. The document itself. `fetchQuery` rethrows the procedure's error, so
  // the device's exact bare-null answer — the router's NOT_FOUND — maps to
  // the framework's 404 with the sibling not-found state, and every OTHER
  // failure renders asleep — never not-found, never an empty column.
  let document: DocumentRecord;
  try {
    document = await queryClient.fetchQuery(
      proxy.documents.byId.queryOptions({ id: documentId }),
    );
  } catch (error) {
    const trpcError =
      error instanceof TRPCError ? error : getTRPCErrorFromUnknown(error);
    if (trpcError.code === "NOT_FOUND") notFound();
    return (
      <DocumentScreen
        state="device-unreachable"
        onRetry={retryDocument.bind(null, documentId)}
        status="asleep"
      />
    );
  }

  return (
    <>
      <DocumentShareBar
        documentId={documentId}
        initialShared={document.isPublic}
        initialUrl={document.shareUrl ?? undefined}
      />
      <DocumentScreen
        assetBase={`/library/${documentId}/assets`}
        category={document.category}
        markdown={document.content}
        state="document"
        title={document.title}
        {...documentProvenance({
          createdAt: document.createdAt,
          date: document.date,
          markdown: document.content,
          publishedAt: document.publishedAt,
        })}
      />
    </>
  );
}
