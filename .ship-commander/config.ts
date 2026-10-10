export default {
  verification: [
    {
      id: 'typecheck',
      command: 'pnpm typecheck',
      executable: 'pnpm',
      argv: ['run', 'typecheck'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'lint',
      command: 'pnpm lint',
      executable: 'pnpm',
      argv: ['run', 'lint'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'boundaries',
      command: 'pnpm fallow:boundaries',
      executable: 'pnpm',
      argv: ['run', 'fallow:boundaries'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'unit',
      command: 'pnpm test',
      executable: 'pnpm',
      argv: [
        'exec',
        'vitest',
        'run',
        '--reporter=json',
        '--outputFile=node_modules/.cache/ship-commander/unit.json',
      ],
      timeoutMs: 600000,
      reportPath: 'node_modules/.cache/ship-commander/unit.json',
      countField: 'numTotalTests',
      stage: 'test',
    },
  ],
  holdoutRoot: './.ship-commander/holdouts',
  attempts: 3,
  commander: {
    agent: 'commander',
  },
  budget: {
    usd: null,
  },
};
