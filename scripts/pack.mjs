import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

import { fileURLToPath } from 'node:url';
import { archives, kinds } from './workspace.mjs';
const dest = fileURLToPath(archives);
mkdirSync(dest, { recursive: true });
const files = ['LICENSE', 'README.md', 'NOTICE.md', 'package.json'];
const required = {
  astro: [
    'dist/index.js',
    'dist/index.d.ts',
    'dist/types.d.ts',
    'schemas/site-config-v1.schema.json',
    'schemas/public-site-config-v1.schema.json',
  ],
  github: ['dist/index.js', 'dist/index.d.ts', 'dist/reader.d.ts'],
  core: [
    'dist/integration.js',
    'dist/integration.d.ts',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/types.d.ts',
    'dist/compiler.js',
    'schemas/config-v1.schema.json',
    'schemas/report-v1.schema.json',
  ],
  cli: [
    'dist/cli.js',
    'dist/worker.js',
    'dist/renderer.js',
    'templates/content.config.ts',
    'templates/live.js',
    'templates/preview.css',
    ...['en', 'ko'].flatMap((lang) =>
      ['draft.md', 'draft.mdx', 'index.md'].map((n) => 'templates/' + lang + '/' + n),
    ),
  ],
};
function pack(kind) {
  const out = execFileSync(
    'pnpm',
    ['--dir', 'packages/' + kind, 'pack', '--json', '--pack-destination', dest],
    { encoding: 'utf8' },
  );
  const info = JSON.parse(out);
  const archive = info.filename;
  const hash = createHash('sha512').update(readFileSync(archive)).digest('base64');
  assert.equal(info.integrity, 'sha512-' + hash);
  const paths = info.files.map((f) => f.path);
  for (const expected of [...files, ...required[kind]]) assert.ok(paths.includes(expected), expected);
  for (const name of paths) {
    if (!files.includes(name) && !required[kind].includes(name))
      assert.match(name, /^dist\/[\w-]+(?:\.js|\.d\.ts)$/);
  }
  const manifest = JSON.parse(
    execFileSync('tar', ['-xOzf', archive, 'package/package.json'], { encoding: 'utf8' }),
  );
  assert.equal(manifest.name, '@anakonn/docs-' + kind);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.publishConfig.access, 'public');
  assert.ok(!manifest.scripts);
  assert.doesNotMatch(JSON.stringify(manifest.dependencies), /workspace:|file:|link:/);
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.repository.directory, 'packages/' + kind);
  const payload = execFileSync('tar', ['-xOzf', archive], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 8,
  });
  assert.doesNotMatch(JSON.stringify(manifest), /workspace:/);
  assert.doesNotMatch(
    payload,
    /\/Users\/|\/Volumes\/|\/home\/runner\/|gh[pors]_[\w-]{30,}|npm_[\w-]{30,}|BEGIN (RSA |OPENSSH )?PRIVATE KEY/,
  );
  if (kind !== 'core') assert.equal(manifest.dependencies['@anakonn/docs-core'], manifest.version);
  if (kind === 'cli') {
    assert.equal(manifest.bin['docs-kit'], 'dist/cli.js');
    const mode = execFileSync('tar', ['-tvzf', archive, 'package/dist/cli.js'], { encoding: 'utf8' });
    assert.match(mode, /^-rwx/);
    assert.match(
      execFileSync('tar', ['-xOzf', archive, 'package/dist/cli.js'], { encoding: 'utf8' }),
      /^#!\/usr\/bin\/env node\n/,
    );
  }
  const result = {
    name: manifest.name,
    version: manifest.version,
    filename: basename(archive),
    integrity: info.integrity,
    files: paths.sort(),
  };
  console.log(result.filename, paths.length + ' files', result.integrity);
  return result;
}
const packages = kinds.map(pack);
assert.equal(new Set(packages.map((p) => p.version)).size, 1);
writeFileSync(resolve(dest, 'manifest.json'), JSON.stringify(packages, null, 2) + '\n');
