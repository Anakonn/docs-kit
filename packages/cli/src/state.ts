import { randomUUID, createHash } from 'node:crypto';
import { renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect, read, ensureDir } from './files.js';
import { fail, type Context, type Kind, type Language } from './model.js';
import { alive } from './lock.js';
import { pageBase } from '@anakonn/docs-core/compiler';

export type Start = { ctx: Context; kind: Kind; port: number; drafts: boolean; lang: Language };
export type State = { pid: number; port: number; id: string; owner: string };
export const controlPath = '/.docs-kit/control';
export function serverUrl(ctx: Context, port: number) {
  return `http://127.0.0.1:${port}` + pageBase(ctx.service, ctx.target);
}
export function identify(ctx: Context, kind: Kind) {
  return createHash('sha256')
    .update(JSON.stringify([ctx.root, ctx.workspace, kind]))
    .digest('hex');
}
export function ownership(): never {
  fail('server/ownership', 'Cannot verify the owner of this server.');
}
export function filePath(ctx: Context, kind: Kind) {
  return ctx.workspace + '/' + kind + '.json';
}

export function state(ctx: Context, kind: Kind) {
  const path = filePath(ctx, kind);
  if (!inspect(ctx.root, path)) return;
  const entry = JSON.parse(read(ctx.root, path, 2048).toString()) as State;
  if (
    entry.owner !== identify(ctx, kind) ||
    !Number.isInteger(entry.port) ||
    entry.port < 1024 ||
    entry.port > 65535 ||
    typeof entry.id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(entry.id)
  )
    ownership();
  if (!alive(entry.pid)) {
    unlinkSync(join(ctx.root, path));
    return;
  }
  return entry;
}

export function logs(ctx: Context, kind: Kind) {
  const path = ctx.workspace + '/' + kind + '.log';
  if (!inspect(ctx.root, path)) return [];
  return read(ctx.root, path, 256 * 1024)
    .toString()
    .split('\n')
    .filter(Boolean)
    .slice(-100);
}

export function log(ctx: Context, kind: Kind, message: string) {
  const dir = ensureDir(ctx.root, ctx.workspace);
  const lines = logs(ctx, kind);
  lines.push(new Date().toISOString() + ' ' + message.replaceAll(/[\r\n]/g, ' ').slice(0, 600));
  const temp = join(dir, '.' + randomUUID());
  writeFileSync(temp, lines.slice(-100).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temp, join(dir, kind + '.log'));
}

export async function control(entry: State, stop = false) {
  const url = `http://127.0.0.1:${entry.port}` + controlPath;
  try {
    const response = await fetch(url, {
      method: stop ? 'POST' : 'GET',
      redirect: 'error',
      headers: { 'x-docs-kit-instance': entry.id },
      signal: AbortSignal.timeout(stop ? 12000 : 2500),
    });
    if (!response.ok || (await response.text()) !== entry.owner) ownership();
  } catch {
    ownership();
  }
}
