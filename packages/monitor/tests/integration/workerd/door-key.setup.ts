/**
 * DPRB-001 — the workerd lane's Node-side global setup.
 *
 * The in-workerd case has no filesystem and no process, so the key and the raw
 * tool count are minted out here, in Node, and handed through vitest `provide`.
 * Both come from the real system:
 *
 * - `bin/holo clients issue dprb-wd-<run> --scopes archive:read --env preview`
 *   creates a real `client_keys` row in the preview D1 and prints the one secret
 *   this run will use. The secret stays in this process's memory and in the
 *   provided context; it is never logged and never written to disk.
 * - one raw `tools/list` POST to the preview door counts what the door actually
 *   serves, so the workerd verdict is compared against the door rather than a
 *   constant that ages as the catalog grows.
 *
 * The returned function is the teardown: it revokes the client whether the case
 * passed, failed or never ran, so a run never leaves an active key behind.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The preview `dprb-wd-<run>` client's secret, minted by this setup. */
    dprbDoorKey: string;
    /** The preview door's raw `tools/list` count, read by this setup. */
    dprbToolCount: number;
  }
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../../..');
const HOLO = path.join(REPO_ROOT, 'bin', 'holo');
const PREVIEW_DOOR = 'https://holocron-archive-preview.justin-d51.workers.dev/mcp';

/** One run's suffix, so a name is always fresh and a re-run never collides. */
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs one real command and returns its exit code and both streams. */
function execFile(file: string, args: readonly string[], timeoutMs = 180_000): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[dprb001] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      finish({ code: -1, stdout, stderr });
    }, timeoutMs);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

/**
 * One `bin/holo` invocation that fails the whole lane when the CLI refuses: a
 * setup that cannot mint a key must not hand a made-up one to the case.
 */
async function holo(args: readonly string[]): Promise<string> {
  const answer = await execFile(HOLO, args);
  if (answer.code !== 0) {
    throw new Error(
      `bin/holo ${args.join(' ')} exited ${answer.code}\n${answer.stdout}\n${answer.stderr}`
    );
  }
  return answer.stdout;
}

/**
 * Counts the door's tools with one raw `tools/list` POST, read the way a
 * hand-written client reads the stateless door: the answer arrives as an SSE
 * `data:` line.
 */
async function rawToolCount(url: string, key: string): Promise<number> {
  const answer = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  const text = await answer.text();
  if (answer.status !== 200) {
    throw new Error(`raw tools/list answered ${answer.status}: ${text.slice(0, 200)}`);
  }
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length));
  if (data.length === 0)
    throw new Error(`raw tools/list answered no SSE data line: ${text.slice(0, 200)}`);
  const message = JSON.parse(data[0] as string) as { result?: { tools?: unknown[] } };
  const tools = message.result?.tools;
  if (!Array.isArray(tools)) throw new Error('raw tools/list answered no tools array');
  return tools.length;
}

/** Mints the run's preview key, counts the door, and returns the revoke teardown. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const name = `dprb-wd-${RUN}`;
  const stdout = await holo([
    'clients',
    'issue',
    name,
    '--scopes',
    'archive:read',
    '--env',
    'preview',
  ]);
  const secrets = [...stdout.matchAll(/^secret: (holo_\S+)$/gm)].map((match) => match[1]);
  if (secrets.length !== 1) {
    // Nothing to revoke when no row was created; the lane fails closed here.
    throw new Error(`clients issue ${name} printed ${secrets.length} secret lines`);
  }
  const key = secrets[0] as string;

  let toolCount: number;
  try {
    toolCount = await rawToolCount(PREVIEW_DOOR, key);
  } catch (error) {
    // The key exists now, so it is revoked before the error leaves this setup.
    await holo(['clients', 'revoke', name, '--env', 'preview']);
    throw error;
  }

  console.log(`[DPRB-001] issued ${name} on preview; raw tools/list count ${toolCount}`);
  project.provide('dprbDoorKey', key);
  project.provide('dprbToolCount', toolCount);

  return async () => {
    const revoked = await holo(['clients', 'revoke', name, '--env', 'preview']);
    console.log(`[DPRB-001] ${revoked.trim()}`);
  };
}
