import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { assetUrl } from '@anakonn/docs-core/compiler';
import { fail, Failure, diagnostic, type Edition, type Context } from './model.js';
import { content, sourceFile, type Job } from './pages.js';

const vendors = [
  'astro',
  '@astrojs/starlight',
  '@astrojs/markdown-remark',
  '@astrojs/mdx',
  'sharp',
  'pagefind',
  'satteri',
];

function dependency(name: string) {
  const resolved =
    name === 'satteri'
      ? createRequire(import.meta.resolve('@astrojs/starlight')).resolve(name)
      : fileURLToPath(import.meta.resolve(name));
  let directory = dirname(resolved);
  while (directory !== dirname(directory)) {
    const path = join(directory, 'package.json');
    if (existsSync(path) && (JSON.parse(readFileSync(path, 'utf8')) as { name?: string }).name === name)
      return directory;
    directory = dirname(directory);
  }
  return fail('runtime/unavailable', 'Install the CLI with all its runtime dependencies.');
}

export function dependencies() {
  return vendors.map((name) => ({ name, dir: dependency(name) }));
}

export function stage(dir: string, edition: Edition) {
  const { snapshot, files } = edition;
  for (const { name, dir: from } of dependencies()) {
    const to = join(dir, 'node_modules', name);
    mkdirSync(dirname(to), { recursive: true });
    symlinkSync(from, to, 'dir');
  }
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: Object.fromEntries(vendors.map((name) => [name, '*'])),
    }),
  );
  writeFileSync(join(dir, 'tsconfig.json'), '{}');
  mkdirSync(join(dir, 'src'));
  for (const file of ['content.config.ts', 'preview.css']) {
    copyFileSync(new URL('../templates/' + file, import.meta.url), join(dir, 'src', file));
  }
  for (const [index, doc] of snapshot.documents.entries()) {
    const path = join(dir, sourceFile(snapshot, doc));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content(snapshot, index));
  }
  mkdirSync(join(dir, 'public/doc-assets'), { recursive: true });
  for (const asset of snapshot.assets) {
    const bytes = files.get(asset.path);
    if (!bytes || createHash('sha256').update(bytes).digest('hex') !== asset.sha256)
      fail('build/failed', 'Attachment bytes changed after validation.', asset.path);
    writeFileSync(join(dir, 'public', assetUrl(asset)), bytes);
  }
}

export function engine(
  dir: string,
  ctx: Context,
  edition: Edition,
  search: boolean,
  signal?: AbortSignal,
) {
  const job: Job = { snapshot: edition.snapshot, policy: ctx.policy, search };
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(process.execPath, [fileURLToPath(new URL('./renderer.js', import.meta.url))], {
      cwd: dir,
      stdio: ['pipe', 'ignore', 'ignore'],
      signal,
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        TMPDIR: dir,
        ASTRO_TELEMETRY_DISABLED: '1',
        CI: '1',
        NO_COLOR: '1',
        NODE_ENV: 'production',
      },
    });
    proc.stdin.on('error', () => {
      /* A failed spawn closes stdin before exit. */
    });
    proc.stdin.end(JSON.stringify(job));
    proc.on('error', (error) => {
      if (!signal?.aborted) reject(error);
    });
    proc.on('close', (code) => {
      if (signal?.aborted)
        reject(new Failure(130, [diagnostic('runtime/interrupted', 'Build interrupted.')]));
      else if (code === 0) resolve();
      else
        reject(
          new Failure(2, [
            diagnostic(
              'build/failed',
              'Astro or Pagefind could not render this target. The previous build is unchanged.',
              ctx.source,
            ),
          ]),
        );
    });
  });
}
