/**
 * holo fulcrum:binding-pack / fulcrum:binding-capture — thin CLI wiring for
 * FUL-PLAT-028's pinned-pack capture producer. All real logic lives in
 * packages/platform/src/fulcrum/binding-capture.ts.
 */
import { createSql } from '../../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../../db/connection.ts';
import {
  getBindingCapture,
  getBindingPack,
  importBindingPackSources,
  pinBindingPack,
  runBindingCapture,
  verifyBindingPack,
} from '../../fulcrum/binding-capture.ts';
import type { BindingCaptureV1, BindingPackV1 } from '../../fulcrum/binding-contract.ts';

async function withSql<T>(fn: (sql: ReturnType<typeof createSql>) => Promise<T>): Promise<T> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({ context: 'fulcrum binding-capture CLI' });
  const sql = createSql(databaseUrl);
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export type BindingPackCommandResult = { ok: true; result: BindingPackV1 };
export type BindingCaptureCommandResult = { ok: true; result: BindingCaptureV1 };
export type BindingPackVerifyCommandResult = {
  ok: true;
  result: { ok: boolean; packId: string; storedDigest: string; recomputedDigest: string };
};

export async function runFulcrumBindingPackPin(input: {
  mission: string;
  sourceIds: string[];
  label: string;
  maxOutputTokens: number;
}): Promise<BindingPackCommandResult> {
  const result = await withSql((sql) =>
    pinBindingPack(sql, {
      missionId: input.mission,
      sourceIds: input.sourceIds,
      label: input.label,
      maxOutputTokens: input.maxOutputTokens,
    })
  );
  return { ok: true, result };
}

export async function runFulcrumBindingPackImport(input: {
  mission: string;
  manifestPath: string;
  label: string;
  maxOutputTokens: number;
}): Promise<BindingPackCommandResult> {
  const result = await withSql((sql) =>
    importBindingPackSources(sql, {
      missionId: input.mission,
      manifestPath: input.manifestPath,
      label: input.label,
      maxOutputTokens: input.maxOutputTokens,
    })
  );
  return { ok: true, result };
}

export async function runFulcrumBindingPackShow(packId: string): Promise<BindingPackCommandResult> {
  const result = await withSql((sql) => getBindingPack(sql, packId));
  if (!result) throw new Error(`FULCRUM_PACK_NOT_FOUND: binding pack not found: ${packId}`);
  return { ok: true, result };
}

export async function runFulcrumBindingPackVerify(
  packId: string
): Promise<BindingPackVerifyCommandResult> {
  const result = await withSql((sql) => verifyBindingPack(sql, packId));
  return { ok: true, result };
}

export async function runFulcrumBindingCaptureRun(input: {
  mission: string;
  packId: string;
  invocations: number;
  idempotencyKey: string;
  expectPackDigest?: string;
}): Promise<BindingCaptureCommandResult> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({ context: 'fulcrum binding-capture CLI' });
  const result = await withSql((sql) =>
    runBindingCapture(sql, {
      missionId: input.mission,
      packId: input.packId,
      invocations: input.invocations,
      idempotencyKey: input.idempotencyKey,
      expectPackDigest: input.expectPackDigest,
      databaseUrl,
    })
  );
  return { ok: true, result };
}

export async function runFulcrumBindingCaptureShow(
  captureId: string
): Promise<BindingCaptureCommandResult> {
  const result = await withSql((sql) => getBindingCapture(sql, captureId));
  if (!result)
    throw new Error(`FULCRUM_CAPTURE_NOT_FOUND: binding capture not found: ${captureId}`);
  return { ok: true, result };
}
