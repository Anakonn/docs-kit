import { execFileSync } from 'node:child_process';
import { chmodSync, readFileSync } from 'node:fs';
export const kinds = ['core', 'cli', 'astro', 'github'];
export const { version } = JSON.parse(
  readFileSync(new URL('../packages/core/package.json', import.meta.url)),
);
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable package version.');
export const archives = new URL('../artifacts/packages/v' + version + '/', import.meta.url);
if (import.meta.main) {
  const command = process.argv[2];
  for (const kind of kinds) {
    const dir = 'packages/' + kind;
    if (command === 'build') execFileSync('tsc', ['-p', dir], { stdio: 'inherit' });
    else if (command === 'quality')
      execFileSync('quality-kit', ['check', '--root', dir, '--max-warnings', '0'], { stdio: 'inherit' });
    else throw new Error('Unknown command');
  }
  if (command === 'build') chmodSync('packages/cli/dist/cli.js', 0o755);
}
