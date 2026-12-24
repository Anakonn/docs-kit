import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archives, kinds, version as release } from './workspace.mjs';

function script(name) {
  return fileURLToPath(new URL(name, import.meta.url));
}
// Published and CI checks must use the exact previously verified archives.
const expected = [
  'manifest.json',
  ...kinds.map((kind) => 'anakonn-docs-' + kind + '-' + release + '.tgz'),
];
if (
  expected.some((name) => !existsSync(new URL(name, archives))) &&
  !process.env.CI &&
  process.argv[4] !== '--public'
) {
  for (const command of ['build', 'pack:all'])
    execFileSync('pnpm', ['run', command], { stdio: 'inherit' });
}
const { install, installPublic, managers, modes } = await import('./install.mjs');
const { version } = await import('./registry.mjs');
const selection = process.argv[2] ?? 'all';
const subset = process.argv[3] ?? 'all';
for (const manager of selection === 'all' ? managers : [selection]) {
  assert(managers.includes(manager));
  for (const mode of subset === 'all' ? modes : [subset]) {
    assert(modes.includes(mode));
    const dir = mkdtempSync(join(realpathSync(tmpdir()), 'docs-kit-'));
    try {
      if (process.argv[4] === '--public') {
        assert.equal(manager, 'npm');
        await installPublic(dir, mode);
      } else await install(manager, dir, { mode });
      const args = [process.execPath];
      if (mode === 'cli') args.push(script('./verify-install.mjs'), dir, version);
      else if (mode === 'adapter')
        args.push('--input-type=module', '-e', "import { loadStage } from '@anakonn/docs-astro';");
      else {
        for (const name of ['src', 'public', 'astro.config.mjs', 'docs-kit.site.json', 'tsconfig.json'])
          cpSync(script('../examples/site/' + name), join(dir, name), { recursive: true });
        cpSync(script('./verify-site.mjs'), join(dir, 'verify-site.mjs'));
        args.push('verify-site.mjs', mode);
      }
      const opts = {
        cwd: dir,
        stdio: 'inherit',
        env: {
          PATH: process.env.PATH,
          HOME: join(dir, '.test-home'),
          USER: process.env.USER,
          CI: 'true',
          ASTRO_TELEMETRY_DISABLED: '1',
        },
      };
      if (process.env.DOCS_KIT_OFFLINE_TEST === '1')
        execFileSync('bash', [script('./offline.sh'), ...args], opts);
      else execFileSync(args[0], args.slice(1), opts);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
