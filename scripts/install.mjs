import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { registry, settings, version, packages } from './registry.mjs';

const run = promisify(execFile);
export const managers = ['npm', 'pnpm', 'bun'];

export const modes = ['cli', 'adapter', 'site', 'mixed'];
export function fixturePackage(mode, release) {
  assert(modes.includes(mode));
  if (mode === 'cli' || mode === 'adapter')
    return {
      name: 'sample-' + mode,
      private: true,
      type: 'module',
      devDependencies: { [mode === 'cli' ? '@anakonn/docs-cli' : '@anakonn/docs-astro']: release },
    };
  const site = JSON.parse(readFileSync(new URL('../examples/site/package.json', import.meta.url)));
  site.dependencies['@anakonn/docs-astro'] = release;
  if (mode === 'mixed') site.dependencies['@anakonn/docs-github'] = release;
  return site;
}
export async function install(manager, dir, { existing = false, mode = 'cli' } = {}) {
  assert.ok(managers.includes(manager));
  const fixture = await registry();
  try {
    settings(dir, manager, fixture.base);
    if (!existing)
      writeFileSync(join(dir, 'package.json'), JSON.stringify(fixturePackage(mode, version)));
    const home = join(dir, '.test-home');
    mkdirSync(home, { recursive: true });
    const env = {
      PATH: process.env.PATH,
      HOME: home,
      CI: 'true',
      NO_UPDATE_NOTIFIER: '1',
      BUN_INSTALL_CACHE_DIR: join(home, 'bun'),
      XDG_CACHE_HOME: join(home, 'cache'),
      NPM_CONFIG_AUDIT: 'false',
      NPM_CONFIG_FUND: 'false',
      NPM_CONFIG_UPDATE_NOTIFIER: 'false',
    };
    // These projects have no workspace overrides or inherited lockfile.
    const args = ['install', '--ignore-scripts'];
    if (manager === 'pnpm') args.push('--strict-peer-dependencies');
    if (manager === 'npm') args.push('--strict-peer-deps');
    const result = await run(manager, args, {
      env,
      cwd: dir,
      timeout: 240000,
      maxBuffer: 4 * 1024 * 1024,
    });
    if (result.stderr) console.log(result.stderr.slice(-650));
    const expected = new Set([
      '@anakonn/docs-core',
      mode === 'cli' ? '@anakonn/docs-cli' : '@anakonn/docs-astro',
    ]);
    if (mode === 'mixed') expected.add('@anakonn/docs-github');
    for (const pkg of packages) {
      assert.equal(
        fixture.requests.has('/' + pkg.filename),
        expected.has(pkg.name),
        'Isolated registry request for ' + pkg.name,
      );
      if (!expected.has(pkg.name) || pkg.name === '@anakonn/docs-core') continue;
      const path = realpathSync(join(dir, 'node_modules', pkg.name));
      assert.ok(path.startsWith(realpathSync(dir) + '/'));
      assert.equal(JSON.parse(readFileSync(join(path, 'package.json'))).version, version);
    }
    console.log(manager, mode, 'installed', expected.size, 'verified archives');
  } finally {
    fixture.close();
  }
}

export async function installPublic(dir, mode) {
  const { setTimeout: wait } = await import('node:timers/promises');
  const home = join(dir, '.test-home');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(fixturePackage(mode, version)));
  const deadline = Date.now() + 480000;
  for (;;) {
    try {
      await run(
        'npm',
        [
          'install',
          '--ignore-scripts',
          '--strict-peer-deps',
          '--no-audit',
          '--no-fund',
          '--prefer-online',
          '--fetch-retries=1',
          '--fetch-retry-mintimeout=2000',
          '--registry=https://registry.npmjs.org/',
        ],
        {
          cwd: dir,
          env: { PATH: process.env.PATH, HOME: home, CI: 'true' },
          timeout: 180000,
          maxBuffer: 4194304,
        },
      );
      break;
    } catch (e) {
      if (Date.now() >= deadline) throw e;
      console.log('Waiting for registry resolution', mode, version);
      await wait(15000);
    }
  }
  const lock = JSON.parse(readFileSync(join(dir, 'package-lock.json'))).packages;
  const expected = new Set([
    '@anakonn/docs-core',
    mode === 'cli' ? '@anakonn/docs-cli' : '@anakonn/docs-astro',
  ]);
  if (mode === 'mixed') expected.add('@anakonn/docs-github');
  for (const pkg of packages) {
    const installed = lock['node_modules/' + pkg.name];
    assert.equal(Boolean(installed), expected.has(pkg.name), pkg.name);
    if (!installed) continue;
    assert.equal(installed.version, pkg.version);
    assert.equal(installed.integrity, pkg.integrity);
    assert.equal(new URL(installed.resolved).hostname, 'registry.npmjs.org');
  }
  console.log('Registry install matches verified release archives', mode, version);
}
