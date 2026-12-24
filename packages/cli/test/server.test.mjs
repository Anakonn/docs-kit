import assert from 'node:assert/strict';
import fs, {
  existsSync,
  mkdirSync,
  appendFileSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { listening } from '../dist/lock.js';
import { invoke, run, workspace, port, runtime, rebuild } from './helpers.mjs';

async function until(url, predicate) {
  const end = Date.now() + 60000;
  let state;
  do {
    state = await (await fetch(new URL('/.docs-kit/status', url))).json();
    if (predicate(state)) return state;
    await delay(150);
  } while (Date.now() < end);
  assert.fail(JSON.stringify(state));
}
const html = async (url) => (await fetch(url)).text();
test('server ownership, loopback handling, independent builds and recovery after edits', async (t) => {
  const root = workspace(t);
  const index = join(root, 'docs/internal/index.md');
  const original = readFileSync(index);
  assert.equal(invoke(root, ['preview'], 2).diagnostics[0].ruleId, 'build/missing');
  invoke(root, ['build']);
  const scratch = join(root, '.wtmp');
  assert.equal(existsSync(scratch), false);
  const fixedPort = await port();
  const preview = invoke(root, ['preview', '--port', fixedPort]);
  const url = preview.server.url;
  assert.equal(url, 'http://127.0.0.1:' + fixedPort + '/ledger/');
  assert.deepEqual(preview.diagnostics, []);
  assert.equal(invoke(root, ['preview'], 2).diagnostics[0].ruleId, 'server/running');
  assert.equal(invoke(root, ['dev', '--port', fixedPort], 2).diagnostics[0].ruleId, 'server/port');
  const dev = invoke(root, ['dev', '--drafts', '--port', await port()]).server.url;
  mkdirSync(scratch);
  writeFileSync(join(scratch, 'diagnostic.txt'), 'disposable');
  rmSync(scratch, { recursive: true });
  for (const kind of ['dev', 'preview']) {
    assert.equal(invoke(root, [kind, 'status']).server.state, 'running');
  }
  assert.equal((await fetch(url)).status, 200);
  assert.match(await html(dev), /\[초안\] 거래 취소/);
  assert.match(await html(dev + 'guides/reversal/'), /draftreversal/);
  assert.equal((await fetch(url + 'guides/reversal/')).status, 404);
  for (const path of [
    '/.docs-kit.json',
    '/docs/internal/index.md',
    '/docs-kit.config.json',
    '/README.md',
    '/.docs-kit/control',
  ]) {
    assert.equal((await fetch(new URL(path, dev))).status, 404);
  }
  const saved = await until(dev, (s) => s.revision && !s.notice);
  appendFileSync(index, '\n[broken](removed.md)\n');
  const bad = await until(dev, (s) => s.notice.includes('link/broken'));
  assert.match(bad.notice, /docs\/internal\/index\.md/);
  assert.equal(bad.revision, saved.revision);
  assert.match(await html(dev), /ledgerinternal/);
  assert.equal(invoke(root, ['preview', 'status']).diagnostics[0].ruleId, 'build/stale');
  const logs = run(root, ['dev', 'logs']);
  assert.match(logs.stdout, /link\/broken/);
  assert.ok(logs.stdout.trim().split('\n').length <= 100);
  writeFileSync(index, original + '\nnewrevision\n');
  await until(dev, (s) => !s.notice && s.revision !== saved.revision);
  assert.match(await html(dev), /newrevision/);
  assert.doesNotMatch(await html(url), /newrevision/);
  const link = join(root, 'docs/internal/extra.md');
  symlinkSync(index, link);
  await until(dev, (s) => s.notice.includes('path/invalid'));
  rmSync(link);
  await until(dev, (s) => !s.notice);
  await rebuild(root);
  await until(url, (s) => !s.notice);
  assert.match(await html(url), /newrevision/);
  assert.deepEqual(invoke(root, ['preview', 'status']).diagnostics, []);
  assert.equal(existsSync(scratch), false);
  const file = join(root, runtime, 'dev.json');
  const ownership = readFileSync(file);
  try {
    writeFileSync(file, JSON.stringify({ ...JSON.parse(ownership), owner: 'another-owner' }));
    assert.equal(invoke(root, ['dev', 'stop'], 2).diagnostics[0].ruleId, 'server/ownership');
    assert.equal((await fetch(dev)).status, 200);
  } finally {
    writeFileSync(file, ownership);
  }
  for (const type of ['dev', 'preview']) {
    assert.equal(invoke(root, [type, 'status']).server.state, 'running');
    for (const action of ['stop', 'status', 'stop'])
      assert.equal(invoke(root, [type, action]).server.state, 'stopped');
  }
});

test('a lost control record releases the preview port', async (t) => {
  const root = workspace(t);
  invoke(root, ['build']);
  const fixed = await port();
  const flags = ['preview', '--port', fixed];
  const url = invoke(root, flags).server.url;
  assert.ok(existsSync(join(root, runtime, 'preview-listener.lock')));
  rmSync(join(root, runtime, 'preview.json'));
  assert.equal(invoke(root, ['preview', 'stop']).server.state, 'stopped');
  await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }));
  assert.equal(invoke(root, flags).server.state, 'running');
  assert.equal(invoke(root, ['preview', 'stop']).server.state, 'stopped');
});

test('a listener can release its lock between inspection and open', (t) => {
  const root = workspace(t, false);
  const path = join(root, runtime, 'preview-listener.lock');
  mkdirSync(join(root, runtime), { recursive: true });
  writeFileSync(path, process.pid + ' active');
  const check = () => listening({ root, runtime }, 'preview');
  assert.equal(check(), true);
  const open = fs.openSync;
  let denied = false;
  const hook = t.mock.method(fs, 'openSync', (file, ...args) => {
    if (file === path) {
      if (denied) throw Object.assign(new Error('denied'), { code: 'EACCES' });
      rmSync(path);
    }
    return open(file, ...args);
  });
  syncBuiltinESMExports();
  try {
    assert.equal(check(), false);
    assert.equal(existsSync(path), false);
    writeFileSync(path, process.pid + ' active');
    denied = true;
    assert.throws(check, { code: 'EACCES' });
  } finally {
    hook.mock.restore();
    syncBuiltinESMExports();
  }
  writeFileSync(path, '');
  assert.equal(check(), true);
  rmSync(path);
  symlinkSync(join(root, 'package.json'), path);
  assert.throws(check, (error) => error.issues[0].ruleId === 'path/invalid');
});
