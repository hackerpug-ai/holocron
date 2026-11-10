/**
 * The one process runner the MOVE steps share: a command, its stdin, both
 * streams, and a hard timeout. Also the two small answers built on it — the
 * first line a person reads from a tool's stderr, and a plain sleep.
 *
 * This module knows nothing about the old system: no SSH alias, no Docker, no
 * Postgres. It settles instead of throwing, so each caller names its own refusal.
 */
import { spawn } from 'node:child_process';

/** One finished process: its exit, its stdout and its stderr. */
type ProcessResult = { code: number; stdout: string; stderr: string };

/** Run one process, feed it stdin, and collect both streams. */
export function runProcess(
  command: string,
  args: readonly string[],
  options: { input?: string; timeoutMs: number }
): Promise<ProcessResult> {
  return new Promise((resolveResult) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: ProcessResult): void => {
      if (settled) return;
      settled = true;
      resolveResult(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({
        code: -1,
        stdout,
        stderr: `${stderr}\n${command} did not finish within ${options.timeoutMs}ms`,
      });
    }, options.timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    // A remote that exits before reading the statement closes stdin mid-write;
    // that EPIPE is the refusal already reported through stderr, not a crash.
    child.stdin.on('error', () => {});
    child.on('close', (code) => {
      clearTimeout(timer);
      finish({ code: code ?? -1, stdout, stderr });
    });
    child.stdin.end(options.input ?? '');
  });
}

/** The first non-empty line of a tool's stderr — what a person reads first. */
export function firstLine(stderr: string): string {
  const line = stderr
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return line ?? 'no output';
}

/** Sleep for a positive number of milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}
