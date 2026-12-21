import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import report from '@anakonn/docs-core/report.schema.json' with { type: 'json' };

const schema = new Ajv2020().compile(report);
export const bin = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
export const config = 'docs-kit.config.json';
export const target = 'tmp/docs-kit/ledger/internal/ko';
export function run(root, args) {
  return spawnSync(process.execPath, [bin, ...args, '--root', root], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

export function invoke(root, args, code = 0) {
  const { stderr, stdout, status, error } = run(root, [...args, '--json']);
  assert.ifError(error);
  assert.equal(stderr, '');
  assert.equal(status, code, JSON.stringify(args) + ' ' + stdout);
  const result = JSON.parse(stdout);
  assert.equal(stdout, JSON.stringify(result) + '\n');
  assert.ok(schema(result), JSON.stringify(schema.errors));
  assert.equal(result.exitCode, code);
  const keys = result.targets.map((entry) => entry.audience + '/' + entry.locale);
  assert.equal(new Set(keys).size, keys.length);
  for (const { counts } of result.targets) if (counts) assert.ok(counts.drafts <= counts.documents);
  assert.ok(!stdout.includes(root));
  return result;
}
export function workspace(t, example = true) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'docs-kit-test-'));
  t.after(() => {
    for (const type of ['dev', 'preview']) run(root, [type, 'stop']);
    rmSync(root, { force: true, recursive: true });
  });
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  if (example)
    for (const item of ['docs', config, 'README.md']) {
      cpSync(new URL('../../../examples/ledger/' + item, import.meta.url), join(root, item), {
        recursive: true,
      });
    }
  return root;
}

export async function port() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const value = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  return String(value);
}
