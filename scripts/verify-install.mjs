// Runs with outbound networking disabled on Linux CI after installation.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, version] = process.argv.slice(2);
const bin = join(dir, 'node_modules/.bin/docs-kit');
const invoke = (...args) => execFileSync(bin, args, { cwd: dir, encoding: 'utf8', timeout: 120000 });
function run(...args) {
  const report = JSON.parse(invoke(...args, '--json'));
  assert.equal(report.exitCode, 0);
  assert.deepEqual(report.diagnostics, []);
  return report;
}
async function port() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const value = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return String(value);
}
async function search(base, dist) {
  const module = await import(pathToFileURL(join(dir, dist, 'pagefind/pagefind.js')));
  const index = module.createInstance({ basePath: base + '/pagefind/', baseUrl: '/', language: 'en' });
  try {
    for (const term of ['publishedexample', 'accountingtag']) {
      const { results } = await index.search(term);
      assert.equal(results.length, 1, term);
      assert.equal((await results[0].data()).url, '/ledger/');
    }
    assert.equal((await index.search('"unpublishedexample"')).results.length, 0);
  } finally {
    await index.destroy();
  }
}

assert.match(invoke('--help'), /docs-kit init/);
assert.equal(invoke('--version').trim(), version);
run('init', '--service', 'ledger', '--name', 'Ledger', '--locale', 'en', '--write');
run('doctor');
const page = join(dir, 'docs/internal/index.md');
writeFileSync(
  page,
  readFileSync(page, 'utf8').replace('tags: []', 'tags: [receipts, accountingtag]') +
    '\npublishedexample\n',
);
run('new', 'guides/sample.mdx', '--title', 'Sample', '--group', 'guides');
const sample = join(dir, 'docs/internal/guides/sample.mdx');
writeFileSync(sample, readFileSync(sample, 'utf8').replace('draft: true', 'draft: false'));
run('new', 'pending', '--title', 'unpublishedexample', '--group', 'guides');
assert.deepEqual(run('check', '--all').targets[0].counts, { documents: 3, drafts: 1, assets: 0 });
const [dist] = run('build').files;
assert.equal(dist, '.generated/docs-kit/ledger/internal/en/dist');
assert.equal(existsSync(join(dir, 'tmp')), false);
const { server } = run('preview', '--port', await port());
try {
  const scratch = join(dir, '.wtmp');
  assert.equal(existsSync(scratch), false);
  mkdirSync(scratch);
  rmSync(scratch, { recursive: true });
  assert.equal(run('preview', 'status').server.state, 'running');
  const { origin } = new URL(server.url);
  const home = await (await fetch(server.url)).text();
  assert.match(home, /publishedexample/);
  assert.doesNotMatch(home, /unpublishedexample/);
  assert.equal((await fetch(server.url + 'guides/sample/')).status, 200);
  assert.equal((await fetch(server.url + 'pending/')).status, 404);
  assert.equal((await fetch(origin + '/docs-kit.config.json')).status, 404);
  await search(origin, dist);
} finally {
  run('preview', 'stop');
}
assert.equal(run('preview', 'status').server.state, 'stopped');
assert.equal(existsSync(join(dir, 'tmp')), false);
console.log(
  'Installed CLI passed init, doctor, draft, MDX, build, preview, body + tag search and cleanup.',
);
