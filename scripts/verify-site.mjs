// Copied into a clean consumer, then run offline after package installation.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  parseSiteConfig,
  prepareSite,
  stageSite,
  readLocalSite,
  verifyOutput,
} from '@anakonn/docs-astro';

const root = process.cwd();
const mixed = process.argv[2] === 'mixed';
assert(!existsSync('node_modules/@anakonn/docs-cli'));
function pass(result) {
  assert(result.ok, JSON.stringify(result.diagnostics));
  return result.value;
}
const json = (v) => Buffer.from(JSON.stringify(v));
const config = pass(parseSiteConfig(readFileSync('docs-kit.site.json')));
const bundles = [];
if (mixed) {
  const { resolveSources, readSources } = await import('@anakonn/docs-github');
  const sources = ['ledger', 'invoice'].map((id, n) => ({
    id,
    repository: 'Example/' + id,
    repositoryId: n + 2,
    basePath: '/docs/' + id + '/',
  }));
  const scope = {
    site: { repository: 'Example/site', repositoryId: 1 },
    branch: 'main',
    allowed: sources,
  };
  const reader = {
    identity: async (s) => ({ id: s.repositoryId, full_name: s.repository }),
    commit: async () => ({ sha: 'a'.repeat(40), tree: { sha: 'b'.repeat(40) } }),
  };
  const pins = pass(await resolveSources(sources, scope, reader));
  assert.deepEqual(pass(await readSources([], scope, reader)), []);
  for (const pin of pins) {
    const files = new Map([
      [
        'docs/internal/_service.yaml',
        Buffer.from(
          'name: ' +
            pin.id +
            '\nalias: Demo\nicon: book\ndescription: Example\ngroups: [{id: guides, label: Guides, order: 1}]',
        ),
      ],
      [
        'docs/internal/index.mdx',
        Buffer.from(
          '---\ntitle: ' +
            pin.id +
            "\nsidebar: {group: guides}\ntags: [searchabletag]\n---\n\nimport { Aside } from '@astrojs/starlight/components';\n\n<Aside>checks" +
            pin.id +
            '</Aside>',
        ),
      ],
      [
        'docs/internal/draft.md',
        Buffer.from('---\ntitle: Privacy\nsidebar: {group: guides}\ndraft: true\n---\n\nprivatefixture'),
      ],
    ]);
    const configBytes = json({ schemaVersion: 1, service: pin.id, internal: { locale: 'en' } });
    bundles.push({ pin, files, configBytes, existingRootFiles: [] });
  }
  config.sources = sources;
} else {
  await assert.rejects(import('@anakonn/docs-github'), { code: 'ERR_MODULE_NOT_FOUND' });
}
async function probe(plan, dist) {
  const base = join(dist, 'pagefind');
  const server = createServer((req, res) => {
    const file = resolve(base, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(base + sep) || !existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.end(readFileSync(file));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let instance;
  try {
    const mod = await import(pathToFileURL(join(base, 'pagefind.js')));
    instance = mod.createInstance({
      basePath: 'http://127.0.0.1:' + server.address().port + '/',
      baseUrl: '/',
      language: 'en',
    });
    const queries = { localhandbook: ['/guide/'], privatefixture: [] };
    if (mixed)
      Object.assign(queries, {
        checksledger: ['/docs/ledger/'],
        searchabletag: ['/docs/ledger/', '/docs/invoice/'],
      });
    const search = async (term) =>
      Promise.all((await instance.search(term)).results.map(async (r) => (await r.data()).url));
    const receipt = pass(await verifyOutput(plan, { root: dist, queries, search }));
    assert.equal(receipt.indexed, mixed ? 4 : 2);
    return receipt;
  } finally {
    if (instance) await instance.destroy();
    server.close();
  }
}
const original = pass(await readLocalSite(root));
let paths;
for (let i = 0; i < (mixed ? 1 : 2); i++) {
  const plan = pass(prepareSite(config, original, bundles));
  const stage = pass(await stageSite(plan, { root }));
  execFileSync(join(root, 'node_modules/.bin/astro'), ['build'], {
    cwd: stage.root,
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
  });
  const dist = join(stage.root, 'dist');
  assert.deepEqual(readFileSync(join(dist, 'brand.svg')), readFileSync('public/brand.svg'));
  await probe(plan, dist);
  const files = readdirSync(dist, { recursive: true })
    .filter((p) => p.endsWith('.html'))
    .sort();
  if (paths) assert.deepEqual(paths, files);
  paths = files;
}
if (!mixed) {
  // No indexable pages must also disable the Pagefind fallback to all HTML.
  const local = structuredClone(original);
  for (const page of local.pages) {
    page.searchable = false;
    const contents = Buffer.from(local.files.get(page.file)).toString('utf8');
    local.files.set(page.file, Buffer.from(contents.replace(/^---\n/, '---\npagefind: false\n')));
  }
  const plan = pass(prepareSite(config, local, []));
  const stage = pass(await stageSite(plan, { root }));
  execFileSync(join(root, 'node_modules/.bin/astro'), ['build'], {
    cwd: stage.root,
    timeout: 120000,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
  });
  const dist = join(stage.root, 'dist');
  assert(!existsSync(join(dist, 'pagefind')));
  assert.equal(pass(await verifyOutput(plan, { root: dist })).indexed, 0);
  mkdirSync(join(dist, 'pagefind'));
  writeFileSync(join(dist, 'pagefind/pagefind-entry.json'), '{}');
  const stale = await verifyOutput(plan, { root: dist });
  assert(!stale.ok && stale.diagnostics.some((issue) => issue.ruleId === 'output/search'));
}
assert.deepEqual(pass(await readLocalSite(root)), original);
console.log(
  'Verified installed',
  mixed ? 'mixed' : 'standalone',
  'site with offline Starlight rendering and Pagefind queries.',
);
