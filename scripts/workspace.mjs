import { execFileSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
export const kinds = ['core', 'cli', 'astro', 'github'];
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
