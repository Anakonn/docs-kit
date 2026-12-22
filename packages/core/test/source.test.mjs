import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { validateSource, selectContent } from '../dist/index.js';
import { prepareTree } from '../dist/compiler.js';

const root = 'docs/internal/';
const service =
  'name: Ledger\nalias: Ledger\nicon: book\ndescription: Records\ngroups: [{id: guides, label: Guides, order: 10}]\n';
const fixture = (path) => readFileSync(new URL('../../../fixtures/' + path, import.meta.url), 'utf8');
const page = (body = 'A body.', meta = 'title: Guide') =>
  `---\n${meta}\nsidebar: {group: guides}\n---\n\n${body}\n`;
function sample(files = {}, audience = 'internal') {
  const prefix = audience === 'internal' ? root : 'docs/public/en/';
  const entries = { '_service.yaml': service, 'index.md': page(), ...files };
  return {
    service: 'ledger',
    target: { audience, locale: 'en' },
    files: new Map(Object.entries(entries).map(([path, v]) => [prefix + path, Buffer.from(v)])),
    policy: { allowedLinks: ['https://example.org/reference'], repositoryFiles: [] },
  };
}
function pass(input) {
  const r = validateSource(input);
  assert.equal(r.ok, true, JSON.stringify(r.diagnostics));
  return r.snapshot;
}
function invalid(input, rule) {
  const r = validateSource(input);
  assert.equal(r.ok, false, rule);
  assert.equal('snapshot' in r, false);
  assert.ok(
    r.diagnostics.some((d) => d.ruleId === rule),
    JSON.stringify(r.diagnostics),
  );
  return r.diagnostics;
}

test('legacy titles, defaults, stable sorting and relative heading links', () => {
  const input = sample({
    'index.md': page('# Overview\n\n[Read](guides/start.mdx#two-words)', 'tags: [one, two]'),
    'guides/start.mdx': page('## Two words\n\n[Return](../index.md)'),
    'a.md': page('## A', 'title: A\ndraft: true'),
    'z.md': page('## Z', 'title: Z').replace('group: guides', 'group: guides, order: -1'),
  });
  const before = Array.from(input.files, ([k, v]) => k + v.toString());
  const all = pass(input);
  assert.deepEqual(
    all.documents.map((d) => d.slug),
    ['z', '', 'a', 'guides/start'],
  );
  const home = all.documents[1];
  assert.equal(home.title, 'Overview');
  assert.equal(home.description, home.title);
  assert.deepEqual(home.sidebar, { label: 'Overview', group: 'guides', order: 100 });
  assert.deepEqual(home.tags, ['one', 'two']);
  assert.equal(home.body, '[Read](guides/start.mdx#two-words)');
  assert.equal(all.metadata.tagline, 'Records');
  const published = selectContent(all, 'published').snapshot;
  assert.equal(published.documents.length, 3);
  assert.equal(selectContent(all, 'with-drafts').snapshot.documents.length, 4);
  published.documents[0].sidebar.label = 'Changed';
  assert.equal(all.documents[0].sidebar.label, 'Z');
  assert.deepEqual(
    Array.from(input.files, ([k, v]) => k + v.toString()),
    before,
  );
});

test('guards metadata, YAML, file naming, UTF-8, slugs and root publication', () => {
  for (const key of [
    'title: Again',
    'visibility: public',
    'locale: ko',
    'slug: custom',
    'tags: [" bad"]',
    'tags: [a,a]',
    'status: live',
    'pagefind: true',
    'draft: true',
    'draft: null',
    'tags: &tags [a]',
    'description: !!str ok',
    'description: *no',
  ]) {
    invalid(sample({ 'index.md': page('Text', 'title: A\n' + key) }), 'frontmatter/invalid');
  }
  for (const name of [
    'A.md',
    'x--y.md',
    'a/../b.md',
    '../public/en/x.md',
    'folder\\x.md',
    'a.mdx?',
    'a'.repeat(241) + '.md',
  ]) {
    invalid(sample({ [name]: page() }), 'path/invalid');
  }
  for (const bytes of [Buffer.from([255]), Buffer.from('\uFEFF' + page()), Buffer.from(page() + '\0')]) {
    invalid(sample({ 'index.md': bytes }), 'source/encoding');
  }
  invalid(
    sample({ 'a.md': page(), 'a/index.mdx': page('test', 'title: A\ndraft: true') }),
    'path/collision',
  );
  invalid(sample({ 'a.md': page('# Only') }), 'frontmatter/invalid');
  invalid(
    sample({ 'index.md': page().replace('group: guides', 'group: missing') }),
    'service/unknown-group',
  );
  invalid(sample({ '_service.yaml': service + 'extra: unknown' }), 'service/invalid');
  const missing = sample();
  missing.files.delete(root + 'index.md');
  invalid(missing, 'source/missing');
  assert.throws(() => validateSource({}), TypeError);
  assert.throws(() => selectContent(pass(sample()), 'all'), TypeError);
});

test('checks root and language boundaries, drafts, IDs and precise locations', () => {
  const inputs = [
    '/root.md',
    'file.md?x=1',
    'a%2fb.md',
    '../public/en/index.md',
    '../../README.md',
    'x\\y.md',
    'http://example.org',
    'javascript:alert(1)',
  ];
  for (const link of inputs)
    invalid(sample({ 'index.md': page('[x](' + link + ')') }), 'link/outside-target');
  invalid(sample({ 'index.md': page('[x](#missing)') }), 'link/broken');
  invalid(sample({ 'index.md': fixture('invalid/foreign.md') }, 'public'), 'link/outside-target');
  const exception = sample({ 'index.md': page('[Read](../../README.md#part)') });
  exception.policy.repositoryFiles = ['README.md'];
  pass(exception);
  const pub = sample({}, 'public');
  pub.policy.repositoryFiles = ['README.md'];
  invalid(pub, 'config/invalid');
  const issues = invalid(
    sample({
      'z.md': page('🙋 [go](gone.md)'),
      'a.md': page('[go](draft.md)'),
      'draft.md': page('ok', 'title: Soon\ndraft: true'),
    }),
    'link/broken',
  );
  assert.deepEqual(
    issues.map((d) => d.location),
    [
      { path: root + 'a.md', line: 6, column: 1 },
      { path: root + 'z.md', line: 6, column: 4 },
    ],
  );
  pass(sample({ 'index.md': page('```md\n[not a link](gone.md)\n```') }));
});

test('checks all twelve components before rendering and rejects executable or unlisted syntax', () => {
  const all = pass(sample({ 'gallery.mdx': fixture('components.mdx') }));
  const decl =
    "import { Tabs, TabItem, Aside, LinkButton, Badge } from '@astrojs/starlight/components';\n\n";
  for (const example of [
    '<span>raw</span>',
    '{1 + 2}',
    '<Tabs>bad</Tabs>',
    '<TabItem label="x"/>',
    '<Tabs/>',
    '<Aside type="a" type="b"/>',
    '<Aside type={1}/>',
    '<Aside {...props}/>',
    '<Badge/>',
    '<Badge text="a" size="1.0"/>',
    '<LinkButton href="https://example.org/reference/other"/>',
    '<LinkButton href="https://example.org/reference?query"/>',
    'export const test = 1',
    'import { Code as C } from "@astrojs/starlight/components";',
    'import { Code } from "unknown";',
  ]) {
    invalid(sample({ 'test.mdx': page(decl + example) }), 'mdx/forbidden');
  }
  invalid(sample({ 'item.mdx': fixture('invalid/forbidden.mdx') }), 'mdx/forbidden');
  invalid(sample({ 'index.md': page('<script>sample</script>') }), 'mdx/forbidden');
  assert.throws(
    () =>
      prepareTree(
        { type: 'root', children: [{ type: 'mdxFlowExpression', value: '0' }] },
        all.documents[0],
        all,
        sample().policy,
      ),
    /Expressions/,
  );
});

test('enforces source size and count including drafts', () => {
  const fixed = page().padEnd(256 * 1024);
  pass(sample({ 'index.md': fixed }));
  invalid(sample({ 'index.md': fixed + ' ' }), 'source/limit');
  const named = (n, text) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + '.md', text]));
  pass(sample(named(99, page())));
  invalid(sample(named(100, page())), 'source/limit');
  invalid(sample(named(16, fixed)), 'source/limit');
});

const pdf = Buffer.from('%PDF-1.7\nExample\n%%EOF');
const draft = 'title: Draft\ndraft: true';
test('only selected references survive, including shared PDFs', () => {
  const all = pass(
    sample({
      'index.md': page('[shared](assets/shared.pdf)'),
      'draft.md': page('[also](assets/shared.pdf)\n\n[only](assets/only.pdf)', draft),
      'assets/only.pdf': pdf,
      'assets/shared.pdf': pdf,
      'assets/unused.pdf': pdf,
    }),
  );
  assert.equal(all.assets.length, 2);
  assert.deepEqual(selectContent(all, 'published').snapshot.assets, [
    {
      path: root + 'assets/shared.pdf',
      sha256: createHash('sha256').update(pdf).digest('hex'),
      bytes: pdf.length,
      mediaType: 'application/pdf',
    },
  ]);
  for (const body of [
    '![alt](assets/a.svg)',
    '![](assets/a.png)',
    '![remote](https://example.org/x.png)',
    '[x](assets/x.png)',
    '![x](assets/a.pdf)',
    '[x](assets/gone.pdf)',
  ]) {
    invalid(sample({ 'draft.md': page(body, draft) }), 'asset/invalid');
  }
  invalid(sample({ 'index.md': page('![x](assets/a.jpg)'), 'assets/a.jpg': pdf }), 'asset/invalid');
});

test('limits include exactly 5 MiB per image, 20 MiB per PDF, 40 MiB in all and 100 paths', () => {
  const mib = 1024 * 1024;
  const image = Buffer.alloc(5 * mib);
  image.write('GIF89a');
  image[image.length - 1] = 59;
  const shape = (bytes) => sample({ 'index.md': page('![x](assets/a.gif)'), 'assets/a.gif': bytes });
  pass(shape(image));
  invalid(shape(Buffer.concat([image, Buffer.of(59)])), 'asset/limit');
  const big = Buffer.alloc(20 * mib);
  big.write('%PDF-1.7');
  big.write('%%EOF', big.length - 5);
  const boundary = sample({
    'index.md': page('[a](assets/a.pdf) [b](assets/b.pdf)'),
    'assets/a.pdf': big,
    'assets/b.pdf': big,
  });
  pass(boundary);
  boundary.files.set(root + 'assets/a.pdf', Buffer.concat([big, Buffer.of(10)]));
  invalid(boundary, 'asset/limit');
  boundary.files.set(root + 'assets/a.pdf', big);
  boundary.files.set(root + 'assets/c.pdf', pdf);
  boundary.files.set(
    root + 'index.md',
    Buffer.from(page('[a](assets/a.pdf) [b](assets/b.pdf) [c](assets/c.pdf)')),
  );
  invalid(boundary, 'asset/limit');
  function many(n) {
    const names = Array.from({ length: n }, (_, i) => 'assets/' + i + '.pdf');
    return sample({
      'index.md': page(names.map((n) => '[file](' + n + ')').join('\n')),
      ...Object.fromEntries(names.map((n) => [n, pdf])),
    });
  }
  pass(many(100));
  invalid(many(101), 'asset/limit');
});

test('unknown and mistyped frontmatter fields point to the offending YAML value', () => {
  for (const field of ['status: published', 'locale: de', 'draft: no', 'visibility: public']) {
    const issues = invalid(
      sample({ 'example.md': page('Content', 'title: Intro\ndescription: Introduction\n' + field) }),
      'frontmatter/invalid',
    );
    assert.equal(issues[0].location.line, 4);
    assert.equal(issues[0].location.column, field.indexOf(':') + 3);
  }
});

test('standalone compiler keeps local links and hides repository paths unless a site resolver is given', () => {
  const input = sample({
    'index.md': page('[Other](other.md#details) [Source](../../README.md#start)'),
    'other.md': page('## Details\n\nNotes'),
  });
  input.policy.repositoryFiles = ['README.md'];
  const snapshot = pass(input);
  const doc = snapshot.documents.find((d) => !d.slug);
  const render = (resolver) => {
    const links = ['other.md#details', '../../README.md#start'].map((url) => ({
      type: 'link',
      url,
      children: [{ type: 'text', value: 'go' }],
    }));
    const tree = { type: 'root', children: [{ type: 'paragraph', children: links }] };
    prepareTree(tree, doc, snapshot, input.policy, resolver);
    return links;
  };
  const standalone = render();
  assert.equal(standalone[0].url, '/ledger/other/#details');
  assert.equal(standalone[1].type, 'text');
  assert.equal(standalone[1].value, 'README.md#start');
  const site = render({
    page: (d) => '/guides/' + d.slug + '/',
    repository: (p) => 'https://example.org/source/' + p,
  });
  assert.equal(site[0].url, '/guides/other/#details');
  assert.equal(site[1].url, 'https://example.org/source/README.md#start');
});
