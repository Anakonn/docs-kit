import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { registry, settings, version, packages } from './registry.mjs';

const run = promisify(execFile);
export const managers = ['npm', 'pnpm', 'bun'];

export async function install(manager, dir, { existing = false } = {}) {
  assert.ok(managers.includes(manager));
  const fixture = await registry();
  try {
    settings(dir, manager, fixture.base);
    if (!existing)
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({
          name: 'sample-author',
          private: true,
          type: 'module',
          devDependencies: { '@anakonn/docs-cli': version },
        }),
      );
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
    const result = await run(manager, ['install', '--ignore-scripts'], {
      env,
      cwd: dir,
      timeout: 240000,
      maxBuffer: 4 * 1024 * 1024,
    });
    if (result.stderr) console.log(result.stderr.slice(-650));
    for (const pkg of packages)
      assert.ok(fixture.requests.has('/' + pkg.filename), 'Expected a registry download of ' + pkg.name);
    const cli = realpathSync(join(dir, 'node_modules/@anakonn/docs-cli'));
    assert.ok(cli.startsWith(realpathSync(dir) + '/'));
    assert.equal(JSON.parse(readFileSync(join(cli, 'package.json'))).version, version);
    console.log(manager, 'installed both tarballs from the isolated registry');
  } finally {
    fixture.close();
  }
}
