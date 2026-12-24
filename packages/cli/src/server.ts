import { fork } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { filePath, control, serverUrl, state, logs, ownership, type Start } from './state.js';
import type { Arguments } from './args.js';
import { diagnostic, fail, Failure, type Context, type Kind, type Report } from './model.js';
import { lastBuild, stale } from './build.js';
import { locked, listening } from './lock.js';
import { inspect } from './files.js';

function launch(start: Start, signal: AbortSignal) {
  const worker = fork(new URL('./worker.js', import.meta.url), [], {
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    execArgv: [],
    env: { PATH: process.env.PATH, ASTRO_TELEMETRY_DISABLED: '1' },
  });
  const abort = () => {
    worker.kill('SIGTERM');
  };
  signal.addEventListener('abort', abort, { once: true });
  return new Promise<void>((resolve, reject) => {
    worker.once('error', reject);
    worker.once('exit', () =>
      reject(
        new Failure(signal.aborted ? 130 : 2, [
          diagnostic('server/failed', 'The local server stopped before it was ready.'),
        ]),
      ),
    );
    worker.once('message', (result: Failure & { ready?: boolean }) => {
      if (result.ready) resolve();
      else reject(new Failure(result.code, result.issues));
    });
    worker.send(start);
  }).finally(() => {
    signal.removeEventListener('abort', abort);
    if (worker.connected) worker.disconnect();
    worker.unref();
  });
}

function previewNotice(ctx: Context, report: Report) {
  if (stale(ctx, lastBuild(ctx)))
    report.diagnostics.push({
      ...diagnostic('build/stale', 'This preview is older than your sources. Run docs-kit build again.'),
      severity: 'warning',
    });
}
async function startServer(start: Start, report: Report, signal: AbortSignal) {
  const { ctx, kind, port } = start;
  if (kind === 'preview') previewNotice(ctx, report);
  await launch(start, signal);
  const entry = state(ctx, kind);
  if (!entry) ownership();
  await control(entry);
  const url = serverUrl(ctx, port);
  const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
  await response.body?.cancel();
  if (!response.ok) {
    await control(entry, true);
    fail('server/failed', 'The local page did not respond.');
  }
  report.server = { state: 'running', url };
}

async function confirmClosed(ctx: Context, kind: Kind) {
  for (let i = 0; i < 100 && listening(ctx, kind); i++) await delay(30);
  if (listening(ctx, kind)) ownership();
}

async function manage(
  ctx: Context,
  kind: Kind,
  args: Arguments,
  report: Report,
  notes: string[],
  signal: AbortSignal,
) {
  const entry = state(ctx, kind);
  if (args.action === 'logs') notes.push(...logs(ctx, kind));
  if (!entry) {
    await confirmClosed(ctx, kind);
    if (args.action) {
      report.server = { state: 'stopped' };
      return;
    }
    const port = Number(args.options.port ?? (kind === 'dev' ? 4322 : 4323));
    await startServer(
      { ctx, kind, port, drafts: !!args.options.drafts, lang: args.lang },
      report,
      signal,
    );
    return;
  }
  await control(entry);
  const url = serverUrl(ctx, entry.port);
  if (!args.action) {
    notes.push(url);
    fail('server/running', 'A server is already running at ' + url);
  }
  if (args.action === 'stop') {
    await control(entry, true);
    const path = filePath(ctx, kind);
    for (let i = 0; i < 100 && inspect(ctx.root, path); i++) await delay(30);
    if (inspect(ctx.root, path)) ownership();
    await confirmClosed(ctx, kind);
    report.server = { state: 'stopped' };
  } else {
    if (kind === 'preview') previewNotice(ctx, report);
    report.server = { state: 'running', url };
  }
}

export async function server(
  ctx: Context,
  kind: Kind,
  args: Arguments,
  report: Report,
  notes: string[],
  signal: AbortSignal,
) {
  if (args.action && !inspect(ctx.root, ctx.runtime)) {
    report.server = { state: 'stopped' };
    return;
  }
  await locked(ctx, kind, () => manage(ctx, kind, args, report, notes, signal));
}
