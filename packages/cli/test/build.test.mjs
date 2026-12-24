import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { workspace, port, invoke, target, runtime } from './helpers.mjs';
import { loadConfig, context } from '../dist/config.js';
import { edition } from '../dist/source.js';
import { verifyOutput } from '../dist/verify.js';

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
const pdf = (label) => Buffer.from('%PDF-1.7\n% ' + label + '\n%%EOF\n');
function attachments(root) {
  const docs = join(root, 'docs/internal');
  const assets = join(docs, 'assets');
  mkdirSync(assets);
  writeFileSync(join(assets, 'preview.gif'), gif);
  for (const name of ['shared', 'unpublished', 'unused'])
    writeFileSync(join(assets, name + '.pdf'), pdf(name + 'internalfile'));
  const published = join(docs, 'guides/refund.mdx');
  const initial = readFileSync(published);
  appendFileSync(published, '\n![Preview](../assets/preview.gif)\n\n[Shared](../assets/shared.pdf)\n');
  appendFileSync(
    join(docs, 'guides/reversal.md'),
    '\n[Extra](../assets/unpublished.pdf) [Shared](../assets/shared.pdf)\n',
  );
  return () => writeFileSync(published, initial);
}
async function search(root, dir, flags, expected, excluded) {
  const running = invoke(root, ['preview', ...flags, '--port', await port()]);
  try {
    assert.deepEqual(running.diagnostics, []);
    const { origin } = new URL(running.server.url);
    const api = await import(pathToFileURL(join(dir, 'pagefind/pagefind.js')));
    const index = api.createInstance({
      basePath: origin + '/pagefind/',
      baseUrl: '/',
      language: running.targets[0].locale,
    });
    try {
      for (const [term, url] of expected) {
        const matches = await index.search(term);
        assert.ok(matches.results.length > 0, term);
        assert.equal((await matches.results[0].data()).url, url);
      }
      // Pagefind can match parts of a query. Check exact terms and the stored text independently.
      const fragments = join(dir, 'pagefind/fragment');
      const stored = readdirSync(fragments).map((f) =>
        gunzipSync(readFileSync(join(fragments, f))).toString(),
      );
      for (const term of excluded) {
        assert.equal((await index.search('"' + term + '"')).results.length, 0, term);
        for (const fragment of stored) assert.ok(!fragment.includes(term), term);
      }
    } finally {
      await index.destroy();
    }
  } finally {
    invoke(root, ['preview', 'stop', ...flags]);
  }
}

test('restricted MDX gallery, shared assets, tag search, draft filtering and last-reference cleanup', async (t) => {
  const root = workspace(t);
  copyFileSync(
    new URL('../../../fixtures/components.mdx', import.meta.url),
    join(root, 'docs/internal/gallery.mdx'),
  );
  const unreference = attachments(root);
  const report = invoke(root, ['build']);
  assert.deepEqual(report.files, [target + '/dist']);
  assert.equal(existsSync(join(root, 'tmp')), false);
  assert.deepEqual(report.targets[0].counts, { documents: 4, drafts: 1, assets: 3 });
  const out = join(root, report.files[0]);
  const assets = join(out, 'doc-assets');
  assert.equal(readdirSync(assets).length, 2);
  assert.deepEqual(
    readFileSync(
      join(assets, createHash('sha256').update(pdf('sharedinternalfile')).digest('hex') + '.pdf'),
    ),
    pdf('sharedinternalfile'),
  );
  assert.equal(existsSync(join(out, 'ledger/guides/reversal/index.html')), false);
  const gallery = readFileSync(join(out, 'ledger/gallery/index.html'), 'utf8');
  assert.match(gallery, /total\.js/);
  assert.match(gallery, /role="tab"/);
  assert.doesNotMatch(gallery, /draftreversal|거래 취소/);
  assert.equal((gallery.match(/<h1\b/g) ?? []).length, 1);
  await search(
    root,
    out,
    [],
    [
      ['ledgerinternal', '/ledger/'],
      ['gallerytag', '/ledger/gallery/'],
      ['reconciliationtag', '/ledger/'],
    ],
    ['draftreversal', 'englishrefund'],
  );
  unreference();
  assert.equal(invoke(root, ['build']).targets[0].counts.assets, 2);
  assert.deepEqual(readdirSync(assets), []);
});

test('each public locale is isolated from drafts, internal pages and the other locale', async (t) => {
  const root = workspace(t);
  attachments(root);
  for (const [locale, word, other] of [
    ['en', 'englishrefund', 'koreareceipt'],
    ['ko', 'koreareceipt', 'englishrefund'],
  ]) {
    const flags = ['--audience', 'public', '--locale', locale];
    const out = join(root, invoke(root, ['build', ...flags]).files[0]);
    const unpublished = [
      'ledgerinternal',
      'reconciliationtag',
      'draftreversal',
      'internalfile',
      'example.org/reference',
      other,
    ];
    assert.deepEqual(readdirSync(join(out, 'doc-assets')), []);
    for (const file of readdirSync(out, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const data = readFileSync(join(file.parentPath, file.name));
      for (const term of unpublished) assert.ok(!data.includes(term), file.name + ' contains ' + term);
    }
    const route = '/' + locale + '/ledger/';
    assert.equal(existsSync(join(out, route, 'refund/index.html')), locale === 'en');
    await search(root, out, flags, [[word, route + (locale === 'en' ? 'refund/' : '')]], unpublished);
  }
});

test('render errors, stale locks and missing search outputs cannot replace the previous build', (t) => {
  const root = workspace(t);
  const out = join(root, invoke(root, ['build']).files[0]);
  const before = readFileSync(join(out, 'ledger/index.html'));
  const guard = join(root, runtime, 'render.lock');
  writeFileSync(guard, process.pid + ' active');
  assert.equal(invoke(root, ['build'], 2).diagnostics[0].ruleId, 'build/locked');
  rmSync(guard);
  const index = join(root, 'docs/internal/index.md');
  const original = readFileSync(index);
  appendFileSync(index, '\n[missing](missing.md)\n');
  invoke(root, ['build'], 1);
  writeFileSync(index, original);
  const data = edition(context(root, loadConfig(root), { audience: 'internal', locale: 'ko' }));
  const stage = join(root, 'candidate');
  const candidate = join(stage, 'pagefind/pagefind-entry.json');
  mkdirSync(join(stage, 'pagefind'), { recursive: true });
  for (const path of ['ledger', 'doc-assets'])
    cpSync(join(out, path), join(stage, path), { recursive: true });
  writeFileSync(candidate, '{"languages":{}}');
  assert.throws(
    () => verifyOutput(stage, data.snapshot, true),
    (err) => err.issues[0].ruleId === 'build/failed',
  );
  assert.deepEqual(readFileSync(join(out, 'ledger/index.html')), before);
  assert.deepEqual(invoke(root, ['preview', 'status']).server, { state: 'stopped' });
});
