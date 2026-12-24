import { join, dirname, resolve } from 'node:path';
import {
  accessSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { fail } from './model.js';

export function projectRoot(dir = '.') {
  const root = realpathSync(resolve(dir));
  if (!lstatSync(root).isDirectory()) fail('runtime/unavailable', 'Choose a repository directory.');
  return root;
}

function parts(path: string) {
  const names = path.split('/');
  if (!path || /[\p{Cc}\\]/u.test(path) || names.some((n) => n === '' || n === '.' || n === '..')) {
    fail('path/invalid', 'Expected a repository-relative path.', undefined, 1);
  }
  return names;
}

function parent(root: string, folders: string[], create: boolean) {
  let here = root;
  for (const name of folders) {
    here = join(here, name);
    if (create) {
      try {
        mkdirSync(here, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
    const info = lstatSync(here, { throwIfNoEntry: false });
    if (!info) return;
    if (!info.isDirectory())
      fail('path/invalid', 'Expected directories without symbolic links.', folders.join('/'), 1);
  }
  return here;
}
export function ensureDir(root: string, path: string) {
  const dir = parent(root, parts(path), true);
  if (!dir) fail('runtime/unavailable', 'Unable to create the directory.', path);
  return dir;
}

export function inspect(root: string, path: string) {
  const names = parts(path);
  const name = names.pop()!;
  const dir = parent(root, names, false);
  if (!dir) return;
  const info = lstatSync(join(dir, name), { throwIfNoEntry: false });
  if (info && !info.isFile() && !info.isDirectory())
    fail('path/invalid', 'Symbolic links and special files are not allowed.', path, 1);
  return info;
}

export function checkFolder(root: string, workspace: string) {
  let dir = workspace;
  while (dir !== '.') {
    const info = inspect(root, dir);
    if (info && !info.isDirectory())
      fail('runtime/unavailable', 'The output path must be a directory.', dir);
    if (info) break;
    dir = dirname(dir);
  }
  accessSync(join(root, dir), constants.W_OK);
}

export function read(root: string, path: string, limit: number, rule = 'source/limit') {
  const data = readIfPresent(root, path, limit, rule);
  if (!data) fail('runtime/unavailable', 'Cannot read the required file.', path);
  return data;
}

// A worker can release its lock between lstat and open. Only absence is optional.
export function readIfPresent(root: string, path: string, limit: number, rule = 'source/limit') {
  const info = inspect(root, path);
  if (!info) return;
  if (!info.isFile()) fail('runtime/unavailable', 'Cannot read the required file.', path);
  let fd: number;
  try {
    fd = openSync(join(root, path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  try {
    const file = fstatSync(fd);
    if (!file.isFile() || file.ino !== info.ino || file.dev !== info.dev)
      fail('runtime/unavailable', 'File changed while reading.', path);
    if (file.size > limit)
      fail(rule, 'This file exceeds the allowed size.', path, rule === 'config/invalid' ? 2 : 1);
    const data = readFileSync(fd);
    if (data.length !== file.size) fail('runtime/unavailable', 'File changed while reading.', path);
    return data;
  } finally {
    closeSync(fd);
  }
}

function collision(path: string): never {
  fail('path/collision', 'Destination already exists. Choose a different path.', path, 1);
}
export function freePath(root: string, path: string) {
  if (inspect(root, path)) collision(path);
}
function create(root: string, path: string, text: string, owned: Map<string, Stats>) {
  ensureParent(root, path);
  const full = join(root, path);
  let fd: number;
  try {
    fd = openSync(full, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') collision(path);
    throw error;
  }
  try {
    owned.set(path, fstatSync(fd));
    writeFileSync(fd, text);
  } finally {
    closeSync(fd);
  }
}
function ensureParent(root: string, path: string) {
  if (dirname(path) !== '.') ensureDir(root, dirname(path));
}
export function createFiles(root: string, plan: Map<string, string>) {
  const owned = new Map<string, Stats>();
  try {
    for (const [path, text] of plan) create(root, path, text, owned);
  } catch (error) {
    for (const [path, original] of owned) {
      const current = inspect(root, path);
      if (current?.ino === original.ino && current.dev === original.dev) unlinkSync(join(root, path));
    }
    throw error;
  }
}
