import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const dest = resolve('tmp/packages');
mkdirSync(dest, { recursive: true });
const files = ['LICENSE', 'README.md', 'NOTICE.md', 'package.json'];
const required = {
  core: [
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
  if (kind === 'cli') {
    assert.equal(manifest.bin['docs-kit'], 'dist/cli.js');
    assert.equal(manifest.dependencies['@anakonn/docs-core'], manifest.version);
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
const packages = ['core', 'cli'].map(pack);
assert.equal(packages[0].version, packages[1].version);
writeFileSync(resolve(dest, 'manifest.json'), JSON.stringify(packages, null, 2) + '\n');
