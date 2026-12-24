import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { archives as root, kinds } from './workspace.mjs';
import { once } from 'node:events';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

export const packages = JSON.parse(readFileSync(new URL('manifest.json', root)));
assert.deepEqual(
  packages.map((pkg) => pkg.name),
  kinds.map((k) => '@anakonn/docs-' + k),
);
export const version = packages[0].version;
for (const [i, kind] of kinds.entries()) {
  const source = JSON.parse(
    readFileSync(new URL('../packages/' + kind + '/package.json', import.meta.url)),
  );
  const { filename, integrity } = packages[i];
  assert.equal(filename, 'anakonn-docs-' + kind + '-' + source.version + '.tgz');
  const bytes = readFileSync(new URL(filename, root));
  assert.equal(integrity, 'sha512-' + createHash('sha512').update(bytes).digest('base64'));
  assert.equal(
    packages[i].version,
    source.version,
    'Stale archive for ' + kind + '. Run pnpm run pack:all.',
  );
}

// A read-only, loopback-only registry fixture. It has no credentials and never
// proxies requests. Other package names resolve against the public registry.
export async function registry() {
  const responses = new Map();
  const requests = new Set();
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const data = responses.get(path);
    if (!data) {
      res.writeHead(404);
      res.end();
      return;
    }
    requests.add(path);
    res.writeHead(200, {
      'Content-Type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
      'Content-Length': Buffer.byteLength(data),
    });
    res.end(data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  for (const { filename, name, integrity } of packages) {
    const archive = new URL(filename, root);
    const bytes = readFileSync(archive);
    assert.equal(integrity, 'sha512-' + createHash('sha512').update(bytes).digest('base64'));
    const pkg = JSON.parse(
      execFileSync('tar', ['-xOzf', '-', 'package/package.json'], { input: bytes, encoding: 'utf8' }),
    );
    const time = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    pkg.dist = {
      integrity,
      tarball: base + filename,
      shasum: createHash('sha1').update(bytes).digest('hex'),
    };
    responses.set('/' + filename, bytes);
    responses.set(
      '/' + name,
      JSON.stringify({
        name,
        'dist-tags': { latest: version },
        versions: { [version]: pkg },
        time: { created: time, modified: time, [version]: time },
      }),
    );
  }
  return { base, requests, close: () => server.close() };
}

export function settings(dir, manager, base) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.npmrc'), '@anakonn:registry=' + base + '\n');
  if (manager === 'pnpm')
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), "registries:\n  '@anakonn': " + base + '\n');
  if (manager === 'bun')
    writeFileSync(join(dir, 'bunfig.toml'), '[install.scopes]\n"@anakonn" = "' + base + '"\n');
}
