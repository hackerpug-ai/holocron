import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:os';
import type { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { MIGRATE_EXIT } from '../migrate/source.ts';
import { ReaderRefusal, readLinkOnce } from './link-check.ts';
import type { ShareLink } from './share-state.ts';

const beat = 1000;
const cacheWindow = 60_000;

type Phase = 'before' | 'during' | 'after';
type Failure = { at: string; phase: Phase; reason: string };
type Figure = { id: string; hash: string | null };
function track(row: ShareLink) {
  const figures = new Map<string, Figure>();
  if (row.state === 'live') {
    for (const { id, content_hash } of row.figures) {
      figures.set(encodeURIComponent(id), { id, hash: content_hash?.toLowerCase() ?? null });
    }
  }
  return {
    row,
    figures,
    bodyHash: '',
    wrongOrigin: false,
    counts: {
      firstOpen: '',
      lastOpen: '',
      opens: 0,
      direct: 0,
      stored: 0,
      directDuring: 0,
      directAfter: 0,
      figuresCompared: 0,
      failures: [] as Failure[],
      missing: [] as string[],
    },
  };
}
type Tracked = ReturnType<typeof track>;

async function observe(reader: string, link: Tracked, path?: string) {
  try {
    return await readLinkOnce(reader, link.row, path);
  } catch (error) {
    if (error instanceof ReaderRefusal) {
      link.wrongOrigin = true;
      return { failure: error.message };
    }
    return { failure: 'could not read response' };
  }
}

async function checkFigure(
  reader: string,
  link: Tracked,
  path: string,
  figure: Figure,
  phase: Phase
) {
  const answer = await observe(reader, link, path);
  const label = `figure ${figure.id}`;
  if ('failure' in answer) return `${label}: ${answer.failure}`;
  if (answer.status !== 200) return `${label}: HTTP ${answer.status}`;
  // Inline references need not have a hash in D1. Pin their first bytes too.
  if (phase === 'before' && !figure.hash) figure.hash = answer.sha256;
  if (answer.sha256 !== figure.hash) return `${label}: different bytes`;
  link.counts.figuresCompared++;
}

async function sample(reader: string, link: Tracked, phase: Phase, running: () => boolean) {
  const { row, counts } = link;
  const at = new Date().toISOString();
  counts.firstOpen ||= at;
  counts.lastOpen = at;
  counts.opens++;
  const problems: string[] = [];
  const answer = await observe(reader, link);
  if ('failure' in answer) problems.push(answer.failure);
  else if (row.state === 'withdrawn') {
    if (!answer.calm || answer.cache !== null)
      problems.push(`expected withdrawn page, got HTTP ${answer.status}`);
    else counts.direct++;
  } else if (!answer.content) {
    problems.push(`expected document, got HTTP ${answer.status}`);
  } else {
    const { title, bodyHash, figures } = answer.content;
    if (title !== row.title.replace(/\s+/gu, ' ').trim()) problems.push('different title');
    if (phase === 'before') {
      link.bodyHash = bodyHash;
      for (const [path, id] of figures) {
        if (!link.figures.has(path)) link.figures.set(path, { id, hash: null });
      }
    } else if (link.bodyHash !== bodyHash) problems.push('different body');
    if (answer.cache === 'MISS') {
      counts.direct++;
      if (phase === 'during' && running()) counts.directDuring++;
      if (phase === 'after') counts.directAfter++;
    } else if (answer.cache === 'HIT') counts.stored++;
    else problems.push('missing or invalid x-holocron-cache');
  }
  const figures = await Promise.all(
    [...link.figures].map(([path, figure]) => checkFigure(reader, link, path, figure, phase))
  );
  for (const problem of figures) if (problem) problems.push(problem);
  if (problems.length) counts.failures.push({ at, phase, reason: problems.join(', ') });
}

// Preserve the command's streams as they arrive. Withhold only a possible
// prefix of a private value at a chunk boundary, even without a newline.
async function relay(stream: Readable, output: NodeJS.WriteStream, secrets: string[]) {
  let pending = '';
  const write = async (text: string) => {
    if (text && !output.write(text)) await once(output, 'drain');
  };
  stream.setEncoding('utf8');
  for await (const chunk of stream) {
    pending += chunk;
    // Replace whole matches *before* splitting off a potential prefix. The
    // last character of a complete token can itself begin another token.
    for (const secret of secrets) pending = pending.replaceAll(secret, '[redacted]');
    let keep = 0;
    for (const secret of secrets) {
      for (let size = Math.min(pending.length, secret.length - 1); size > keep; size--) {
        if (pending.endsWith(secret.slice(0, size))) {
          keep = size;
          break;
        }
      }
    }
    const end = pending.length - keep;
    await write(pending.slice(0, end));
    pending = pending.slice(end);
  }
  await write(pending);
}

type Command = { startedAt: string; endedAt: string; exitCode: number; launchFailed?: boolean };
async function runCommand(
  [file, ...args]: string[],
  secrets: string[],
  sampleDuring: (running: () => boolean) => void
): Promise<Command> {
  if (!file) throw new ReaderRefusal('Give a command after --.');
  const startedAt = new Date().toISOString();
  // Give the command its own group. A terminal interrupt and a signal sent
  // only to the watch must each reach the command and its children once.
  const child = spawn(file, args, { detached: true, stdio: ['inherit', 'pipe', 'pipe'] });
  const forward = (signal: NodeJS.Signals) => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      child.kill(signal);
    }
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  for (const signal of signals) process.on(signal, forward);
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    try {
      await once(child, 'spawn');
    } catch (error) {
      const exitCode =
        error instanceof Error && 'code' in error && error.code === 'ENOENT' ? 127 : 126;
      process.stderr.write('holo links watch: could not start the command.\n');
      return { startedAt, endedAt: new Date().toISOString(), exitCode, launchFailed: true };
    }
    const exited = once(child, 'exit');
    const streams = Promise.all([
      relay(child.stdout, process.stdout, secrets),
      relay(child.stderr, process.stderr, secrets),
    ]);
    // Descendants can hold the pipes open beyond the command's lifetime.
    const tick = () => sampleDuring(() => child.exitCode === null && child.signalCode === null);
    tick();
    timer = setInterval(tick, beat);
    const [code, signal] = await exited;
    clearInterval(timer);
    const endedAt = new Date().toISOString();
    await streams;
    const exitCode = code ?? 128 + constants.signals[signal as NodeJS.Signals];
    return { startedAt, endedAt, exitCode };
  } finally {
    clearInterval(timer);
    for (const signal of signals) process.off(signal, forward);
  }
}

export async function watchLinks(
  rows: ShareLink[],
  reader: string,
  argv: string[],
  secrets: string[]
) {
  const links = rows.map(track);
  const round = (phase: Phase, running = () => false) =>
    Promise.all(links.map((link) => sample(reader, link, phase, running)));
  const failed = () => links.reduce((sum, link) => sum + link.counts.failures.length, 0);
  await round('before');
  let command: Command | null = null;
  let status: number = links.some((link) => link.wrongOrigin)
    ? MIGRATE_EXIT.refused
    : MIGRATE_EXIT.couldNotCheck;
  if (!failed()) {
    // A slow or timed-out read must neither stall the beat nor vanish when
    // the process exits. Retain only outstanding rounds, never all the pages.
    const pending = new Set<ReturnType<typeof round>>();
    command = await runCommand(argv, secrets, (running) => {
      const work = round('during', running);
      pending.add(work);
      void work.then(() => pending.delete(work));
    });
    const deadline = performance.now() + cacheWindow + beat;
    const live = links.filter((link) => link.row.state === 'live');
    // Ctrl-C after exit ends the cache wait. Still account for every open
    // already in flight and report any missing direct reads.
    let interrupted = false;
    const stopWaiting = () => {
      interrupted = true;
    };
    process.on('SIGINT', stopWaiting);
    try {
      await Promise.all([...pending, round('after')]);
      // A HIT is a good open. Wait for normal expiry to prove the archive answered.
      while (
        !interrupted &&
        !failed() &&
        live.every((link) => link.counts.directDuring) &&
        live.some((link) => !link.counts.directAfter) &&
        performance.now() < deadline
      ) {
        await delay(beat);
        if (!interrupted) await round('after');
      }
    } finally {
      process.off('SIGINT', stopWaiting);
    }
    for (const { counts } of live) {
      if (!counts.directDuring) counts.missing.push('No direct page during the command.');
      if (!counts.directAfter) counts.missing.push('No direct page after the command.');
    }
    status = failed()
      ? MIGRATE_EXIT.notDone
      : !command.launchFailed && live.some((link) => link.counts.missing.length)
        ? MIGRATE_EXIT.couldNotCheck
        : command.exitCode;
  }
  return {
    command,
    status,
    failed: failed(),
    links: links.map(({ row, counts }) => ({ row, counts })),
  };
}
