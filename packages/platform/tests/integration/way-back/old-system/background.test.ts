import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { upsertFileObject } from '../../../../src/blob/file-objects.ts';
import { publishDocumentForRun } from '../../../../src/mission/document-publish.ts';
import {
  startResearchSession,
  updateResearchSessionStatus,
} from '../../../../src/research/session-writer.ts';
import { finalizeResearchCommit } from '../../../../src/research/workflow/commit.ts';
import { emptyLedger } from '../../../../src/research/workflow/schemas.ts';
import { pauseOldSystem } from '../../../../src/way-back/old-system-pause.ts';
import { withDatabase } from './database.ts';
import { moving } from './service.ts';

it('AC-3 preserves the report and reports no publication when running writers hit the database fence', async () => {
  await withDatabase(async ({ sql, url }) => {
    const query = 'A research question';
    const started = await startResearchSession({ sql, query, idempotencyKey: randomUUID() });
    if (!started.ok) throw new Error(started.error);
    const { sessionId } = started;
    await updateResearchSessionStatus(sessionId, 'running', { sql });
    await pauseOldSystem(url);
    await expect(
      publishDocumentForRun(sql, {
        sourceRunId: randomUUID(),
        title: 'Mission',
        content: 'document',
      })
    ).rejects.toThrow('ARCHIVE_PAUSED');
    await expect(upsertFileObject(sql, { contentHash: 'a'.repeat(64) })).rejects.toThrow(
      'ARCHIVE_PAUSED'
    );
    const report = 'Preserve this finished report.';
    const previous = process.env.DATABASE_URL;
    const override = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    try {
      process.env.DATABASE_URL = url;
      process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
      const result = await finalizeResearchCommit({
        sql,
        sessionId,
        report,
        system: 'simple',
        status: 'completed',
        stopReason: 'no_evidence',
        round: 1,
        ledger: emptyLedger({
          query,
          mode: 'quick',
          maxRounds: 1,
          wallBudgetMs: 1000,
          tokenBudget: 1000,
          toolcallBudget: 1,
          startedAtMs: Date.now(),
        }),
      });
      expect(result).toMatchObject({ documentId: null, report, publishError: moving.message });
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
      if (override === undefined) delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      else process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = override;
    }
    expect(
      await sql`select document_id,findings from research_sessions where id=${sessionId}`
    ).toMatchObject([
      { document_id: null, findings: { report, documentId: null, publishError: moving.message } },
    ]);
    expect(await sql`select * from documents`).toHaveLength(0);
    expect(await sql`select * from file_objects`).toHaveLength(0);
  });
});
