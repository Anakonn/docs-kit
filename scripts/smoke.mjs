import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { install, managers } from './install.mjs';
import { version } from './registry.mjs';

const command = fileURLToPath(new URL('./verify-install.mjs', import.meta.url));
const selection = process.argv[2] ?? 'all';
for (const manager of selection === 'all' ? managers : [selection]) {
  assert.ok(managers.includes(manager));
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'docs-kit-'));
  try {
    await install(manager, dir);
    const args = [process.execPath, command, dir, version];
    if (process.env.DOCS_KIT_OFFLINE_TEST === '1') {
      const helper = fileURLToPath(new URL('./offline.sh', import.meta.url));
      execFileSync('bash', [helper, ...args], { stdio: 'inherit' });
    } else execFileSync(args[0], args.slice(1), { stdio: 'inherit' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
