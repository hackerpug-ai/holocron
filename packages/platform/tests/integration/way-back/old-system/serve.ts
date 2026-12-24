// Start only the real HTTP surface, with no queue workers or outside providers.
import { createHonoApp } from '../../../../src/http/hono-app.ts';

const app = createHonoApp();
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: app.fetch });
const routes = app.routes
  .filter(
    ({ method, path }) =>
      path.startsWith('/api/') && !['ALL', 'GET', 'HEAD', 'OPTIONS'].includes(method)
  )
  .map(({ method, path }) => ({ method, path }));
process.stdout.write(`${JSON.stringify({ origin: server.url.origin, routes })}\n`);
