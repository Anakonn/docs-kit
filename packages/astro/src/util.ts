import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { compare } from '@anakonn/docs-core/compiler';
import type { SiteIssue, StageName } from '@anakonn/docs-core/integration';
export function hash(data: Uint8Array | string) {
  return createHash('sha256').update(data).digest('hex');
}
export function digest(entries: Map<string, string>) {
  return hash(JSON.stringify([...entries].sort(([a], [b]) => compare(a, b))));
}
export function safePath(file: string) {
  return (
    file.length > 0 &&
    !/[\\:\p{Cc}]/u.test(file) &&
    file.split('/').every((p) => p && p !== '.' && p !== '..')
  );
}
export function canonical(route: string) {
  return (
    posix
      .normalize(route.replace(/\/index\.html$/i, '/'))
      .replace(/\/$/, '')
      .toLowerCase() || '/'
  );
}
export function issue(
  stage: StageName,
  ruleId: string,
  message: string,
  source?: string,
  route?: string,
): SiteIssue {
  return {
    stage,
    severity: 'error',
    ruleId,
    message,
    ...(source ? { source } : {}),
    ...(route ? { route } : {}),
  };
}
export const contentDir = 'src/content/docs/';
export function pageFile(route: string, ext: string) {
  return 'src/content/docs' + route + 'index.' + ext;
}
export function docSlug(route: string) {
  return route.slice(1, -1);
}
