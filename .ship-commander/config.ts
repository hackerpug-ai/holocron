export default {
  verification: [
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
  attempts: 1,
  commander: {
    agent: 'commander',
  },
  budget: {
    usd: null,
  },
};
