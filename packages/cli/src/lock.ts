import { randomUUID } from 'node:crypto';
import { unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureDir, inspect, read } from './files.js';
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

export async function locked<T>(ctx: Context, kind: string, task: (dir: string) => Promise<T>) {
  const dir = ensureDir(ctx.root, ctx.workspace);
  const name = kind + '.lock';
  const path = join(dir, name);
  const token = process.pid + ' ' + randomUUID();
  const info = inspect(dir, name);
  if (info) {
    const [pid, id] = read(dir, name, 1024).toString().split(' ');
    if (!id || alive(Number(pid))) fail('build/locked', 'Another operation owns this target.');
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
    return await task(dir);
  } finally {
    if (inspect(dir, name)?.isFile() && read(dir, name, 1024).toString() === token) unlinkSync(path);
  }
}
