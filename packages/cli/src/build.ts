import { join } from 'node:path';
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { ensureDir, inspect, read } from './files.js';
import { edition } from './source.js';
import { reload } from './config.js';
import { locked } from './lock.js';
import { verifyOutput } from './verify.js';
import { engine, stage } from './stage.js';
import { fail, interrupted, version, type Context, type Edition } from './model.js';
import { pageBase } from '@anakonn/docs-core/compiler';

const marker = '.docs-kit.json';
type Stamp = { version: string; route: string; digest: string };
export function lastBuild(ctx: Context): Stamp {
  const path = ctx.workspace + '/dist/';
  const url = pageBase(ctx.service, ctx.target);
  try {
    const stamp = JSON.parse(read(ctx.root, path + marker, 4096).toString()) as Stamp;
    if (
      stamp.route === url &&
      /^[a-f0-9]{64}$/.test(stamp.digest) &&
      inspect(ctx.root, path + url.slice(1) + 'index.html')?.isFile() &&
      inspect(ctx.root, path + 'pagefind/pagefind.js')?.isFile()
    )
      return stamp;
  } catch {
    /* failed or incomplete outputs are never published */
  }
  fail('build/missing', 'Run docs-kit build for this target first.');
}

export function stale(ctx: Context, stamp: Stamp) {
  try {
    return stamp.version !== version || stamp.digest !== edition(reload(ctx)).digest;
  } catch {
    return true;
  }
}

function promote(dir: string, next: string, folder: string) {
  const current = join(dir, folder);
  const backup = join(dir, folder + '.previous');
  const previous = inspect(dir, folder);
  if (previous) {
    if (!previous.isDirectory() || !inspect(dir, folder + '/' + marker)?.isFile()) {
      fail('build/failed', 'Refusing to replace an unmanaged output directory.');
    }
    renameSync(current, backup);
  }
  try {
    renameSync(next, current);
  } catch (error) {
    if (previous) renameSync(backup, current);
    throw error;
  }
  if (previous) rmSync(backup, { recursive: true, force: true });
}

function recover(dir: string, folder: string) {
  const old = folder + '.previous';
  if (!inspect(dir, old)) return;
  if (!inspect(dir, old + '/' + marker)?.isFile()) fail('build/failed', 'Unexpected output backup.');
  if (!inspect(dir, folder)) renameSync(join(dir, old), join(dir, folder));
  else rmSync(join(dir, old), { recursive: true, force: true });
}

export async function render(ctx: Context, data: Edition, search: boolean, signal?: AbortSignal) {
  return locked(ctx, 'render', async () => {
    const dir = ensureDir(ctx.root, ctx.workspace);
    const folder = search ? 'dist' : 'live';
    recover(dir, folder);
    const temp = mkdtempSync(join(dir, '.stage-'));
    try {
      stage(temp, data);
      await engine(temp, ctx, data, search, signal);
      if (signal?.aborted) interrupted();
      const output = join(temp, 'dist');
      verifyOutput(output, data.snapshot, search);
      const stamp: Stamp = { version, route: pageBase(ctx.service, ctx.target), digest: data.digest };
      writeFileSync(join(output, marker), JSON.stringify(stamp), { flag: 'wx', mode: 0o600 });
      ensureDir(ctx.root, ctx.workspace);
      promote(dir, output, folder);
      return stamp;
    } finally {
      rmSync(temp, { force: true, recursive: true });
    }
  });
}
