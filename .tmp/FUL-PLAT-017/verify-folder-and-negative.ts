/**
 * FUL-PLAT-017 manual verification — folder-based compile entrypoint,
 * stdout formatting, and the malformed-contract negative control.
 */
import { createSql } from '../../packages/platform/src/db/client.ts';
import {
  compileFulcrumMissionContractFolder,
  formatFulcrumApplyStdout,
  FulcrumContractError,
} from '../../packages/platform/src/fulcrum/contract-compile.ts';

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron_nonprod';

async function main(): Promise<void> {
  // 1. Folder-based apply + stdout format
  const result = await compileFulcrumMissionContractFolder(
    '.tmp/FUL-PLAT-017/fixtures/sleep-discipline/v1',
    { databaseUrl: DATABASE_URL }
  );
  console.log('folder apply result:', JSON.stringify(result));
  console.log('apply stdout:', formatFulcrumApplyStdout(result));

  // 2. Negative control: malformed contract (unknown component kind) writes 0 rows
  const sql = createSql(DATABASE_URL);
  try {
    const [before] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM weight_versions WHERE mission_id = 'verify-folder-malformed'
    `;
    let caughtCode: string | undefined;
    try {
      await compileFulcrumMissionContractFolder('.tmp/FUL-PLAT-017/fixtures/malformed', {
        databaseUrl: DATABASE_URL,
      });
    } catch (error) {
      caughtCode = error instanceof FulcrumContractError ? error.code : `NOT_TYPED:${String(error)}`;
    }
    const [after] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM weight_versions WHERE mission_id = 'verify-folder-malformed'
    `;
    console.log('negative control caught code:', caughtCode);
    console.log('weight_versions before:', before?.count, 'after:', after?.count);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('VERIFY_FAILED', error);
    process.exit(1);
  });
