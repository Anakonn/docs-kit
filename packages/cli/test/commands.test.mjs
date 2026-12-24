import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { bin, config, invoke, run, workspace } from './helpers.mjs';

const read = (path) => readFileSync(path, 'utf8');
const args = ['new', '--group', 'guides', '--title', 'Billing: launch'];
const initialize = [
  'init',
  '--name=Ledger',
  '--service',
  'ledger',
  '--audience',
  'public',
  '--locale',
  'pt-BR',
];
test('init plans three paths, creates a published root once and preserves existing files', (t) => {
  const root = workspace(t, false);
  invoke(root, ['check'], 2);
  const before = readdirSync(root);
  const plan = invoke(root, initialize);
  assert.equal(plan.write, 'planned');
  assert.deepEqual(readdirSync(root), before);
  const written = invoke(root, [...initialize, '--write']);
  assert.equal(written.write, 'written');
  assert.deepEqual(written.files, [
    config,
    'docs/public/pt-BR/_service.yaml',
    'docs/public/pt-BR/index.md',
  ]);
  assert.deepEqual(plan.files, written.files);
  const serial = () => plan.files.map((p) => read(join(root, p)));
  const saved = serial();
  assert.deepEqual(invoke(root, ['doctor']).targets, [{ audience: 'public', locale: 'pt-BR' }]);
  assert.equal(invoke(root, ['check']).targets[0].counts.drafts, 0);
  assert.equal(invoke(root, [...initialize, '--write'], 1).diagnostics[0].ruleId, 'path/collision');
  assert.deepEqual(serial(), saved);
  assert.equal(existsSync(join(root, '.wtmp')), false);
});

test('new includes drafts and links in ordering and checks both file and route collisions', (t) => {
  const root = workspace(t);
  const options = [...args, '--path', 'billing', '--format=mdx'];
  assert.equal(invoke(root, [...options, '--dry-run']).write, 'planned');
  const file = join(root, 'docs/internal/billing.mdx');
  assert.equal(existsSync(file), false);
  assert.equal(invoke(root, options).write, 'written');
  const content = read(file);
  for (const expected of [
    'order: 40',
    'draft: true',
    'tags: []',
    '## ',
    '@astrojs/starlight/components',
  ])
    assert.ok(content.includes(expected));
  for (const name of ['billing.mdx', 'billing.md', 'billing/index.mdx']) {
    const result = invoke(root, [...args, name], 1);
    assert.equal(result.diagnostics[0].ruleId, 'path/collision');
  }
  assert.equal(read(file), content);
  invoke(root, [
    'new',
    'ref.md',
    '--title=Events',
    '--group=reference',
    '--label=API',
    '--description=API Guide',
  ]);
  const reference = read(join(root, 'docs/internal/ref.md'));
  assert.match(reference, /order: 20/);
  assert.match(reference, /label: API/);
  assert.match(reference, /description: API Guide/);
  invoke(root, [...args, '../other'], 1);
  invoke(root, [...args, 'x.md', '--format=mdx'], 2);
  invoke(root, [...args, 'x.md', '--path=y'], 2);
  assert.equal(invoke(root, ['check']).targets[0].counts.drafts, 3);
});

test('concurrent creates have a single winner', async (t) => {
  const root = workspace(t);
  const command = () =>
    promisify(execFile)(process.execPath, [bin, ...args, 'one.md', '--root', root, '--json']);
  const results = await Promise.allSettled([command(), command(), command()]);
  const codes = results.map((r) => (r.status === 'fulfilled' ? 0 : r.reason.code));
  assert.deepEqual(codes.sort(), [0, 1, 1]);
  assert.equal(invoke(root, ['check']).targets[0].counts.documents, 4);
});

test('check --all is ordered, read-only and detects extra files while ignoring placeholders', (t) => {
  const root = workspace(t);
  const docs = join(root, 'docs');
  const extra = join(docs, 'public/de');
  mkdirSync(extra);
  writeFileSync(join(extra, '.gitkeep'), '');
  writeFileSync(join(docs, 'plan.md'), 'Outside all roots.');
  const opts = ['check', '--all', '--max-warnings=0'];
  const bytes = () =>
    readdirSync(docs, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => read(join(f.parentPath, f.name)));
  const saved = bytes();
  const result = invoke(root, opts);
  assert.deepEqual(
    result.targets.map((x) => [x.audience, x.locale, x.counts.documents]),
    [
      ['internal', 'ko', 3],
      ['public', 'en', 2],
      ['public', 'ko', 1],
    ],
  );
  assert.deepEqual(invoke(root, opts), result);
  assert.deepEqual(bytes(), saved);
  assert.equal(existsSync(join(root, '.wtmp')), false);
  assert.equal(invoke(root, ['check', '--audience=public']).targets[0].locale, 'en');
  invoke(root, ['check', '--locale=en'], 2);
  writeFileSync(join(extra, 'index.md'), 'Unregistered');
  assert.equal(invoke(root, opts, 1).diagnostics[0].ruleId, 'source/undeclared');
  invoke(root, ['check']);
  rmSync(join(docs, 'public/ko'), { recursive: true });
  assert.ok(invoke(root, opts, 1).diagnostics.some((d) => d.ruleId === 'source/missing'));
});

test('usage errors are deterministic with no prompts, config loading or writes', (t) => {
  const root = workspace(t);
  for (const command of [
    'publish',
    '--help',
    'check --locale en --all',
    'check --all --all',
    'dev status --drafts',
    'preview --port=1023',
    'preview --drafts',
    'build --drafts',
    'check --max-warnings=-1',
    'new',
    'check --reporter github',
    'check --typo',
    'check extra',
  ]) {
    invoke(root, command.split(' '), 2);
  }
  assert.equal(invoke(root, [], 2).command, 'unknown');
  const file = join(root, config);
  const original = read(file);
  for (const invalid of [
    original.replace('"locale":', '"locale":"en","locale":'),
    original.replace('"defaultLocale": "en"', '"defaultLocale": "de"'),
    original.replace('"service":', '"x":false,"service":'),
    original.replace('https://', 'https://user@'),
  ]) {
    writeFileSync(file, invalid);
    assert.equal(invoke(root, ['check'], 2).diagnostics[0].ruleId, 'config/invalid');
  }
  assert.equal(existsSync(join(root, '.wtmp')), false);
});

test('check annotates distinct files in sorted order, without emitting snippets or commands', (t) => {
  const root = workspace(t);
  const secret = 'do-not-print-this-line';
  for (const path of ['z', 'a'])
    writeFileSync(
      join(root, 'docs/internal', path + '.md'),
      '---\ntitle: Title\nsidebar: {group: guides}\n---\n\n😀 [' + secret + '](missing.md)\n',
    );
  const result = invoke(root, ['check'], 1);
  assert.deepEqual(
    result.diagnostics.map((d) => d.location),
    ['a', 'z'].map((name) => ({ path: 'docs/internal/' + name + '.md', line: 6, column: 4 })),
  );
  assert.deepEqual(invoke(root, ['check'], 1), result);
  appendFileSync(join(root, 'docs/internal/a.md'), '\n::warning::' + secret + '\n');
  writeFileSync(join(root, 'docs/internal/a%,:b.md'), '# Bad\n');
  const github = run(root, ['check', '--reporter=github']);
  assert.equal(github.status, 1);
  assert.match(github.stdout, /::error file=docs\/internal\/a\.md,line=6,col=4,title=link\/broken::/);
  assert.match(github.stdout, /a%25%2C%3Ab\.md/);
  assert.ok(
    !github.stdout.includes(secret) &&
      !github.stdout.includes(root) &&
      !github.stdout.includes('::warning'),
  );
  assert.match(invoke(root, ['check', '--lang=ko'], 1).diagnostics[0].message, /[가-힣]/);
});

test('source and output symlinks never redirect writes', (t) => {
  const root = workspace(t);
  const dir = join(root, 'other');
  mkdirSync(dir);
  const link = join(root, 'docs/internal/sub');
  symlinkSync(dir, link);
  invoke(root, ['check'], 1);
  invoke(root, [...args, 'sub/escape.md'], 1);
  rmSync(link);
  for (const folder of ['.runtime', '.generated']) {
    const output = join(root, folder);
    rmSync(output, { recursive: true, force: true });
    symlinkSync(dir, output);
    invoke(root, ['build'], 1);
    rmSync(output);
  }
  assert.deepEqual(readdirSync(dir), []);
});
