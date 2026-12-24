import { randomUUID } from 'node:crypto';
import { unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureDir, inspect, readIfPresent } from './files.js';
import { fail, type Context } from './model.js';

export function alive(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

function inUse(lock: Buffer) {
  const [pid, id] = lock.toString().split(' ');
  // A partially written lock cannot establish that the target is free.
  const owner = Number(pid);
  return !id || !Number.isSafeInteger(owner) || owner <= 0 || alive(owner);
}

// Losing a control JSON file cannot prove that its listener has closed.
export function listening(ctx: Context, kind: string) {
  const path = ctx.runtime + '/' + kind + '-listener.lock';
  const lock = readIfPresent(ctx.root, path, 1024);
  return !!lock && inUse(lock);
}

export async function locked<T>(ctx: Context, kind: string, task: () => Promise<T>) {
  const dir = ensureDir(ctx.root, ctx.runtime);
  const name = kind + '.lock';
  const path = join(dir, name);
  const token = process.pid + ' ' + randomUUID();
  const info = inspect(dir, name);
  const existing = info && readIfPresent(dir, name, 1024);
  if (info && existing) {
    if (inUse(existing)) fail('build/locked', 'Another operation owns this target.');
    if (inspect(dir, name)?.ino === info.ino) unlinkSync(path);
  }
  try {
    writeFileSync(path, token, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      fail('build/locked', 'Another operation owns this target.');
    throw error;
  }
  try {
    return await task();
  } finally {
    if (readIfPresent(dir, name, 1024)?.toString() === token) unlinkSync(path);
  }
}
