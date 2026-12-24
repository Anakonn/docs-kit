import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  preparePublicSite,
  parsePublicSiteConfig,
  parseSiteConfig,
  readLocalSite,
  prepareSite,
  stageSite,
  verifyOutput,
} from '../dist/index.js';
const root = fileURLToPath(new URL('../../../examples/site/', import.meta.url));
const context = await readLocalSite(root);
const local = context.value;
const json = (value) => Buffer.from(JSON.stringify(value));
const base = { schemaVersion: 1, locale: 'en', audience: 'internal', product: 'handbook', sources: [] };
const ids = ['ledger', 'payments'];
const sources = ids.map((id, i) => ({
  id,
  repository: 'Example/' + id,
  repositoryId: 17 + i,
  basePath: '/docs/' + id + '/',
  homePath: '/services/' + id + '/',
  repositoryFiles: ['README.md'],
  overrides: { setup: '/start/' + id + '/' },
}));
function data(s) {
  const path = 'docs/internal/';
  const { id, repository, repositoryId } = s;
  const pin = { id, repository, repositoryId, commitSha: '1'.repeat(40), treeSha: '2'.repeat(40) };
  const configBytes = json({
    schemaVersion: 1,
    service: id,
    internal: { locale: 'en', repositoryFiles: ['README.md'] },
  });
  const files = new Map();
  function page(key, body, draft = false) {
    files.set(
      path + key,
      Buffer.from(
        '---\ntitle: ' +
          id +
          ' ' +
          key +
          '\nsidebar: {group: guides}\ndraft: ' +
          draft +
          '\ntags: [taxonomyword]\n---\n\n' +
          body +
          '\n',
      ),
    );
  }
  files.set(
    path + '_service.yaml',
    Buffer.from(
      'name: ' +
        id +
        '\nalias: Demo\nicon: book\ndescription: Examples\ngroups: [{id: guides, label: Guides, order: 1}]',
    ),
  );
  files.set(path + 'assets/record.pdf', Buffer.from('%PDF-1.7\nshared\n%%EOF'));
  files.set(path + 'assets/secret.pdf', Buffer.from('%PDF-1.7\nsecret\n%%EOF'));
  page('index.md', '## Details\n\n[Readme](../../README.md#notes) [Example](assets/record.pdf)');
  page(
    'setup.mdx',
    "import { Aside } from '@astrojs/starlight/components';\n\n<Aside>combinedguide</Aside>\n\n[Guide](index.md#details)\n\n`[Sample](bad.md)`",
  );
  page('draft.md', 'Draftword [Secret](assets/secret.pdf)', true);
  return { pin, configBytes, existingRootFiles: ['README.md'], files };
}
function plan(options = {}, bundles = sources.map(data)) {
  return prepareSite({ ...base, sources, ...options }, local, bundles);
}
function pass(result) {
  assert(result.ok, JSON.stringify(result.diagnostics));
  return result.value;
}
function fail(result, id) {
  assert(!result.ok);
  assert(!('value' in result));
  assert(
    result.diagnostics.some((d) => d.ruleId === id),
    JSON.stringify(result.diagnostics),
  );
}
test('strict site schema, identities, ownership and policy', () => {
  pass(context);
  pass(parseSiteConfig(json(base)));
  for (const invalid of [
    { audience: 'public' },
    { authToken: 'sample' },
    { schemaVersion: 3 },
    { sources: [{ ...sources[0], basePath: '/../' }] },
    { navigation: { mode: 'manual', items: [{ type: 'local' }] } },
  ]) {
    fail(parseSiteConfig(json({ ...base, ...invalid })), 'site/config');
  }
  fail(parseSiteConfig(Buffer.from('{"locale":"fr",' + JSON.stringify(base).slice(1))), 'site/config');
  fail(plan({ sources: [sources[0], { ...sources[0], id: 'alias' }] }), 'site/source-identity');
  fail(plan({}, [data(sources[0])]), 'site/source-identity');
  fail(plan({ sources: sources.map((s) => ({ ...s, basePath: '/guide/' })) }), 'route/collision');
  fail(
    plan({ sources: sources.map((s) => ({ ...s, overrides: { setup: '/pagefind/nested/' } })) }),
    'route/collision',
  );
  fail(plan({ hidden: [{ source: 'ledger', slug: 'old' }] }), 'policy/stale-hidden');
  fail(plan({ hidden: [{ source: 'ledger', slug: '' }] }), 'link/unpublished');
  fail(plan({ hidden: [{ source: 'local', slug: '' }] }), 'site/home');
  fail(
    plan({ navigation: { mode: 'manual', items: [{ type: 'page', path: '/missing/' }] } }),
    'nav/unknown',
  );
  const invalid = sources.map(data);
  invalid[0].files.set(
    'docs/internal/setup.mdx',
    Buffer.from('---\ntitle: Bad\nsidebar: {group: guides}\n---\n\n{1+2}'),
  );
  fail(plan({}, invalid), 'mdx/forbidden');
});
test('mixed, manual and automatic menus share a single publication set', () => {
  const blocks = [
    { type: 'group', source: 'ledger', group: 'guides' },
    { type: 'source', source: 'ledger' },
    { type: 'local' },
    { type: 'source', source: 'payments' },
  ];
  const hybrid = pass(plan({ navigation: { mode: 'hybrid', items: blocks } }));
  const auto = pass(plan({ navigation: { mode: 'automatic' } }));
  const manual = pass(
    plan({ navigation: { mode: 'manual', items: [{ type: 'page', path: '/guide/', label: 'First' }] } }),
  );
  assert.deepEqual(auto.catalog.pages, manual.catalog.pages);
  assert.deepEqual(auto.catalog.pages, hybrid.catalog.pages);
  assert.equal(manual.catalog.navigation[0].items[0].label, 'First');
  assert.equal(hybrid.catalog.navigation.flatMap((s) => s.items).length, 8);
  const hidden = ids.flatMap((source) => ['', 'setup'].map((slug) => ({ source, slug })));
  const one = pass(plan({ hidden: hidden.slice(0, 2) }));
  assert.equal(one.catalog.services.length, 1);
  assert.equal(one.attachments.size, 1);
  const none = pass(plan({ hidden }));
  assert.equal(none.catalog.services.length, 0);
  assert.equal(none.attachments.size, 0);
  assert.deepEqual(none.catalog.pages, pass(prepareSite(base, local)).catalog.pages);
});
function build(dir) {
  execFileSync(join(root, 'node_modules/.bin/astro'), ['build'], {
    cwd: dir,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
    encoding: 'utf8',
    timeout: 120000,
  });
  return { root: join(dir, 'dist') };
}
test('Starlight build, compiler guard, Pagefind, SHA links, shared and stale files', async (t) => {
  const home = join(root, 'src/content/docs/index.mdx');
  const before = readFileSync(home);
  for (const current of [pass(prepareSite(base, local)), pass(plan())]) {
    const stage = pass(await stageSite(current, { root }));
    t.after(() => rmSync(stage.root, { recursive: true, force: true }));
    const output = build(stage.root);
    const receipt = pass(await verifyOutput(current, output));
    assert.equal(receipt.indexed, current.sources.length ? 6 : 2);
    if (current.sources.length) {
      const read = (url) => readFileSync(join(output.root, url, 'index.html'), 'utf8');
      assert.match(read('/start/ledger/'), /\/docs\/ledger\/#details/);
      assert.match(read('/docs/ledger/'), new RegExp('blob/' + '1'.repeat(40) + '/README.md#notes'));
      assert.equal(receipt.assets, 1);
      const target = join(output.root, 'doc-assets', 'unexpected.pdf');
      writeFileSync(target, 'not an attachment');
      fail(await verifyOutput(current, output), 'output/asset');
    }
  }
  assert.deepEqual(readFileSync(home), before);
});

test('workspace files cannot enter a site through a local directory or a supplied file map', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-kit-site-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['.wtmp', '.runtime', '.generated']) {
    mkdirSync(join(dir, 'public', folder), { recursive: true });
    const path = 'public/' + folder + '/debug.json';
    writeFileSync(join(dir, path), '{}');
    fail(await readLocalSite(dir), 'site/local');
    const files = new Map(local.files).set(path, json({}));
    fail(prepareSite(base, { ...local, files }), 'site/local');
    rmSync(join(dir, 'public', folder), { recursive: true });
  }
});

test('local ownership and document collisions include unpublished paths', () => {
  const owned = { ...local, owners: { 'public/brand.svg': ['/guide/'] } };
  const withoutGuide = pass(
    prepareSite({ ...base, hidden: [{ source: 'local', slug: 'guide' }] }, owned),
  );
  assert(!withoutGuide.files.has('public/brand.svg'));
  assert(!withoutGuide.files.has('src/content/docs/guide.md'));
  assert(pass(prepareSite(base, owned)).files.has('public/brand.svg'));
  fail(prepareSite(base, { ...local, owners: { 'public/missing': ['/'] } }), 'asset/owner');
  const clash = structuredClone(sources);
  clash[0].overrides.setup = '/guide/';
  fail(plan({ sources: clash, hidden: [{ source: 'ledger', slug: 'setup' }] }), 'route/collision');
  fail(
    plan({
      navigation: { mode: 'hybrid', items: [{ type: 'group', source: 'ledger', group: 'typo' }] },
    }),
    'nav/unknown',
  );
  fail(
    plan({ navigation: { mode: 'hybrid', items: [{ type: 'local', directory: 'absent' }] } }),
    'nav/unknown',
  );
  fail(plan({ sources: sources.map((s) => ({ ...s, repositoryFiles: [] })) }), 'link/outside-target');
});
test('shared asset rewrites and exact image and PDF limits', () => {
  const bundles = sources.map(data);
  const original = pass(plan({}, bundles));
  const bytes = Buffer.from('%PDF-1.7\nreplace\n%%EOF');
  for (const b of bundles) b.files.set('docs/internal/assets/record.pdf', bytes);
  const changed = pass(plan({}, bundles));
  const [old] = original.attachments.keys();
  assert(!changed.files.has('public' + old));
  assert.equal(changed.attachments.size, 1);
  const files = bundles[0].files;
  const index = 'docs/internal/index.md';
  files.set(index, Buffer.from(files.get(index).toString() + '\n\n![Badge](assets/badge.png)\n'));
  const png = 'docs/internal/assets/badge.png';
  files.set(png, bytes);
  fail(plan({}, bundles), 'asset/invalid');
  const size = 1024 * 1024;
  const image = Buffer.alloc(5 * size);
  image.write('89504e470d0a1a0a', 0, 'hex');
  image.write('IHDR', 12);
  image.write('49454e44ae426082', image.length - 8, 'hex');
  const pdf = Buffer.alloc(20 * size);
  pdf.write('%PDF-1.7');
  pdf.write('%%EOF', pdf.length - 5);
  files.set(png, image);
  files.set('docs/internal/assets/record.pdf', pdf);
  assert.equal(pass(plan({}, bundles)).attachments.size, 3);
  files.set(png, Buffer.concat([image, Buffer.alloc(1)]));
  fail(plan({}, bundles), 'asset/limit');
  files.set(png, image);
  files.set('docs/internal/assets/record.pdf', Buffer.concat([pdf, Buffer.alloc(1)]));
  fail(plan({}, bundles), 'asset/limit');
});
test('output checks detect a removed heading, stale index and a missing Pagefind bootstrap', async (t) => {
  const current = pass(plan());
  const stage = pass(await stageSite(current, { root }));
  t.after(() => rmSync(stage.root, { recursive: true, force: true }));
  const output = build(stage.root);
  const html = join(output.root, 'docs/ledger/index.html');
  const original = readFileSync(html, 'utf8');
  writeFileSync(
    html,
    original.replace('</body>', '<img alt="" src="data:image/svg+xml,%3Csvg%2F%3E"></body>'),
  );
  pass(await verifyOutput(current, output));
  writeFileSync(html, original.replace('</body>', '<a href="data:text/plain,invalid">Link</a></body>'));
  fail(await verifyOutput(current, output), 'link/unpublished');
  writeFileSync(html, original.replace('id="details"', 'id="changed"'));
  fail(await verifyOutput(current, output), 'link/fragment');
  writeFileSync(html, original);
  const entry = join(output.root, 'pagefind/pagefind-entry.json');
  const metadata = JSON.parse(readFileSync(entry));
  metadata.languages.en.page_count++;
  writeFileSync(entry, JSON.stringify(metadata));
  fail(await verifyOutput(current, output), 'output/search');
  rmSync(entry);
  fail(await verifyOutput(current, output), 'output/search');
});

const lang = ['en', 'ko'];
const publicSource = { id: 'ledger', repository: 'Example/ledger', repositoryId: 17 };
const config = {
  schemaVersion: 1,
  product: 'help',
  audience: 'public',
  defaultLocale: 'en',
  locales: lang,
  categories: [{ id: 'guides', order: 10, labels: { en: 'Instructions', ko: '안내' } }],
  sources: [publicSource],
};
function translated() {
  const files = new Map([...local.files].filter(([p]) => !p.startsWith('src/content/docs/')));
  const pages = lang.map((l) => {
    const file = 'src/content/docs/' + l + '/index.md';
    files.set(file, Buffer.from('---\ntitle: ' + l + ' Support\n---\n\nWelcome.\n'));
    return { file, title: l + ' Support', route: '/' + l + '/' };
  });
  return { files, pages };
}
function publicBundle() {
  const sample = data(publicSource),
    files = new Map();
  const article = (heading, text) =>
    Buffer.from('---\ntitle: ' + heading + '\nsidebar: {group: guides}\n---\n\n' + text + '\n');
  for (const l of lang) {
    const root = 'docs/public/' + l + '/';
    files.set(root + '_service.yaml', sample.files.get('docs/internal/_service.yaml'));
    files.set(root + 'index.md', article(l + ' Ledger', '[Download](assets/help.pdf)'));
    files.set(root + 'assets/help.pdf', Buffer.from('%PDF-1.7\n' + l + ' sample\n%%EOF'));
  }
  files.set('docs/public/en/pay.mdx', article('Pay', '[Ledger](index.md)'));
  files.set(
    'docs/public/ko/pay.md',
    Buffer.from('---\ntitle: 결제\ndraft: true\nsidebar: {group: guides}\n---\n\nunpublishedtoken\n'),
  );
  return {
    ...sample,
    existingRootFiles: [],
    files,
    configBytes: json({
      schemaVersion: 1,
      service: 'ledger',
      public: { defaultLocale: 'en', locales: lang },
    }),
  };
}
test('public planning separates languages, rejects wrong scopes and supports a standalone site', () => {
  const l = translated(),
    b = publicBundle();
  const standalone = { ...config, sources: [] };
  assert.equal(pass(preparePublicSite(standalone, l)).plans[0].catalog.pages.length, 1);
  for (const patch of [
    { defaultLocale: 'fr' },
    { locales: ['en', 'en'] },
    { categories: [] },
    { sources: [sources[0]] },
    { locales: ['en', 'pt'] },
  ])
    fail(
      parsePublicSiteConfig(json({ ...config, ...patch })),
      patch.locales?.[1] === 'pt' ? 'site/category' : 'site/config',
    );
  fail(preparePublicSite(config, l, [data(publicSource)]), 'site/source-identity');
  fail(
    preparePublicSite({ ...config, categories: [{ ...config.categories[0], id: 'absent' }] }, l, [b]),
    'site/category',
  );
  fail(
    preparePublicSite({ ...config, hidden: [{ locale: 'en', source: 'ledger', slug: '' }] }, l, [b]),
    'link/unpublished',
  );
  const manual = (path) => ({
    ...config,
    navigation: { mode: 'manual', items: [{ type: 'page', path }] },
  });
  const onlyEnglish = pass(preparePublicSite(manual('/ledger/pay/'), l, [b]));
  assert.equal(onlyEnglish.plans[0].catalog.navigation.length, 1);
  assert.equal(onlyEnglish.plans[1].catalog.navigation.length, 0);
  fail(preparePublicSite(manual('/absent/'), l, [b]), 'nav/unknown');
  const collision = translated();
  collision.files.set('public/en/logo.png', Buffer.of(1));
  collision.files.set('public/logo.png', Buffer.of(2));
  fail(preparePublicSite(config, collision, [b]), 'site/local');
  const ko = 'docs/public/ko/index.md';
  b.files.set(ko, Buffer.from(b.files.get(ko) + '\n[Private](../../../README.md)'));
  fail(preparePublicSite(config, l, [b]), 'link/outside-target');
  b.files.set('docs/internal/leak.md', Buffer.from('private'));
  fail(preparePublicSite(config, l, [b]), 'site/source-identity');
});
test('two isolated Starlight builds include only published translations, menus, search and attachments', async (t) => {
  const parsed = pass(parsePublicSiteConfig(json(config)));
  const { plans } = pass(preparePublicSite(parsed, translated(), [publicBundle()]));
  assert.deepEqual(plans[0].publication.translations['/ledger/pay/'], { en: '/en/ledger/pay/' });
  assert.deepEqual(plans[1].publication.translations['/ledger/'], {
    en: '/en/ledger/',
    ko: '/ko/ledger/',
  });
  assert.notDeepEqual([...plans[0].attachments.keys()], [...plans[1].attachments.keys()]);
  for (const current of plans) {
    const st = pass(await stageSite(current, { root }));
    t.after(() => rmSync(st.root, { recursive: true, force: true }));
    const output = build(st.root);
    const l = current.config.locale;
    const html = join(output.root, 'ledger/index.html');
    const text = readFileSync(html, 'utf8');
    assert(text.includes('/' + l + '/doc-assets/'));
    assert(text.includes(config.categories[0].labels[l]));
    assert(!text.includes(publicSource.repository));
    const receipt = pass(
      await verifyOutput(current, { ...output, forbiddenText: ['unpublishedtoken'] }),
    );
    assert.equal(receipt.indexed, l === 'en' ? 3 : 2);
    assert.equal(receipt.assets, 1);
    writeFileSync(html, text + publicSource.repository);
    fail(await verifyOutput(current, output), 'output/unexpected');
  }
});
