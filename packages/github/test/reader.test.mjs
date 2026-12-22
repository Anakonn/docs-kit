import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { githubReader, resolveSources, readPublicSources, readSources } from '../dist/index.js';

const source = { id: 'ledger', repository: 'Example/ledger', repositoryId: 42 };
const other = { id: 'invoice', repository: 'Example/invoice', repositoryId: 43 };
const scope = {
  site: { repository: 'Example/handbook', repositoryId: 41 },
  allowed: [source, other],
  branch: 'preview',
};
const hash = (digit) => digit.repeat(40);
const pin = { ...source, commitSha: hash('a'), treeSha: hash('b') };
const signal = new AbortController().signal;
function fixture(multilingual = false) {
  const files = new Map(),
    blobs = new Map(),
    trees = new Map();
  const calls = [];
  function blob(path, body) {
    const bytes = Buffer.from(body);
    const sha = createHash('sha1')
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex');
    const entry = { path, sha, type: 'blob', mode: '100644', size: bytes.length };
    files.set(path, entry);
    blobs.set(sha, bytes);
    return entry;
  }
  function tree(path, num, entries) {
    const sha = hash(num);
    trees.set(sha, { sha, truncated: false, tree: entries });
    return { path, sha, type: 'tree', mode: '040000' };
  }
  const config = {
    schemaVersion: 1,
    service: 'ledger',
    ...(multilingual ? { public: { locales: ['en', 'ko'], defaultLocale: 'en' } } : {}),
    internal: { locale: 'en', repositoryFiles: ['README.md'] },
  };
  const docs = tree('internal', 'd', [
    blob(
      '_service.yaml',
      'name: Ledger\nalias: Demo\nicon: book\ndescription: Test\ngroups: [{id: guides, label: Guides, order: 1}]',
    ),
    blob('index.md', '---\ntitle: Intro\nsidebar: {group: guides}\n---\n\n[Guide](assets/file.pdf)'),
    tree('assets', 'e', [blob('file.pdf', '%PDF-1.7\nsample\n%%EOF'), blob('ignored.pdf', 'unused')]),
    blob('.gitkeep', ''),
  ]);
  const languages = multilingual
    ? ['en', 'ko'].map((l, i) =>
        tree(l, i ? '1' : '2', [
          blob(
            '_service.yaml',
            'name: Guide\nalias: Demo\nicon: book\ndescription: Help\ngroups: [{id: basics, label: Help, order: 1}]',
          ),
          blob('index.md', '---\ntitle: ' + l + '\nsidebar: {group: basics}\n---\n\n' + l + ' help'),
        ]),
      )
    : [blob('hidden.md', 'not imported')];
  tree('root', 'b', [
    blob('docs-kit.config.json', JSON.stringify(config)),
    blob('README.md', 'root'),
    blob('package.json', 'private'),
    tree('docs', 'c', [docs, tree('public', 'f', languages)]),
  ]);
  const transport = async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, 'Bearer example');
    const path = new URL(url).pathname.slice('/repos/Example/ledger'.length);
    calls.push(path);
    if (path.startsWith('/git/blobs/')) return new Response(blobs.get(path.slice(-40)));
    if (path.startsWith('/git/trees/')) return Response.json(trees.get(path.slice(-40)));
    if (path === '/git/commits/' + pin.commitSha)
      return Response.json({ sha: pin.commitSha, tree: { sha: pin.treeSha } });
    if (path === '/git/ref/heads/preview')
      return Response.json({
        ref: 'refs/heads/preview',
        object: { type: 'commit', sha: pin.commitSha },
      });
    if (!path) return Response.json({ full_name: source.repository, id: 42 });
    return new Response('unexpected', { status: 403 });
  };
  return { files, blobs, trees, calls, reader: githubReader('example', transport) };
}
function accepted(result) {
  assert(result.ok, JSON.stringify(result.diagnostics));
  return result.value;
}
function denied(result) {
  assert.equal(result.ok, false);
  assert.equal('value' in result, false);
  assert(!JSON.stringify(result).includes('example'));
}

test('pin once and read only the referenced bytes, even when the branch moves', async () => {
  const { reader, calls, files } = fixture();
  const pins = accepted(await resolveSources([source], scope, reader));
  assert.deepEqual(pins, [pin]);
  reader.commit = async () => {
    throw Error('branch moved');
  };
  const [item] = accepted(await readSources(pins, scope, reader));
  assert.deepEqual(
    [...item.files.keys()].sort(),
    ['_service.yaml', 'assets/file.pdf', 'index.md'].map((p) => 'docs/internal/' + p),
  );
  assert.deepEqual(item.existingRootFiles, ['README.md']);
  assert.equal(calls.filter((p) => p.startsWith('/git/ref/')).length, 1);
  for (const name of ['.gitkeep', 'ignored.pdf', 'README.md', 'package.json', 'hidden.md']) {
    assert(!calls.includes('/git/blobs/' + files.get(name).sha));
  }
  assert(!calls.includes('/git/trees/' + hash('f')));
});
test('reject self, mismatched IDs, duplicate services, foreign scopes and forged commit roots', async () => {
  const { reader, calls } = fixture();
  for (const items of [
    [source, source],
    [{ ...source, ...scope.site }],
    [{ ...source, repositoryId: 98 }],
    [{ ...source, repository: 'Example/other' }],
  ]) {
    denied(await resolveSources(items, scope, reader));
  }
  assert.deepEqual(accepted(await resolveSources([], scope, reader)), []);
  assert.deepEqual(accepted(await readSources([], scope, reader)), []);
  assert.deepEqual(calls, []);
  denied(await readSources([{ ...pin, treeSha: hash('e') }], scope, reader));
  denied(await resolveSources([source, other], scope, reader));
  denied(await readSources([pin, { ...pin, ...other }], scope, reader));
});
test('malformed trees, special files, oversize blobs, missing roots and tampering fail closed', async () => {
  for (const mutate of [
    (f) => {
      f.trees.get(pin.treeSha).truncated = true;
    },
    (f) => {
      f.trees.get(hash('d')).tree.push(f.files.get('index.md'));
    },
    (f) => {
      f.trees.get(hash('c')).sha = hash('f');
    },
    (f) => {
      f.files.get('index.md').path = '../leak';
    },
    (f) => {
      f.files.get('README.md').path = 'no.md';
    },
    (f) => {
      f.files.get('index.md').size = 262145;
    },
    (f) => {
      f.files.get('index.md').mode = '120000';
    },
    (f) => {
      f.files.get('index.md').mode = '100755';
    },
    (f) => {
      f.files.get('index.md').type = 'commit';
    },
    (f) => {
      f.files.get('file.pdf').size++;
    },
    (f) => {
      f.blobs.get(f.files.get('file.pdf').sha).fill(10);
    },
    (f) => {
      f.reader.identity = async () => ({ full_name: 'Example/renamed', id: 42 });
    },
  ]) {
    const f = fixture();
    mutate(f);
    denied(await readSources([pin], scope, f.reader));
  }
});
test('reject a Git LFS pointer even when the tree size and blob ID match', async () => {
  const f = fixture();
  const file = f.files.get('file.pdf');
  const pointer = Buffer.from(
    'version https://git-lfs.github.com/spec/v1\noid sha256:' + '0'.repeat(64) + '\nsize 1048576\n',
  );
  file.size = pointer.length;
  file.sha = createHash('sha1')
    .update('blob ' + pointer.length + '\0')
    .update(pointer)
    .digest('hex');
  f.blobs.set(file.sha, pointer);
  denied(await readSources([pin], scope, f.reader));
  assert(f.calls.includes('/git/blobs/' + file.sha));
});
test('HTTP limits, cancellation, transient retries and error redaction', async () => {
  for (const status of [401, 403, 404, 429]) {
    let hits = 0;
    const r = githubReader('example', async () => {
      hits++;
      return new Response('example', { status, headers: { 'retry-after': '900' } });
    });
    denied(await resolveSources([source], scope, r));
    assert.equal(hits, 1);
  }
  let tries = 0;
  const reader = githubReader('example', async () => {
    tries++;
    if (tries === 1) throw Error('example');
    if (tries === 2) return new Response('', { status: 502, headers: { 'retry-after': '0' } });
    return Response.json({ id: 42, full_name: source.repository });
  });
  assert.equal((await reader.identity(source, signal)).id, 42);
  assert.equal(tries, 3);
  const stop = AbortSignal.abort();
  denied(await resolveSources([source], scope, reader, stop));
  denied(await readSources([pin], scope, reader, stop));
  assert.equal(tries, 3);
});

test('public reads stay pinned and never request an internal or unselected language tree', async () => {
  const { reader, calls, files } = fixture(true);
  const read = (langs) => readPublicSources([pin], scope, reader, langs, signal);
  for (const langs of [[], ['../internal'], ['en', 'en']]) denied(await read(langs));
  assert.equal(calls.length, 0);
  const [en] = accepted(await read(['en']));
  assert.equal(en.files.size, 2);
  assert(!JSON.parse(Buffer.from(en.configBytes)).internal);
  assert.deepEqual(en.existingRootFiles, []);
  assert(!calls.includes('/git/trees/' + hash('1')));
  const [both] = accepted(await read(['en', 'ko']));
  assert.equal(both.files.size, 4);
  assert(both.files.has('docs/public/ko/index.md'));
  assert(!calls.includes('/git/trees/' + hash('d')));
  assert(!calls.includes('/git/blobs/' + files.get('README.md').sha));
  denied(await read(['fr']));
  denied(await readPublicSources([pin], scope, fixture().reader, ['en']));
});
