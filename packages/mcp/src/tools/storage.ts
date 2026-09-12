/**
 * Document storage tools — delegated to platform MCP (S31-05).
 */
import type { PlatformMcpClient } from "../platform/mcp-client.ts";

export interface StoreDocumentInput {
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface StoreDocumentOutput {
  documentId: string;
  title: string;
  embeddingStatus?: string;
  pendingEmbeddingCount?: number;
  passageCount?: number;
  embeddingJobId?: string | null;
}

export interface UpdateDocumentInput {
  documentId: string;
  title?: string;
  content?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateDocumentOutput {
  documentId: string;
  updated: boolean;
  embeddingStatus?: string;
  pendingEmbeddingCount?: number;
  passageCount?: number;
  embeddingJobId?: string | null;
}

export interface ShareDocumentInput {
  documentId: string;
  isPublic?: boolean;
}

/**
 * Lockstep twin of SHARE_DOCUMENT_DESCRIPTION in packages/platform/src/public-docs.ts
 * (derived there from PUBLIC_DOCS_ORIGIN). @holocron/mcp-unified cannot depend on the
 * platform, so parity is asserted in tests/unit/public-share-mcp-tools.test.ts.
 */
export const SHARE_DOCUMENT_DESCRIPTION =
  'Share a document at https://docs.holocrnlib.com/d/<token>. Returns shareUrl. Revoke with unshare_document.';

export interface ShareDocumentOutput {
  documentId: string;
  isPublic: true;
  shareToken?: string;
  shareUrl: string;
}

export interface UnshareDocumentInput {
  documentId: string;
}

export interface UnshareDocumentOutput {
  documentId: string;
  isPublic: false;
}

export async function storeDocument(
  client: PlatformMcpClient,
  input: StoreDocumentInput
): Promise<StoreDocumentOutput> {
  return client.callTool<StoreDocumentOutput>("store_document", {
    title: input.title,
    content: input.content,
    ...(input.metadata !== undefined && { metadata: input.metadata }),
  });
}

export async function updateDocument(
  client: PlatformMcpClient,
  input: UpdateDocumentInput
): Promise<UpdateDocumentOutput> {
  return client.callTool<UpdateDocumentOutput>("update_document", {
    documentId: input.documentId,
    ...(input.title !== undefined && { title: input.title }),
    ...(input.content !== undefined && { content: input.content }),
    ...(input.metadata !== undefined && { metadata: input.metadata }),
  });
}

export async function shareDocument(
  client: PlatformMcpClient,
  input: ShareDocumentInput
): Promise<ShareDocumentOutput> {
  return client.callTool<ShareDocumentOutput>("share_document", {
    documentId: input.documentId,
    ...(input.isPublic !== undefined && { isPublic: input.isPublic }),
  });
}

export async function unshareDocument(
  client: PlatformMcpClient,
  input: UnshareDocumentInput
): Promise<UnshareDocumentOutput> {
  return client.callTool<UnshareDocumentOutput>("unshare_document", {
    documentId: input.documentId,
  });
}
